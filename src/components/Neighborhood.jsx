import { useEffect, useState } from 'react'
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase.js'
import { computeTree, countTrees } from '../game/logic.js'
import useNow from '../game/useNow.js'
import GardenVisit from './GardenVisit.jsx'

export default function Neighborhood({ uid, player, showToast }) {
  const now = useNow(1000)
  const [neighbors, setNeighbors] = useState(null)
  const [visitUid, setVisitUid] = useState(null)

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

  if (visitUid) {
    return <GardenVisit uid={uid} me={player} targetUid={visitUid} onBack={() => setVisitUid(null)} showToast={showToast} />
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
            <button key={n.id} className="neighbor" onClick={() => setVisitUid(n.id)}>
              <Avatar p={n} />
              <div className="neighbor-info">
                <div className="neighbor-name">{n.displayName}</div>
                <div className="muted">
                  🌳 {countTrees(n.plots)} · 🍎 {fruit} ripe · 🛡️ {n.fenceLevel || 0}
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
