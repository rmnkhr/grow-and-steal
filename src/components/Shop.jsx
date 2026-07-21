import { FENCE, GOLD_TO_LEAVES } from '../game/config.js'

export default function Shop({ player, savePlayer, showToast }) {
  const lvl = player.fenceLevel || 0
  const atMax = lvl >= FENCE.maxLevel
  const nextCost = atMax ? null : FENCE.cost[lvl + 1]
  const protection = Math.round(lvl * FENCE.protectionPerLevel * 100)

  const buyFence = async () => {
    if (atMax) return
    if (player.leaves < nextCost) return showToast('Not enough 🍃 leaves')
    await savePlayer({ fenceLevel: lvl + 1, leaves: player.leaves - nextCost })
    showToast('Fence upgraded! 🛡️ Neighbours steal less now.')
  }

  const sellGold = async () => {
    if ((player.gold || 0) < 1) return showToast('No 🍂 gold leaves to exchange')
    await savePlayer({ gold: player.gold - 1, leaves: player.leaves + GOLD_TO_LEAVES })
    showToast(`Exchanged 1 🍂 for 🍃 ${GOLD_TO_LEAVES}`)
  }

  return (
    <div className="shop">
      <h2 className="section-title">🛒 Shop</h2>

      <div className="shop-card">
        <div className="shop-icon">🛡️</div>
        <div className="shop-body">
          <div className="shop-name">Fence (забор)</div>
          <div className="muted">
            Level {lvl}/{FENCE.maxLevel} · blocks {protection}% of raids
          </div>
        </div>
        {atMax ? (
          <div className="pill done">MAX</div>
        ) : (
          <button className="btn" onClick={buyFence} disabled={player.leaves < nextCost}>
            🍃 {nextCost}
          </button>
        )}
      </div>

      <div className="shop-card">
        <div className="shop-icon">🍂</div>
        <div className="shop-body">
          <div className="shop-name">Exchange gold leaf</div>
          <div className="muted">1 🍂 → 🍃 {GOLD_TO_LEAVES}</div>
        </div>
        <button className="btn" onClick={sellGold} disabled={(player.gold || 0) < 1}>
          Trade
        </button>
      </div>

      <p className="hint">
        🌱 Tip: plant trees & clear new plots from the <b>Garden</b> tab. Water keeps fruit
        growing — a thirsty 🍂 tree stops producing!
      </p>
    </div>
  )
}
