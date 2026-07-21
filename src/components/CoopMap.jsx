import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase.js'
import {
  TREES,
  TREE_LIST,
  MAP_SIZE,
  MAP_GUARD,
  MAP_MAX_CELLS,
  STEAL_BASE_SHARE,
  STEAL_COOLDOWN_MS,
  XP_PER_STEAL,
  SAW,
} from '../game/config.js'
import { computeTree, plantTree, waterTree, grantXp } from '../game/logic.js'
import useNow from '../game/useNow.js'

const eventRef = (uid) => doc(collection(db, 'players', uid, 'events'))

export default function CoopMap({ uid, player, showToast }) {
  const now = useNow(1000)
  const [cells, setCells] = useState({})
  const [sel, setSel] = useState(null) // selected cellId

  useEffect(() => {
    return onSnapshot(collection(db, 'mapCells'), (snap) => {
      const map = {}
      snap.forEach((d) => (map[d.id] = d.data()))
      setCells(map)
    })
  }, [])

  const myCellId = Object.keys(cells).find((id) => cells[id]?.ownerUid === uid) || null
  const holdCount = Object.values(cells).filter((c) => c.ownerUid === uid).length
  const canSaw = (player.level || 1) >= SAW.unlockLevel && (player.gasoline || 0) >= SAW.fuelCost

  const run = async (fn, okMsg, errMap = {}) => {
    try {
      const res = await runTransaction(db, fn)
      if (okMsg) showToast(typeof okMsg === 'function' ? okMsg(res) : okMsg)
      return res
    } catch (e) {
      showToast(errMap[e.message] || 'That move failed')
    }
  }

  const claim = (cellId, type) => {
    if (holdCount >= MAP_MAX_CELLS) return showToast('You already hold a spot — only one each!')
    const def = TREES[type]
    run(
      async (tx) => {
        const cellRef = doc(db, 'mapCells', cellId)
        const meRef = doc(db, 'players', uid)
        const cSnap = await tx.get(cellRef)
        const meSnap = await tx.get(meRef)
        if (cSnap.exists() && cSnap.data().ownerUid) throw new Error('taken')
        const me = meSnap.data()
        if ((me.level || 1) < def.unlockLevel) throw new Error('level')
        if ((me.leaves || 0) < def.cost) throw new Error('poor')
        const nowMs = Date.now()
        tx.set(cellRef, {
          ownerUid: uid,
          ownerName: me.displayName || 'Gardener',
          ownerPhoto: me.photoURL || '',
          guardLevel: 0,
          tree: plantTree(type, nowMs),
          claimedAt: nowMs,
        })
        tx.update(meRef, { leaves: me.leaves - def.cost, lastActive: nowMs })
      },
      `Spot claimed! ${def.emoji} Guard it well.`,
      { taken: 'Someone just grabbed that spot!', level: `Needs level ${def.unlockLevel}`, poor: 'Not enough 🍃' },
    )
    setSel(null)
  }

  const water = (cellId) =>
    run(async (tx) => {
      const cellRef = doc(db, 'mapCells', cellId)
      const c = (await tx.get(cellRef)).data()
      if (!c || c.ownerUid !== uid || !c.tree) throw new Error('no')
      tx.update(cellRef, { tree: waterTree(c.tree, Date.now()) })
    }, '💧 Watered')

  const harvest = (cellId) =>
    run(
      async (tx) => {
        const cellRef = doc(db, 'mapCells', cellId)
        const meRef = doc(db, 'players', uid)
        const c = (await tx.get(cellRef)).data()
        const me = (await tx.get(meRef)).data()
        if (!c || c.ownerUid !== uid || !c.tree) throw new Error('no')
        const nowMs = Date.now()
        const { tree } = computeTree(c.tree, nowMs)
        const picked = tree.fruit || 0
        if (picked === 0) throw new Error('empty')
        const type = tree.type
        const inv = { ...(me.inventory || {}) }
        inv[type] = (inv[type] || 0) + picked
        const xp = grantXp(me, picked)
        tx.update(cellRef, { tree: { ...tree, fruit: 0, lastTick: nowMs } })
        tx.update(meRef, {
          inventory: inv,
          harvested: (me.harvested || 0) + picked,
          xp: xp.xp, level: xp.level, gold: xp.gold, leaves: xp.leaves, lastActive: nowMs,
        })
        return { picked, type }
      },
      (r) => `Harvested ${r.picked} ${TREES[r.type].emoji}`,
      { empty: 'Nothing ripe yet 🌱' },
    )

  const guard = (cellId) =>
    run(
      async (tx) => {
        const cellRef = doc(db, 'mapCells', cellId)
        const meRef = doc(db, 'players', uid)
        const c = (await tx.get(cellRef)).data()
        const me = (await tx.get(meRef)).data()
        if (!c || c.ownerUid !== uid) throw new Error('no')
        const lvl = c.guardLevel || 0
        if (lvl >= MAP_GUARD.maxLevel) throw new Error('max')
        const cost = MAP_GUARD.cost[lvl + 1]
        if ((me.leaves || 0) < cost) throw new Error('poor')
        tx.update(cellRef, { guardLevel: lvl + 1 })
        tx.update(meRef, { leaves: me.leaves - cost, lastActive: Date.now() })
      },
      `${MAP_GUARD.emoji} Hedge reinforced!`,
      { max: 'Hedge already maxed 🌿', poor: 'Not enough 🍃' },
    )

  const steal = (cellId) => {
    const last = (player.stolenFrom || {})[`map:${cellId}`] || 0
    if (Date.now() - last < STEAL_COOLDOWN_MS) {
      return showToast(`🚨 Lay low! Raid again in ${Math.ceil((STEAL_COOLDOWN_MS - (Date.now() - last)) / 1000)}s`)
    }
    run(
      async (tx) => {
        const cellRef = doc(db, 'mapCells', cellId)
        const meRef = doc(db, 'players', uid)
        const c = (await tx.get(cellRef)).data()
        const me = (await tx.get(meRef)).data()
        if (!c || !c.tree || c.ownerUid === uid) throw new Error('no')
        const nowMs = Date.now()
        const { tree } = computeTree(c.tree, nowMs)
        const ripe = tree.fruit || 0
        const take = Math.floor(ripe * STEAL_BASE_SHARE)
        if (take <= 0) throw new Error('empty')
        const type = tree.type
        const inv = { ...(me.inventory || {}) }
        inv[type] = (inv[type] || 0) + take
        const xp = grantXp(me, take * XP_PER_STEAL)
        tx.set(eventRef(c.ownerUid), {
          type: 'steal', byUid: uid, byName: me.displayName || 'A raider',
          byPhoto: me.photoURL || '', fruit: take, fruitType: type, at: nowMs,
        })
        tx.update(cellRef, { tree: { ...tree, fruit: ripe - take, lastTick: nowMs } })
        tx.update(meRef, {
          inventory: inv, stolen: (me.stolen || 0) + take,
          stolenFrom: { ...(me.stolenFrom || {}), [`map:${cellId}`]: nowMs },
          xp: xp.xp, level: xp.level, gold: xp.gold, leaves: xp.leaves, lastActive: nowMs,
        })
        return { take, type }
      },
      (r) => `🥷 Stole ${r.take} ${TREES[r.type].emoji}!`,
      { empty: 'Nothing ripe to steal 🌱' },
    )
  }

  const saw = (cellId) => {
    if ((player.level || 1) < SAW.unlockLevel) return showToast(`Sawing unlocks at level ${SAW.unlockLevel}`)
    if ((player.gasoline || 0) < SAW.fuelCost) return showToast('Need ⛽ gasoline — buy it in the Shop')
    const c = cells[cellId]
    const guarded = (c?.guardLevel || 0) > 0
    if (!window.confirm(guarded ? `Hack at the hedge with the ${SAW.emoji} saw?` : `Cut down this tree and take the spot? ${SAW.emoji}`)) return
    run(
      async (tx) => {
        const cellRef = doc(db, 'mapCells', cellId)
        const meRef = doc(db, 'players', uid)
        const cSnap = await tx.get(cellRef)
        const meSnap = await tx.get(meRef)
        if (!cSnap.exists() || !cSnap.data().tree) throw new Error('no-tree')
        const cell = cSnap.data()
        const me = meSnap.data()
        if (cell.ownerUid === uid) throw new Error('own')
        if ((me.gasoline || 0) < SAW.fuelCost) throw new Error('nofuel')
        const nowMs = Date.now()
        const lvl = cell.guardLevel || 0

        if (lvl > 0) {
          // Chew through a hedge layer instead of felling the tree.
          tx.update(cellRef, { guardLevel: lvl - 1 })
          tx.set(eventRef(cell.ownerUid), {
            type: 'map-guard', byUid: uid, byName: me.displayName || 'A raider',
            byPhoto: me.photoURL || '', fruit: lvl - 1, at: nowMs,
          })
          tx.update(meRef, { gasoline: (me.gasoline || 0) - SAW.fuelCost, lastActive: nowMs })
          return { guardHit: true, left: lvl - 1 }
        }

        // Fell the tree → the spot empties (free-for-all to re-claim).
        const { tree } = computeTree(cell.tree, nowMs)
        const grabbed = tree.fruit || 0
        const type = tree.type
        const inv = { ...(me.inventory || {}) }
        if (grabbed > 0) inv[type] = (inv[type] || 0) + grabbed
        const xp = grantXp(me, grabbed * XP_PER_STEAL)
        tx.delete(cellRef)
        tx.set(eventRef(cell.ownerUid), {
          type: 'map-lost', byUid: uid, byName: me.displayName || 'A raider',
          byPhoto: me.photoURL || '', fruit: grabbed, fruitType: type, at: nowMs,
        })
        tx.update(meRef, {
          inventory: inv, gasoline: (me.gasoline || 0) - SAW.fuelCost,
          stolen: (me.stolen || 0) + grabbed,
          xp: xp.xp, level: xp.level, gold: xp.gold, leaves: xp.leaves, lastActive: nowMs,
        })
        return { felled: true, grabbed, type }
      },
      (r) =>
        r.guardHit
          ? `${SAW.emoji} Hedge cut! ${r.left} 🌿 left`
          : `🚩 Took the spot!${r.grabbed ? ` Grabbed ${r.grabbed} ${TREES[r.type].emoji}` : ''}`,
      { 'no-tree': 'No tree there', own: "That's your own spot", nofuel: 'Out of ⛽ gasoline' },
    )
    setSel(null)
  }

  // ---- render ----
  const rows = []
  for (let r = 0; r < MAP_SIZE; r++) {
    const row = []
    for (let col = 0; col < MAP_SIZE; col++) {
      const id = `${r}-${col}`
      const c = cells[id]
      const mine = c?.ownerUid === uid
      const fruit = c?.tree ? computeTree(c.tree, now).tree.fruit : 0
      row.push(
        <button
          key={id}
          className={'map-cell' + (c ? (mine ? ' mine' : ' enemy') : ' empty')}
          onClick={() => setSel(id)}
        >
          {c ? (
            <>
              {c.ownerPhoto ? (
                <img className="cell-owner" src={c.ownerPhoto} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="cell-owner fallback">{(c.ownerName || '?')[0]}</span>
              )}
              <span className="cell-tree">{TREES[c.tree?.type]?.emoji || '🌳'}</span>
              {fruit > 0 && <span className="cell-fruit">{fruit}</span>}
              {(c.guardLevel || 0) > 0 && (
                <span className="cell-guard">{MAP_GUARD.emoji.repeat(c.guardLevel)}</span>
              )}
            </>
          ) : (
            <span className="cell-plus">＋</span>
          )}
        </button>,
      )
    }
    rows.push(
      <div className="map-row" key={r}>
        {row}
      </div>,
    )
  }

  return (
    <div className="coopmap">
      <h2 className="section-title">🗺️ Coop Map</h2>
      <p className="map-hint">
        Hold one spot. Keep a tree alive to guard it — if a raider saws it down, the spot is up for
        grabs! {myCellId ? '🟢 you hold a spot' : '⚪ you have no spot — claim an empty one'}
      </p>
      <div className="map-grid">{rows}</div>

      {sel && (
        <CellSheet
          cellId={sel}
          cell={cells[sel]}
          uid={uid}
          player={player}
          now={now}
          holdCount={holdCount}
          canSaw={canSaw}
          onClose={() => setSel(null)}
          onClaim={claim}
          onWater={water}
          onHarvest={harvest}
          onGuard={guard}
          onSteal={steal}
          onSaw={saw}
        />
      )}
    </div>
  )
}

