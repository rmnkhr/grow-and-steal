import { levelProgress } from '../game/logic.js'
import Notifications from './Notifications.jsx'

export default function TopBar({ player, uid, savePlayer, showToast, onSignOut }) {
  const prog = levelProgress(player.xp || 0)
  return (
    <header className="topbar">
      <div className="lvl-badge" title={`${prog.into}/${prog.span} XP to next level`}>
        <span className="lvl-num">Lv {prog.level}</span>
        <span className="xp-bar">
          <span className="xp-fill" style={{ width: `${Math.min(100, prog.frac * 100)}%` }} />
        </span>
      </div>
      <div className="wallet">
        <span className="coin leaf" title="Leaves">🍃 {player.leaves}</span>
        <span className="coin gold" title="Gold leaves">🍂 {player.gold}</span>
      </div>
      <Notifications uid={uid} player={player} savePlayer={savePlayer} showToast={showToast} />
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
