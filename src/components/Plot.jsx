import { TREES } from '../game/config.js'
import { computeTree, isWatered, secondsToNextFruit, effectiveCapacity } from '../game/logic.js'

function fmt(s) {
  if (s == null) return ''
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return r ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`
}

// Renders a single garden plot. Read-only mode is used in the Neighborhood view.
// `well` = the owner of this plot has a well (auto-water).
export default function Plot({ plot, now, well, onPlant, onWater, onHarvest, onUnlock, onPotion, unlockCost, readOnly }) {
  const opts = { well }

  if (!plot.unlocked) {
    return (
      <button
        className="plot locked"
        onClick={readOnly ? undefined : onUnlock}
        disabled={readOnly || unlockCost == null}
      >
        <span className="lock">🔒</span>
        {!readOnly && unlockCost != null && <span className="unlock-cost">🍃 {unlockCost}</span>}
      </button>
    )
  }

  if (!plot.tree) {
    return (
      <button className="plot empty" onClick={readOnly ? undefined : onPlant} disabled={readOnly}>
        <span className="soil">🟫</span>
        {!readOnly && <span className="plus">＋ plant</span>}
      </button>
    )
  }

  const def = TREES[plot.tree.type]
  const { tree } = computeTree(plot.tree, now, opts)
  const watered = isWatered(tree, now, opts)
  const fruit = tree.fruit || 0
  const cap = effectiveCapacity(tree, now)
  const full = fruit >= cap
  const nextIn = secondsToNextFruit(tree, now, opts)
  const b = tree.boosts || {}

  const stage = full ? 'ripe' : fruit > 0 ? 'growing' : watered ? 'sprout' : 'dry'

  return (
    <div className={'plot tree stage-' + stage}>
      <div className="boost-row">
        {well && <span className="boost" title="Well: auto-watered">⛲</span>}
        {b.speedUntil > now && <span className="boost" title="Speed">⚡</span>}
        {b.fertilityUntil > now && <span className="boost" title="Fertility">🐝</span>}
        {b.autoWaterUntil > now && !well && <span className="boost" title="Self-watering">🌀</span>}
      </div>

      <div className="tree-emoji">
        <span className="canopy">{watered ? '🌳' : '🍂'}</span>
        {fruit > 0 && <span className="fruit-badge">{def.emoji} {fruit}</span>}
      </div>

      <div className="tree-name">{def.name}</div>

      {!watered && <div className="status thirsty">💧 thirsty!</div>}
      {watered && !full && nextIn != null && <div className="status">🌱 next {fmt(nextIn)}</div>}
      {full && <div className="status ripe">✨ full!</div>}

      {!readOnly && (
        <div className="tree-actions">
          {!well && <button className="mini water" onClick={onWater}>💧</button>}
          <button className="mini potion" onClick={onPotion}>✨</button>
          <button className="mini harvest" onClick={onHarvest} disabled={fruit === 0}>
            🧺 {fruit}
          </button>
        </div>
      )}
    </div>
  )
}
