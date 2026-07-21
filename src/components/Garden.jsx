import { useState } from 'react'
import {
  TREES,
  TREE_LIST,
  XP_PER_HARVEST,
  LEVELUP_GOLD,
  LEVELUP_LEAVES,
  POTIONS,
  POTION_LIST,
} from '../game/config.js'
import { computeTree, plantTree, waterTree, nextPlotCost, grantXp, applyPotion } from '../game/logic.js'
import useNow from '../game/useNow.js'
import Plot from './Plot.jsx'

export default function Garden({ player, savePlayer, showToast }) {
  const now = useNow(1000)
  const [planting, setPlanting] = useState(null) // plot index awaiting a tree choice
  const [potionFor, setPotionFor] = useState(null) // plot index awaiting a potion choice

  const well = !!player.hasWell
  const potionsOwned = player.potions || {}
  const plots = player.plots || []
  const inventory = player.inventory || {}
  const basketCount = Object.values(inventory).reduce((a, b) => a + b, 0)
  const basketValue = Object.entries(inventory).reduce(
    (sum, [type, n]) => sum + (TREES[type]?.sell || 0) * n,
    0,
  )

  const updatePlot = (idx, mutate) => {
    const next = plots.map((p) => ({ ...p }))
    mutate(next[idx])
    return next
  }

  const choosePlant = async (type) => {
    const def = TREES[type]
    if ((player.level || 1) < def.unlockLevel)
      return showToast(`${def.name} unlocks at level ${def.unlockLevel}`)
    if (player.leaves < def.cost) return showToast('Not enough 🍃 leaves')
    const idx = planting
    setPlanting(null)
    const next = updatePlot(idx, (p) => (p.tree = plantTree(type, Date.now())))
    await savePlayer({ plots: next, leaves: player.leaves - def.cost })
    showToast(`Planted a ${def.name}! ${def.emoji}`)
  }

  const water = async (idx) => {
    const next = updatePlot(idx, (p) => (p.tree = waterTree(p.tree, Date.now(), { well })))
    await savePlayer({ plots: next })
  }

  const usePotion = async (kind) => {
    const idx = potionFor
    setPotionFor(null)
    if ((potionsOwned[kind] || 0) < 1) return showToast('You have none of that potion')
    const next = updatePlot(idx, (p) => (p.tree = applyPotion(p.tree, kind, Date.now(), { well })))
    const pot = { ...potionsOwned, [kind]: potionsOwned[kind] - 1 }
    await savePlayer({ plots: next, potions: pot })
    showToast(`${POTIONS[kind].emoji} ${POTIONS[kind].name} applied!`)
  }

  const harvest = async (idx) => {
    const nowMs = Date.now()
    const { tree } = computeTree(plots[idx].tree, nowMs, { well })
    const picked = tree.fruit || 0
    if (picked === 0) return
    const type = tree.type
    const next = updatePlot(idx, (p) => (p.tree = { ...tree, fruit: 0, lastTick: nowMs }))
    const inv = { ...inventory, [type]: (inventory[type] || 0) + picked }
    const xp = grantXp(player, picked * XP_PER_HARVEST)
    await savePlayer({
      plots: next,
      inventory: inv,
      harvested: (player.harvested || 0) + picked,
      xp: xp.xp,
      level: xp.level,
      gold: xp.gold,
      leaves: xp.leaves,
    })
    showToast(
      xp.leveledUp
        ? `🎉 Level ${xp.newLevel}! Bonus 🍂${LEVELUP_GOLD} + 🍃${LEVELUP_LEAVES}`
        : `Harvested ${picked} ${TREES[type].emoji} into your basket`,
    )
  }

  const unlock = async (idx) => {
    const info = nextPlotCost(plots)
    if (!info || info.idx !== idx) return
    if (player.leaves < info.cost) return showToast('Not enough 🍃 to clear this plot')
    const next = updatePlot(idx, (p) => (p.unlocked = true))
    await savePlayer({ plots: next, leaves: player.leaves - info.cost })
    showToast('New plot cleared! 🌱')
  }

  const sellBasket = async () => {
    if (basketCount === 0) return showToast('Basket is empty')
    await savePlayer({ inventory: {}, leaves: player.leaves + basketValue })
    showToast(`Sold ${basketCount} fruit for 🍃 ${basketValue}`)
  }

  const unlockInfo = nextPlotCost(plots)

  return (
    <div className="garden">
      <div className="basket-bar">
        <div className="basket-info">
          🧺 Basket: <b>{basketCount}</b> fruit
          {basketCount > 0 && <span className="basket-value"> · worth 🍃 {basketValue}</span>}
        </div>
        <button className="btn small" onClick={sellBasket} disabled={basketCount === 0}>
          Sell all
        </button>
      </div>

      <div className="plot-grid">
        {plots.map((plot) => (
          <Plot
            key={plot.id}
            plot={plot}
            now={now}
            well={well}
            unlockCost={unlockInfo && unlockInfo.idx === plot.id ? unlockInfo.cost : null}
            onPlant={() => setPlanting(plot.id)}
            onWater={() => water(plot.id)}
            onHarvest={() => harvest(plot.id)}
            onUnlock={() => unlock(plot.id)}
            onPotion={() => setPotionFor(plot.id)}
          />
        ))}
      </div>

      {planting !== null && (
        <div className="modal-backdrop" onClick={() => setPlanting(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>🌳 Tree Shop</h3>
            <p className="muted">Pick a sapling to plant</p>
            <div className="tree-shop">
              {TREE_LIST.map((t) => {
                const locked = (player.level || 1) < t.unlockLevel
                const poor = player.leaves < t.cost
                return (
                  <button
                    key={t.key}
                    className={'tree-buy' + (locked ? ' locked' : '')}
                    disabled={locked || poor}
                    onClick={() => choosePlant(t.key)}
                  >
                    <span className="big-emoji">{t.emoji}</span>
                    <span className="tree-buy-name">{t.name}</span>
                    {locked ? (
                      <span className="tree-buy-lock">🔒 Lvl {t.unlockLevel}</span>
                    ) : (
                      <>
                        <span className="tree-buy-cost">🍃 {t.cost}</span>
                        <span className="tree-buy-yield">×{t.capacity} · sells 🍃 {t.sell}</span>
                      </>
                    )}
                  </button>
                )
              })}
            </div>
            <button className="btn ghost" onClick={() => setPlanting(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {potionFor !== null && (
        <div className="modal-backdrop" onClick={() => setPotionFor(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>✨ Potions (зілля)</h3>
            <p className="muted">Use a potion on this tree · buy more in the Shop</p>
            <div className="tree-shop">
              {POTION_LIST.map((p) => {
                const owned = potionsOwned[p.key] || 0
                return (
                  <button
                    key={p.key}
                    className="tree-buy"
                    disabled={owned < 1}
                    onClick={() => usePotion(p.key)}
                  >
                    <span className="big-emoji">{p.emoji}</span>
                    <span className="tree-buy-name">{p.name}</span>
                    <span className="tree-buy-yield">{p.desc}</span>
                    <span className="tree-buy-cost">owned: {owned}</span>
                  </button>
                )
              })}
            </div>
            <button className="btn ghost" onClick={() => setPotionFor(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
