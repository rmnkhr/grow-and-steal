import { useEffect, useState } from 'react'
import { collection, doc, onSnapshot, runTransaction } from 'firebase/firestore'
import { db } from '../firebase.js'
import { TREES, MAP_SIZE, MAP_MAX_CELLS } from '../game/config.js'
import { computeTree, countTrees } from '../game/logic.js'
import useNow from '../game/useNow.js'
import GardenVisit from './GardenVisit.jsx'

export default function CoopMap({ uid, player, savePlayer, showToast, onOpenGarden }) {
  const now = useNow(1000)
  const [cells, setCells] = useState({})
  const [players, setPlayers] = useState({})
  const [claiming, setClaiming] = useState(null) // cellId being claimed
  const [visitUid, setVisitUid] = useState(null) // enemy garden being viewed
  const [cellsLoaded, setCellsLoaded] = useState(false)

  useEffect(() => onSnapshot(collection(db, 'mapCells'), (snap) => {
    const m = {}
    snap.forEach((d) => (m[d.id] = d.data()))
    setCells(m)
    setCellsLoaded(true)
  }), [])

  useEffect(() => onSnapshot(collection(db, 'players'), (snap) => {
    const m = {}
    snap.forEach((d) => (m[d.id] = d.data()))
    setPlayers(m)
  }), [])

  const myCellId = Object.keys(cells).find((id) => cells[id]?.ownerUid === uid) || null
  const iHoldSpot = !!myCellId
  const myTrees = countTrees(player.plots)

  // Keep player.mapCell in sync with reality (our spot may have been sawed away
  // by someone else, which we can't detect until the map snapshot loads).
  useEffect(() => {
    if (!cellsLoaded) return
    if ((player.mapCell || null) !== myCellId) savePlayer({ mapCell: myCellId })
  }, [cellsLoaded, myCellId]) // eslint-disable-line react-hooks/exhaustive-deps

  const claim = async (cellId) => {
    if (iHoldSpot) return showToast('You already hold a spot — only one each!')
    if (myTrees < 1) return showToast('Plant a tree in your Garden first, then claim a spot 🌳')
    setClaiming(null)
    try {
      await runTransaction(db, async (tx) => {
        const cellRef = doc(db, 'mapCells', cellId)
        const meRef = doc(db, 'players', uid)
        const cSnap = await tx.get(cellRef)
        const meSnap = await tx.get(meRef)
        if (cSnap.exists() && cSnap.data().ownerUid) throw new Error('taken')
        const me = meSnap.data()
        if (countTrees(me.plots) < 1) throw new Error('notrees')
        const nowMs = Date.now()
        tx.set(cellRef, {
          ownerUid: uid,
          ownerName: me.displayName || 'Gardener',
          ownerPhoto: me.photoURL || '',
          claimedAt: nowMs,
        })
        tx.update(meRef, { mapCell: cellId, lastActive: nowMs })
      })
      showToast('🚩 Spot claimed! Keep a tree alive to hold it.')
    } catch (e) {
      showToast({ taken: 'Someone just grabbed that spot!', notrees: 'Plant a tree first 🌳' }[e.message] || 'Could not claim')
    }
  }

  if (visitUid) {
    return <GardenVisit uid={uid} me={player} targetUid={visitUid} onBack={() => setVisitUid(null)} showToast={showToast} />
  }

  const gardenStats = (ownerUid) => {
    const p = players[ownerUid]
    if (!p) return { trees: 0, ripe: 0 }
    const plots = p.plots || []
    return {
      trees: countTrees(plots),
      ripe: plots.reduce((s, pl) => s + (pl.tree ? computeTree(pl.tree, now, { well: p.hasWell }).tree.fruit : 0), 0),
    }
  }

  const rows = []
  for (let r = 0; r < MAP_SIZE; r++) {
    const row = []
    for (let col = 0; col < MAP_SIZE; col++) {
      const id = `${r}-${col}`
      const c = cells[id]
      const mine = c?.ownerUid === uid
      const stats = c ? gardenStats(c.ownerUid) : null
      const onClick = () => {
        if (!c) setClaiming(id)
        else if (mine) onOpenGarden()
        else setVisitUid(c.ownerUid)
      }
      row.push(
        <button key={id} className={'map-cell' + (c ? (mine ? ' mine' : ' enemy') : ' empty')} onClick={onClick}>
          {c ? (
            <>
              {c.ownerPhoto ? (
                <img className="cell-owner" src={c.ownerPhoto} alt="" referrerPolicy="no-referrer" />
              ) : (
                <span className="cell-owner fallback">{(c.ownerName || '?')[0]}</span>
              )}
              <span className="cell-tree">🌳</span>
              <span className="cell-count">{stats.trees}</span>
              {stats.ripe > 0 && <span className="cell-fruit">{stats.ripe}</span>}
            </>
          ) : (
            <span className="cell-plus">＋</span>
          )}
        </button>,
      )
    }
    rows.push(<div className="map-row" key={r}>{row}</div>)
  }

  return (
    <div className="coopmap">
      <h2 className="section-title">🗺️ Coop Map</h2>
      <p className="map-hint">
        Each spot is a gardener's plot. Tap yours to tend it, tap a rival's to raid it. Keep at
        least one tree alive to hold your spot — get your whole garden sawed down and you lose it!
        {' '}{iHoldSpot ? '🟢 you hold a spot' : '⚪ tap an empty spot to claim it'}
      </p>
      <div className="map-grid">{rows}</div>

      {claiming && (
        <div className="modal-backdrop" onClick={() => setClaiming(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>🚩 Claim this spot</h3>
            {iHoldSpot ? (
              <p className="muted">You already hold a spot — defend the one you have! 🛡️</p>
            ) : myTrees < 1 ? (
              <p className="muted">Plant a tree in your <b>Garden</b> tab first, then come claim a spot. 🌳</p>
            ) : (
              <p className="muted">
                This binds your garden ({myTrees} 🌳) to this spot. Hold it by keeping a tree alive.
              </p>
            )}
            <div className="sheet-actions">
              <button className="btn" onClick={() => claim(claiming)} disabled={iHoldSpot || myTrees < 1}>
                🚩 Claim
              </button>
              <button className="btn ghost" onClick={() => setClaiming(null)}>Cancel</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
