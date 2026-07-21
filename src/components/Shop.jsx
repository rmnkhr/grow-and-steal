import {
  FENCE,
  GOLD_TO_LEAVES,
  WELL,
  GASOLINE,
  SAW,
  POTION_LIST,
} from '../game/config.js'

export default function Shop({ player, savePlayer, showToast }) {
  const lvl = player.fenceLevel || 0
  const atMax = lvl >= FENCE.maxLevel
  const nextCost = atMax ? null : FENCE.cost[lvl + 1]
  const protection = Math.round(lvl * FENCE.protectionPerLevel * 100)
  const level = player.level || 1
  const potions = player.potions || {}

  const buy = async (cost, patch, msg) => {
    if (player.leaves < cost) return showToast('Not enough 🍃 leaves')
    await savePlayer({ leaves: player.leaves - cost, ...patch })
    showToast(msg)
  }

  const buyFence = () => {
    if (atMax) return
    buy(nextCost, { fenceLevel: lvl + 1 }, 'Fence upgraded! 🛡️ Neighbours steal less now.')
  }

  const buyWell = () => {
    if (level < WELL.unlockLevel) return showToast(`Well unlocks at level ${WELL.unlockLevel}`)
    buy(WELL.cost, { hasWell: true }, '⛲ Well built! Your whole garden waters itself now.')
  }

  const buyGasoline = () =>
    buy(GASOLINE.cost, { gasoline: (player.gasoline || 0) + 1 }, `${GASOLINE.emoji} +1 gasoline`)

  const buyPotion = (p) =>
    buy(
      p.cost,
      { potions: { ...potions, [p.key]: (potions[p.key] || 0) + 1 } },
      `${p.emoji} Bought ${p.name} potion`,
    )

  const sellGold = async () => {
    if ((player.gold || 0) < 1) return showToast('No 🍂 gold leaves to exchange')
    await savePlayer({ gold: player.gold - 1, leaves: player.leaves + GOLD_TO_LEAVES })
    showToast(`Exchanged 1 🍂 for 🍃 ${GOLD_TO_LEAVES}`)
  }

  return (
    <div className="shop">
      <h2 className="section-title">🛒 Shop</h2>

      <h3 className="shop-group">🏡 Garden</h3>
      <div className="shop-card">
        <div className="shop-icon">⛲</div>
        <div className="shop-body">
          <div className="shop-name">Well (колодязь)</div>
          <div className="muted">
            {player.hasWell ? 'Built — garden auto-waters' : `Auto-waters everything · needs Lv ${WELL.unlockLevel}`}
          </div>
        </div>
        {player.hasWell ? (
          <div className="pill done">OWNED</div>
        ) : (
          <button className="btn" onClick={buyWell} disabled={player.leaves < WELL.cost || level < WELL.unlockLevel}>
            🍃 {WELL.cost}
          </button>
        )}
      </div>
      <div className="shop-card">
        <div className="shop-icon">🛡️</div>
        <div className="shop-body">
          <div className="shop-name">Fence (забор)</div>
          <div className="muted">Level {lvl}/{FENCE.maxLevel} · blocks {protection}% of raids</div>
        </div>
        {atMax ? (
          <div className="pill done">MAX</div>
        ) : (
          <button className="btn" onClick={buyFence} disabled={player.leaves < nextCost}>
            🍃 {nextCost}
          </button>
        )}
      </div>

      <h3 className="shop-group">✨ Potions (зілля)</h3>
      {POTION_LIST.map((p) => (
        <div className="shop-card" key={p.key}>
          <div className="shop-icon">{p.emoji}</div>
          <div className="shop-body">
            <div className="shop-name">{p.name} <span className="owned-tag">×{potions[p.key] || 0}</span></div>
            <div className="muted">{p.desc}</div>
          </div>
          <button className="btn" onClick={() => buyPotion(p)} disabled={player.leaves < p.cost}>
            🍃 {p.cost}
          </button>
        </div>
      ))}

      <h3 className="shop-group">{SAW.emoji} Raiding gear</h3>
      <div className="shop-card">
        <div className="shop-icon">⛽</div>
        <div className="shop-body">
          <div className="shop-name">Gasoline (бензин) <span className="owned-tag">×{player.gasoline || 0}</span></div>
          <div className="muted">
            Fuel to saw down a neighbour's tree · sawing unlocks at Lv {SAW.unlockLevel}
          </div>
        </div>
        <button className="btn" onClick={buyGasoline} disabled={player.leaves < GASOLINE.cost}>
          🍃 {GASOLINE.cost}
        </button>
      </div>

      <h3 className="shop-group">💱 Exchange</h3>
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
    </div>
  )
}
