import { TREES } from '../game/config.js'
import { computeTree, isWatered, secondsToNextFruit } from '../game/logic.js'

function fmt(s) {
  if (s == null) return ''
  if (s < 60) return `${s}s`
  const m = Math.floor(s / 60)
  const r = s % 60
  return r ? `${m}m ${String(r).padStart(2, '0')}s` : `${m}m`
}

// Renders a single garden plot. Read-only mode is used in the Neighborhood view.
export default function Plot({ plot, now, onPlant, onWater, onHarvest, onUnlock, unlockCost, readOnly }) {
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
  const { tree } = computeTree(plot.tree, now)
  const watered = isWatered(tree, now)
  const fruit = tree.fruit || 0
  const full = fruit >= def.capacity
  const nextIn = secondsToNextFruit(tree, now)

  const stage = fruit >= def.capacity ? 'ripe' : fruit > 0 ? 'growing' : watered ? 'sprout' : 'dry'

  return (
    <div className={'plot tree stage-' + stage}>
      <div className="tree-emoji">
        <span className="canopy">{watered ? '🌳' : '🍂'}</span>
        {fruit > 0 && <span className="fruit-badge">{def.emoji} {fruit}</span>}
      </div>

      <div className="tree-name">{def.name}</div>

      {!watered && <div className="status thirsty">💧 thirsty!</div>}
      {watered && !full && nextIn != null && (
        <div className="status">🌱 next {fmt(nextIn)}</div>
      )}
      {full && <div className="status ripe">✨ full!</div>}

      {!readOnly && (
        <div className="tree-actions">
          <button className="mini water" onClick={onWater}>💧</button>
          <button className="mini harvest" onClick={onHarvest} disabled={fruit === 0}>
            🧺 {fruit}
          </button>
        </div>
      )}
    </div>
  )
}
