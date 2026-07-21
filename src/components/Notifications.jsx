import { useEffect, useRef, useState } from 'react'
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore'
import { db } from '../firebase.js'
import { TREES } from '../game/config.js'

function timeAgo(ms) {
  const s = Math.floor((Date.now() - ms) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  return `${Math.floor(s / 86400)}d ago`
}

function line(e) {
  const fruit = TREES[e.fruitType]?.emoji || '🍎'
  switch (e.type) {
    case 'saw':
      return `🪚 ${e.byName} cut down your tree${e.fruit ? ` and grabbed ${e.fruit} ${fruit}` : ''}!`
    case 'map-lost':
      return `🚩 ${e.byName} destroyed your tree and took your map spot!`
    case 'map-guard':
      return `🌿 ${e.byName} is hacking at your hedge — ${e.fruit} guard left!`
    default:
      return `🥷 ${e.byName} stole ${e.fruit} ${fruit} from you!`
  }
}

// Renders the bell + dropdown. Listens to this player's raid events and raises
// an in-app toast + a browser notification (when the tab is open) for new ones.
export default function Notifications({ uid, player, savePlayer, showToast }) {
  const [events, setEvents] = useState([])
  const [open, setOpen] = useState(false)
  const [perm, setPerm] = useState(typeof Notification !== 'undefined' ? Notification.permission : 'unsupported')
  // Only alert for events that arrive after this component mounts (don't replay history).
  const sinceRef = useRef(Date.now())

  const seenAt = player.notificationsSeenAt || 0
  const unread = events.filter((e) => e.at > seenAt).length

  // Keep the latest toast fn in a ref so the listener effect depends only on uid.
  const toastRef = useRef(showToast)
  toastRef.current = showToast

  useEffect(() => {
    const q = query(collection(db, 'players', uid, 'events'), orderBy('at', 'desc'), limit(30))
    return onSnapshot(q, (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      setEvents(list)
      // Fire alerts for genuinely new events (newer than mount, unseen before).
      const fresh = list.filter((e) => e.at > sinceRef.current).sort((a, b) => a.at - b.at)
      if (fresh.length) {
        sinceRef.current = fresh[fresh.length - 1].at
        const msg = fresh.length === 1 ? line(fresh[0]) : `🚨 ${fresh.length} raids on your garden!`
        toastRef.current(msg)
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          try {
            new Notification('Grow & Steal', { body: msg, tag: 'grow-and-steal-raid' })
          } catch { /* some browsers only allow notifications from a SW; ignore */ }
        }
      }
    })
  }, [uid])

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (next) {
      // Opening the panel marks everything seen and is a good moment to ask for permission.
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        try { setPerm(await Notification.requestPermission()) } catch { /* ignore */ }
      }
      if (events.length && events[0].at > seenAt) {
        savePlayer({ notificationsSeenAt: Date.now() })
      }
    }
  }

  const enableAlerts = async () => {
    if (typeof Notification === 'undefined') return
    try { setPerm(await Notification.requestPermission()) } catch { /* ignore */ }
  }

  return (
    <div className="notif">
      <button className="bell-btn" onClick={toggle} title="Raids on your garden">
        🔔
        {unread > 0 && <span className="bell-badge">{unread > 9 ? '9+' : unread}</span>}
      </button>

      {open && (
        <>
          <div className="notif-backdrop" onClick={() => setOpen(false)} />
          <div className="notif-panel">
            <div className="notif-head">
              <b>Raid alerts</b>
              <button className="notif-close" onClick={() => setOpen(false)}>✕</button>
            </div>

            {perm !== 'granted' && perm !== 'unsupported' && (
              <button className="btn small enable-alerts" onClick={enableAlerts}>
                🔔 Turn on browser alerts
              </button>
            )}

            {events.length === 0 ? (
              <div className="notif-empty">No raids yet. Your fruit is safe… for now. 🛡️</div>
            ) : (
              <ul className="notif-list">
                {events.map((e) => (
                  <li key={e.id} className={'notif-item' + (e.at > seenAt ? ' fresh' : '')}>
                    {e.byPhoto ? (
                      <img className="n-avatar sm" src={e.byPhoto} alt="" referrerPolicy="no-referrer" />
                    ) : (
                      <span className="n-avatar sm fallback">{(e.byName || '?')[0]}</span>
                    )}
                    <div className="notif-text">
                      <div>{line(e)}</div>
                      <div className="muted">{timeAgo(e.at)}</div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  )
}
