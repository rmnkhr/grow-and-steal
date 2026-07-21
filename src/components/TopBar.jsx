export default function TopBar({ player, onSignOut }) {
  return (
    <header className="topbar">
      <div className="brand">🌳 Grow&nbsp;&amp;&nbsp;Steal</div>
      <div className="wallet">
        <span className="coin leaf" title="Leaves">🍃 {player.leaves}</span>
        <span className="coin gold" title="Gold leaves">🍂 {player.gold}</span>
      </div>
      <button className="avatar-btn" onClick={onSignOut} title="Sign out">
        {player.photoURL ? (
          <img src={player.photoURL} alt="" referrerPolicy="no-referrer" />
        ) : (
          <span className="avatar-fallback">{(player.displayName || '?')[0]}</span>
        )}
      </button>
    </header>
  )
}
