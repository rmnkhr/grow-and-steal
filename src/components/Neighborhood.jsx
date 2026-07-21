import { useEffect, useState } from 'react'
import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  doc,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore'
import { db } from '../firebase.js'
import { TREES, STEAL_BASE_SHARE, STEAL_COOLDOWN_MS, FENCE, XP_PER_STEAL, SAW } from '../game/config.js'
import { computeTree, grantXp } from '../game/logic.js'
import useNow from '../game/useNow.js'
import Plot from './Plot.jsx'

export default function Neighborhood({ uid, player, showToast }) {
  const now = useNow(1000)
  const [neighbors, setNeighbors] = useState(null)
  const [visiting, setVisiting] = useState(null) // { id, ...data }

  useEffect(() => {
    ;(async () => {
      const q = query(collection(db, 'players'), orderBy('lastActive', 'desc'), limit(30))
      const snap = await getDocs(q)
      setNeighbors(
        snap.docs
          .map((d) => ({ id: d.id, ...d.data() }))
          .filter((p) => p.id !== uid && p.displayName), // real signed-in players only
      )
    })()
  }, [uid])

  // Live-subscribe to the garden we're visiting so raids update on screen.
  useEffect(() => {
    if (!visiting) return
    return onSnapshot(doc(db, 'players', visiting.id), (s) => {
      if (s.exists()) setVisiting({ id: s.id, ...s.data() })
    })
  }, [visiting?.id])

  const raid = async (plotIdx) => {
    const targetUid = visiting.id
    const last = (player.stolenFrom || {})[targetUid] || 0
    if (Date.now() - last < STEAL_COOLDOWN_MS) {
      const wait = Math.ceil((STEAL_COOLDOWN_MS - (Date.now() - last)) / 1000)
      return showToast(`🚨 Lay low! Raid again in ${wait}s`)
    }

    try {
      const stolenInfo = await runTransaction(db, async (tx) => {
        const targetRef = doc(db, 'players', targetUid)
        const meRef = doc(db, 'players', uid)
        const tSnap = await tx.get(targetRef)
        const mSnap = await tx.get(meRef)
        if (!tSnap.exists() || !mSnap.exists()) throw new Error('gone')

        const target = tSnap.data()
        const me = mSnap.data()
        const plotsT = (target.plots || []).map((p) => ({ ...p }))
        const plot = plotsT[plotIdx]
        if (!plot || !plot.tree) throw new Error('no-tree')

        const nowMs = Date.now()
        const { tree } = computeTree(plot.tree, nowMs)
        const ripe = tree.fruit || 0
        if (ripe <= 0) throw new Error('empty')

        const protection = Math.min(0.9, (target.fenceLevel || 0) * FENCE.protectionPerLevel)
        const take = Math.max(0, Math.floor(ripe * STEAL_BASE_SHARE * (1 - protection)))
        if (take <= 0) throw new Error('protected')

        const type = tree.type
        plot.tree = { ...tree, fruit: ripe - take, lastTick: nowMs }

        const inv = { ...(me.inventory || {}) }
        inv[type] = (inv[type] || 0) + take
        const stolenFrom = { ...(me.stolenFrom || {}), [targetUid]: nowMs }
        const xp = grantXp(me, take * XP_PER_STEAL)

        tx.set(doc(collection(db, 'players', targetUid, 'events')), {
          type: 'steal',
          byUid: uid,
          byName: me.displayName || 'A neighbour',
          byPhoto: me.photoURL || '',
          fruit: take,
          fruitType: type,
          at: nowMs,
        })
        tx.update(targetRef, { plots: plotsT })
        tx.update(meRef, {
          inventory: inv,
          stolen: (me.stolen || 0) + take,
          stolenFrom,
          xp: xp.xp,
          level: xp.level,
          gold: xp.gold,
          leaves: xp.leaves,
          lastActive: nowMs,
        })
        return { take, type, leveledUp: xp.leveledUp, newLevel: xp.newLevel }
      })
      showToast(
        stolenInfo.leveledUp
          ? `🥷 Stole ${stolenInfo.take} ${TREES[stolenInfo.type].emoji} — 🎉 Level ${stolenInfo.newLevel}!`
          : `🥷 Stole ${stolenInfo.take} ${TREES[stolenInfo.type].emoji}!`,
      )
    } catch (e) {
      const map = {
        empty: 'Nothing ripe on that tree 🌱',
        protected: 'The fence blocked you! 🛡️',
        'no-tree': 'No tree there',
        gone: 'That gardener vanished',
      }
      showToast(map[e.message] || 'Raid failed')
    }
  }

  const canSaw = (player.level || 1) >= SAW.unlockLevel && (player.gasoline || 0) >= SAW.fuelCost

  const saw = async (plotIdx) => {
    if ((player.level || 1) < SAW.unlockLevel)
      return showToast(`Sawing unlocks at level ${SAW.unlockLevel}`)
    if ((player.gasoline || 0) < SAW.fuelCost) return showToast('Need ⛽ gasoline — buy it in the Shop')
    if (!window.confirm(`Cut down this tree with the ${SAW.emoji} saw? This destroys it for good.`)) return

    try {
      const info = await runTransaction(db, async (tx) => {
        const targetRef = doc(db, 'players', visiting.id)
        const meRef = doc(db, 'players', uid)
        const tSnap = await tx.get(targetRef)
        const mSnap = await tx.get(meRef)
        if (!tSnap.exists() || !mSnap.exists()) throw new Error('gone')

        const target = tSnap.data()
        const me = mSnap.data()
        if ((me.gasoline || 0) < SAW.fuelCost) throw new Error('nofuel')
        const plotsT = (target.plots || []).map((p) => ({ ...p }))
        const plot = plotsT[plotIdx]
        if (!plot || !plot.tree) throw new Error('no-tree')

        const nowMs = Date.now()
        const { tree } = computeTree(plot.tree, nowMs, { well: target.hasWell })
        const grabbed = tree.fruit || 0
        const type = tree.type
        plot.tree = null // timber! the tree is gone

        const inv = { ...(me.inventory || {}) }
        if (grabbed > 0) inv[type] = (inv[type] || 0) + grabbed
        const xp = grantXp(me, grabbed * XP_PER_STEAL)

        tx.set(doc(collection(db, 'players', visiting.id, 'events')), {
          type: 'saw',
          byUid: uid,
          byName: me.displayName || 'A neighbour',
          byPhoto: me.photoURL || '',
          fruit: grabbed,
          fruitType: type,
          at: nowMs,
        })
        tx.update(targetRef, { plots: plotsT })
        tx.update(meRef, {
          inventory: inv,
          gasoline: (me.gasoline || 0) - SAW.fuelCost,
          stolen: (me.stolen || 0) + grabbed,
          xp: xp.xp,
          level: xp.level,
          gold: xp.gold,
          leaves: xp.leaves,
          lastActive: nowMs,
        })
        return { grabbed, type }
      })
      showToast(
        info.grabbed > 0
          ? `${SAW.emoji} Timber! Grabbed ${info.grabbed} ${TREES[info.type].emoji} on the way down`
          : `${SAW.emoji} Timber! Tree cut down`,
      )
    } catch (e) {
      const map = { nofuel: 'Out of ⛽ gasoline', 'no-tree': 'No tree there', gone: 'That gardener vanished' }
      showToast(map[e.message] || 'Saw jammed')
    }
  }

  if (visiting) {
    const plots = visiting.plots || []
    const well = !!visiting.hasWell
    return (
      <div className="neighbors">
        <button className="btn ghost back" onClick={() => setVisiting(null)}>
          ← neighbours
        </button>
        <div className="visit-head">
          <Avatar p={visiting} />
          <div>
            <div className="visit-name">{visiting.displayName}'s garden</div>
            <div className="muted">
              {well && '⛲ '}🛡️ fence lvl {visiting.fenceLevel || 0} · 🥷 steal
              {canSaw ? ` · ${SAW.emoji} saw (⛽${player.gasoline})` : ''}
            </div>
          </div>
        </div>
        <div className="plot-grid">
          {plots.map((plot) => {
            const hasTree = !!plot.tree
            const hasFruit = hasTree && computeTree(plot.tree, now, { well }).tree.fruit > 0
            return (
              <div key={plot.id} className={'raid-wrap' + (hasFruit ? ' raidable' : '')}>
                <Plot plot={plot} now={now} well={well} readOnly />
                {(hasFruit || (hasTree && canSaw)) && (
                  <div className="raid-actions">
                    {hasFruit && (
                      <button className="raid-btn" onClick={() => raid(plot.id)}>
                        🥷 steal
                      </button>
                    )}
                    {hasTree && canSaw && (
                      <button className="raid-btn saw" onClick={() => saw(plot.id)}>
                        {SAW.emoji} saw
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    )
  }

  return (
    <div className="neighbors">
      <h2 className="section-title">🥷 Neighbourhood</h2>
      {neighbors === null && <div className="muted">Looking over the fence…</div>}
      {neighbors && neighbors.length === 0 && (
        <div className="empty-state">
          No neighbours yet! Share the game with family so you have gardens to raid. 🌳
        </div>
      )}
      <div className="neighbor-list">
        {neighbors?.map((n) => {
          const fruit = (n.plots || []).reduce(
            (s, p) => s + (p.tree ? computeTree(p.tree, now, { well: n.hasWell }).tree.fruit : 0),
            0,
          )
          return (
            <button key={n.id} className="neighbor" onClick={() => setVisiting(n)}>
              <Avatar p={n} />
              <div className="neighbor-info">
                <div className="neighbor-name">{n.displayName}</div>
                <div className="muted">
                  🍎 {fruit} ripe · 🛡️ {n.fenceLevel || 0}
                </div>
              </div>
              <span className="go">visit →</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

function Avatar({ p }) {
  return p.photoURL ? (
    <img className="n-avatar" src={p.photoURL} alt="" referrerPolicy="no-referrer" />
  ) : (
    <span className="n-avatar fallback">{(p.displayName || '?')[0]}</span>
  )
}
