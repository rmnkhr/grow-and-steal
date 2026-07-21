import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase.js'
import { TREES, STEAL_BASE_SHARE, STEAL_COOLDOWN_MS, FENCE, XP_PER_STEAL, SAW, SAW_LIMIT } from '../game/config.js'
import { computeTree, grantXp, countTrees, sawWindow } from '../game/logic.js'

function fmtMins(ms) {
  const m = Math.ceil(ms / 60000)
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`
}
import useNow from '../game/useNow.js'
import Plot from './Plot.jsx'

const eventRef = (uid) => doc(collection(db, 'players', uid, 'events'))

// A read-only view of ANOTHER player's garden with raid actions (steal + saw).
// Used both from the Neighbourhood list and from the Coop Map. When a saw fells
// the LAST tree in the garden, the owner also loses their map spot.
export default function GardenVisit({ uid, me, targetUid, onBack, showToast }) {
  const now = useNow(1000)
  const [target, setTarget] = useState(null)

  useEffect(() => {
    return onSnapshot(doc(db, 'players', targetUid), (s) => {
      if (s.exists()) setTarget({ id: s.id, ...s.data() })
      else setTarget(null)
    })
  }, [targetUid])

  const sawLeft = sawWindow(me, now).left
  const canSaw = (me.level || 1) >= SAW.unlockLevel && (me.gasoline || 0) >= SAW.fuelCost && sawLeft > 0
  const well = !!target?.hasWell

  const raid = async (plotIdx) => {
    const last = (me.stolenFrom || {})[targetUid] || 0
    if (Date.now() - last < STEAL_COOLDOWN_MS) {
      return showToast(`🚨 Lay low! Raid again in ${Math.ceil((STEAL_COOLDOWN_MS - (Date.now() - last)) / 1000)}s`)
    }
    try {
      const info = await runTransaction(db, async (tx) => {
        const targetRef = doc(db, 'players', targetUid)
        const meRef = doc(db, 'players', uid)
        const tSnap = await tx.get(targetRef)
        const mSnap = await tx.get(meRef)
        if (!tSnap.exists() || !mSnap.exists()) throw new Error('gone')
        const t = tSnap.data()
        const meNow = mSnap.data()
        const plotsT = (t.plots || []).map((p) => ({ ...p }))
        const plot = plotsT[plotIdx]
        if (!plot || !plot.tree) throw new Error('no-tree')
        const nowMs = Date.now()
        const { tree } = computeTree(plot.tree, nowMs, { well: t.hasWell })
        const ripe = tree.fruit || 0
        if (ripe <= 0) throw new Error('empty')
        const protection = Math.min(0.9, (t.fenceLevel || 0) * FENCE.protectionPerLevel)
        const take = Math.max(0, Math.floor(ripe * STEAL_BASE_SHARE * (1 - protection)))
        if (take <= 0) throw new Error('protected')
        const type = tree.type
        plot.tree = { ...tree, fruit: ripe - take, lastTick: nowMs }
        const inv = { ...(meNow.inventory || {}) }
        inv[type] = (inv[type] || 0) + take
        const xp = grantXp(meNow, take * XP_PER_STEAL)
        tx.set(eventRef(targetUid), {
          type: 'steal', byUid: uid, byName: meNow.displayName || 'A neighbour',
          byPhoto: meNow.photoURL || '', fruit: take, fruitType: type, at: nowMs,
        })
        tx.update(targetRef, { plots: plotsT })
        tx.update(meRef, {
          inventory: inv, stolen: (meNow.stolen || 0) + take,
          stolenFrom: { ...(meNow.stolenFrom || {}), [targetUid]: nowMs },
          xp: xp.xp, level: xp.level, gold: xp.gold, leaves: xp.leaves, lastActive: nowMs,
        })
        return { take, type, leveledUp: xp.leveledUp, newLevel: xp.newLevel }
      })
      showToast(
        info.leveledUp
          ? `🥷 Stole ${info.take} ${TREES[info.type].emoji} — 🎉 Level ${info.newLevel}!`
          : `🥷 Stole ${info.take} ${TREES[info.type].emoji}!`,
      )
    } catch (e) {
      showToast({ empty: 'Nothing ripe on that tree 🌱', protected: 'The fence blocked you! 🛡️', 'no-tree': 'No tree there', gone: 'That gardener vanished' }[e.message] || 'Raid failed')
    }
  }

  const saw = async (plotIdx) => {
    if ((me.level || 1) < SAW.unlockLevel) return showToast(`Sawing unlocks at level ${SAW.unlockLevel}`)
    if ((me.gasoline || 0) < SAW.fuelCost) return showToast('Need ⛽ gasoline — buy it in the Shop')
    const w = sawWindow(me, Date.now())
    if (w.left <= 0) return showToast(`🪚 Saw's overheating! ${w.max}/hour max — rest ${fmtMins(w.nextInMs)}`)
    if (!window.confirm(`Cut down this tree with the ${SAW.emoji} saw? (${w.left} of ${w.max} saws left this hour)`)) return
    try {
      const info = await runTransaction(db, async (tx) => {
        const targetRef = doc(db, 'players', targetUid)
        const meRef = doc(db, 'players', uid)
        const tSnap = await tx.get(targetRef)
        const mSnap = await tx.get(meRef)
        if (!tSnap.exists() || !mSnap.exists()) throw new Error('gone')
        const t = tSnap.data()
        const meNow = mSnap.data()
        if ((meNow.gasoline || 0) < SAW.fuelCost) throw new Error('nofuel')
        const nowMsPre = Date.now()
        const sw = sawWindow(meNow, nowMsPre)
        if (sw.left <= 0) throw new Error('cooldown')
        const plotsT = (t.plots || []).map((p) => ({ ...p }))
        const plot = plotsT[plotIdx]
        if (!plot || !plot.tree) throw new Error('no-tree')
        const nowMs = Date.now()
        const { tree } = computeTree(plot.tree, nowMs, { well: t.hasWell })
        const grabbed = tree.fruit || 0
        const type = tree.type
        plot.tree = null // timber!
        const treesLeft = countTrees(plotsT)

        // If this was their last tree, they lose their map spot (verify ownership first).
        const cellRef = treesLeft === 0 && t.mapCell ? doc(db, 'mapCells', t.mapCell) : null
        const cellSnap = cellRef ? await tx.get(cellRef) : null
        const losesSpot = !!(cellSnap && cellSnap.exists() && cellSnap.data().ownerUid === targetUid)

        const inv = { ...(meNow.inventory || {}) }
        if (grabbed > 0) inv[type] = (inv[type] || 0) + grabbed
        const xp = grantXp(meNow, grabbed * XP_PER_STEAL)

        tx.update(targetRef, { plots: plotsT })
        tx.set(eventRef(targetUid), {
          type: losesSpot ? 'map-lost' : 'saw', byUid: uid, byName: meNow.displayName || 'A raider',
          byPhoto: meNow.photoURL || '', fruit: grabbed, fruitType: type, at: nowMs,
        })
        if (losesSpot) tx.delete(cellRef)
        tx.update(meRef, {
          inventory: inv, gasoline: (meNow.gasoline || 0) - SAW.fuelCost,
          stolen: (meNow.stolen || 0) + grabbed,
          sawLog: [...sw.recent, nowMs], // prune old + record this saw
          xp: xp.xp, level: xp.level, gold: xp.gold, leaves: xp.leaves, lastActive: nowMs,
        })
        return { grabbed, type, losesSpot }
      })
      showToast(
        info.losesSpot
          ? `🚩 Wiped their garden — spot is up for grabs!`
          : info.grabbed > 0
            ? `${SAW.emoji} Timber! Grabbed ${info.grabbed} ${TREES[info.type].emoji}`
            : `${SAW.emoji} Timber! Tree cut down`,
      )
    } catch (e) {
      showToast({ nofuel: 'Out of ⛽ gasoline', 'no-tree': 'No tree there', gone: 'That gardener vanished', cooldown: `🪚 Saw's overheating — ${SAW_LIMIT.max}/hour max` }[e.message] || 'Saw jammed')
    }
  }

  if (!target) return <div className="muted">Loading garden…</div>
  const plots = target.plots || []

  return (
    <div className="neighbors">
      <button className="btn ghost back" onClick={onBack}>← back</button>
      <div className="visit-head">
        {target.photoURL ? (
          <img className="n-avatar" src={target.photoURL} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="n-avatar fallback">{(target.displayName || '?')[0]}</span>
        )}
        <div>
          <div className="visit-name">{target.displayName}'s garden</div>
          <div className="muted">
            {well && '⛲ '}🛡️ fence lvl {target.fenceLevel || 0} · 🌳 {countTrees(plots)} trees · 🥷 steal
            {(me.level || 1) >= SAW.unlockLevel
              ? ` · ${SAW.emoji} ${sawLeft}/${SAW_LIMIT.max} saws left`
              : ''}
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
                  {hasFruit && <button className="raid-btn" onClick={() => raid(plot.id)}>🥷 steal</button>}
                  {hasTree && canSaw && <button className="raid-btn saw" onClick={() => saw(plot.id)}>{SAW.emoji} saw</button>}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
