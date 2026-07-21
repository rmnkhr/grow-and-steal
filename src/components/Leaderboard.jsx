import { useEffect, useState } from 'react'
import { collection, getDocs, limit, query } from 'firebase/firestore'
import { db } from '../firebase.js'

const score = (p) => (p.harvested || 0) + (p.stolen || 0) * 2

export default function Leaderboard({ uid }) {
  const [rows, setRows] = useState(null)

  useEffect(() => {
    ;(async () => {
      const snap = await getDocs(query(collection(db, 'players'), limit(50)))
      const list = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((p) => p.displayName) // real signed-in players only
        .sort((a, b) => (b.level || 1) - (a.level || 1) || score(b) - score(a))
      setRows(list)
    })()
  }, [])

  return (
    <div className="leaderboard">
      <h2 className="section-title">🏆 Rating</h2>
      {rows === null && <div className="muted">Tallying the harvest…</div>}
      <div className="rank-list">
        {rows?.map((p, i) => (
          <div key={p.id} className={'rank-row' + (p.id === uid ? ' me' : '')}>
            <span className="rank-num">{['🥇', '🥈', '🥉'][i] || i + 1}</span>
            {p.photoURL ? (
              <img className="n-avatar" src={p.photoURL} alt="" referrerPolicy="no-referrer" />
            ) : (
              <span className="n-avatar fallback">{(p.displayName || '?')[0]}</span>
            )}
            <span className="rank-name">{p.displayName}</span>
            <span className="rank-lvl">Lv {p.level || 1}</span>
            <span className="rank-score">{score(p)}</span>
          </div>
        ))}
      </div>
      <p className="hint">Ranked by level · score = harvested 🧺 + stolen 🥷×2</p>
    </div>
  )
}
