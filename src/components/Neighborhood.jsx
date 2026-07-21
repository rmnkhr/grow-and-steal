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
import { TREES, STEAL_BASE_SHARE, STEAL_COOLDOWN_MS, FENCE, XP_PER_STEAL } from '../game/config.js'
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

  if (visiting) {
    const plots = visiting.plots || []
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
              🛡️ fence lvl {visiting.fenceLevel || 0} · tap a fruiting tree to raid 🥷
            </div>
          </div>
        </div>
        <div className="plot-grid">
          {plots.map((plot) => {
            const hasFruit =
              plot.tree && computeTree(plot.tree, now).tree.fruit > 0
            return (
              <div key={plot.id} className={'raid-wrap' + (hasFruit ? ' raidable' : '')}>
                <Plot plot={plot} now={now} readOnly />
                {hasFruit && (
                  <button className="raid-btn" onClick={() => raid(plot.id)}>
                    🥷 steal
                  </button>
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
            (s, p) => s + (p.tree ? computeTree(p.tree, now).tree.fruit : 0),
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