function CellSheet({ cellId, cell, uid, player, now, holdCount, canSaw, onClose, onClaim, onWater, onHarvest, onGuard, onSteal, onSaw }) {
  const mine = cell?.ownerUid === uid
  const treeInfo = cell?.tree ? computeTree(cell.tree, now).tree : null
  const fruit = treeInfo?.fruit || 0
  const guardLvl = cell?.guardLevel || 0
  const nextGuardCost = guardLvl < MAP_GUARD.maxLevel ? MAP_GUARD.cost[guardLvl + 1] : null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        {!cell && (
          <>
            <h3>Empty spot</h3>
            {holdCount >= MAP_MAX_CELLS ? (
              <p className="muted">You already hold a spot — only one each. Defend the one you have! 🛡️</p>
            ) : (
              <>
                <p className="muted">Plant a tree here to claim it</p>
                <div className="tree-shop">
                  {TREE_LIST.map((t) => {
                    const locked = (player.level || 1) < t.unlockLevel
                    return (
                      <button key={t.key} className={'tree-buy' + (locked ? ' locked' : '')}
                        disabled={locked || player.leaves < t.cost}
                        onClick={() => onClaim(cellId, t.key)}>
                        <span className="big-emoji">{t.emoji}</span>
                        <span className="tree-buy-name">{t.name}</span>
                        {locked ? <span className="tree-buy-lock">🔒 Lvl {t.unlockLevel}</span>
                          : <span className="tree-buy-cost">🍃 {t.cost}</span>}
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </>
        )}

        {cell && mine && (
          <>
            <h3>Your spot {TREES[cell.tree?.type]?.emoji}</h3>
            <p className="muted">
              {fruit} ripe · hedge {MAP_GUARD.emoji.repeat(guardLvl) || 'none'}
            </p>
            <div className="sheet-actions">
              <button className="btn" onClick={() => onWater(cellId)}>💧 Water</button>
              <button className="btn" onClick={() => onHarvest(cellId)} disabled={fruit === 0}>🧺 Harvest {fruit || ''}</button>
              {nextGuardCost != null ? (
                <button className="btn" onClick={() => onGuard(cellId)} disabled={player.leaves < nextGuardCost}>
                  {MAP_GUARD.emoji} Guard 🍃{nextGuardCost}
                </button>
              ) : (
                <div className="pill done">🌿 MAX</div>
              )}
            </div>
          </>
        )}

        {cell && !mine && (
          <>
            <div className="visit-head">
              {cell.ownerPhoto ? (
                <img className="n-avatar" src={cell.ownerPhoto} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="n-avatar fallback">{(cell.ownerName || '?')[0]}</span>
              )}
              <div>
                <div className="visit-name">{cell.ownerName}'s spot</div>
                <div className="muted">{fruit} ripe · hedge {MAP_GUARD.emoji.repeat(guardLvl) || 'none'}</div>
              </div>
            </div>
            <div className="sheet-actions">
              <button className="btn" onClick={() => onSteal(cellId)} disabled={fruit === 0}>🥷 Steal</button>
              <button className="btn danger" onClick={() => onSaw(cellId)} disabled={!canSaw}>
                {SAW.emoji} {guardLvl > 0 ? 'Cut hedge' : 'Fell tree'}
              </button>
            </div>
            {!canSaw && <p className="muted small-note">Sawing needs Lv {SAW.unlockLevel} + ⛽ gasoline (Shop)</p>}
          </>
        )}

        <button className="btn ghost" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}
