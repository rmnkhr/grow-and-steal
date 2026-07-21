export default function Login({ onLogin }) {
  return (
    <div className="login">
      <div className="login-card">
        <div className="login-scene">
          <span className="cloud">☁️</span>
          <span className="sun">☀️</span>
          <div className="hills">🌳🌲🌳🍎🌳🌲</div>
        </div>
        <h1 className="title">Grow&nbsp;&amp;&nbsp;Steal</h1>
        <p className="subtitle">Grow your orchard. Raid your neighbours. 🥷🍎</p>
        <button className="btn google" onClick={onLogin}>
          <span className="g">G</span> Sign in with Google
        </button>
        <p className="tiny">A backyard game — built from a kid's drawing.</p>
      </div>
    </div>
  )
}
