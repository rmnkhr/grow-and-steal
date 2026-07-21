import { useEffect, useState } from 'react'
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth'
import { doc, getDoc, onSnapshot, setDoc, updateDoc } from 'firebase/firestore'
import { auth, db, googleProvider } from './firebase.js'
import { newPlayer } from './game/logic.js'
import Login from './components/Login.jsx'
import TopBar from './components/TopBar.jsx'
import Garden from './components/Garden.jsx'
import Shop from './components/Shop.jsx'
import Neighborhood from './components/Neighborhood.jsx'
import Leaderboard from './components/Leaderboard.jsx'
import CoopMap from './components/CoopMap.jsx'

export default function App() {
  const [user, setUser] = useState(undefined) // undefined = loading, null = signed out
  const [player, setPlayer] = useState(null)
  const [tab, setTab] = useState('garden')
  const [toast, setToast] = useState(null)

  // Auth state.
  useEffect(() => {
    return onAuthStateChanged(auth, (u) => setUser(u || null))
  }, [])

  // Ensure a player doc exists, then subscribe to it live.
  useEffect(() => {
    if (!user) {
      setPlayer(null)
      return
    }
    const ref = doc(db, 'players', user.uid)
    let unsub = () => {}
    ;(async () => {
      const snap = await getDoc(ref)
      if (!snap.exists()) {
        await setDoc(ref, newPlayer(user))
      } else {
        // Keep name/photo fresh, mark active.
        await updateDoc(ref, {
          displayName: user.displayName || snap.data().displayName || 'Gardener',
          photoURL: user.photoURL || snap.data().photoURL || '',
          lastActive: Date.now(),
        })
      }
      unsub = onSnapshot(ref, (s) => s.exists() && setPlayer({ id: s.id, ...s.data() }))
    })()
    return () => unsub()
  }, [user])

  const showToast = (msg) => {
    setToast(msg)
    window.clearTimeout(showToast._t)
    showToast._t = window.setTimeout(() => setToast(null), 2600)
  }

  const savePlayer = async (patch) => {
    if (!user) return
    await updateDoc(doc(db, 'players', user.uid), { ...patch, lastActive: Date.now() })
  }

  const login = async () => {
    try {
      await signInWithPopup(auth, googleProvider)
    } catch (e) {
      console.error(e)
      showToast('Login failed: ' + (e.code || e.message))
    }
  }

  if (user === undefined) {
    return <div className="loading">🌱 loading…</div>
  }
  if (!user) return <Login onLogin={login} />
  if (!player) return <div className="loading">🌿 planting your garden…</div>

  return (
    <div className="app">
      <TopBar
        player={player}
        uid={user.uid}
        savePlayer={savePlayer}
        showToast={showToast}
        onSignOut={() => signOut(auth)}
      />

      <main className="stage">
        {tab === 'garden' && (
          <Garden player={player} savePlayer={savePlayer} showToast={showToast} />
        )}
        {tab === 'shop' && (
          <Shop player={player} savePlayer={savePlayer} showToast={showToast} />
        )}
        {tab === 'neighbors' && (
          <Neighborhood
            uid={user.uid}
            player={player}
            savePlayer={savePlayer}
            showToast={showToast}
          />
        )}
        {tab === 'map' && (
          <CoopMap
            uid={user.uid}
            player={player}
            savePlayer={savePlayer}
            showToast={showToast}
            onOpenGarden={() => setTab('garden')}
          />
        )}
        {tab === 'rank' && <Leaderboard uid={user.uid} />}
      </main>

      <nav className="tabbar">
        <TabButton id="garden" tab={tab} setTab={setTab} icon="🌳" label="Garden" />
        <TabButton id="map" tab={tab} setTab={setTab} icon="🗺️" label="Map" />
        <TabButton id="shop" tab={tab} setTab={setTab} icon="🛒" label="Shop" />
        <TabButton id="neighbors" tab={tab} setTab={setTab} icon="🥷" label="Steal" />
        <TabButton id="rank" tab={tab} setTab={setTab} icon="🏆" label="Rank" />
      </nav>

      {toast && <div className="toast">{toast}</div>}
    </div>
  )
}

function TabButton({ id, tab, setTab, icon, label }) {
  return (
    <button className={'tab' + (tab === id ? ' active' : '')} onClick={() => setTab(id)}>
      <span className="tab-icon">{icon}</span>
      <span className="tab-label">{label}</span>
    </button>
  )
}
