import { TREES, WATER_DURATION_MS, PLOT_COUNT, PLOT_UNLOCK_COST } from './config.js'

// A tree stored in Firestore looks like:
// { type, plantedAt, waterUntil, fruit, lastTick }
// All timestamps are epoch millis (numbers) so the math is deterministic and
// works fully client-side — no server ticks required (idle-game style).

// Build a fresh empty player document.
export function newPlayer(user) {
  const plots = Array.from({ length: PLOT_COUNT }, (_, i) => ({
    id: i,
    unlocked: i < 2, // first two plots are free
    tree: null,
  }))
  return {
    displayName: user.displayName || 'Gardener',
    photoURL: user.photoURL || '',
    leaves: 60,
    gold: 3,
    fenceLevel: 0,
    plots,
    inventory: {}, // { apple: n, peach: n, ... } harvested + stolen fruit
    harvested: 0, // lifetime fruit collected (for leaderboard/rank)
    stolen: 0, // lifetime fruit stolen from neighbours
    stolenFrom: {}, // { uid: lastRaidTimestamp } — cooldown bookkeeping
    createdAt: Date.now(),
    lastActive: Date.now(),
  }
}

// Pure growth calculation. Returns an updated tree object + how much fruit grew.
// Fruit only accrues during the watered window (waterUntil).
export function computeTree(tree, now) {
  if (!tree) return { tree: null, gained: 0 }
  const def = TREES[tree.type]
  if (!def) return { tree, gained: 0 }

  const intervalMs = def.intervalSec * 1000
  const lastTick = tree.lastTick || tree.plantedAt
  const effectiveNow = Math.min(now, tree.waterUntil || 0)

  let fruit = tree.fruit || 0
  let newLastTick = lastTick
  let gained = 0

  if (effectiveNow > lastTick && fruit < def.capacity) {
    const ticks = Math.floor((effectiveNow - lastTick) / intervalMs)
    if (ticks > 0) {
      gained = Math.min(ticks, def.capacity - fruit)
      fruit += gained
      newLastTick = lastTick + gained * intervalMs
    }
  }
  // If the tree is dry, freeze the clock at waterUntil so growth resumes fairly
  // once re-watered (rather than instantly dumping backlog).
  if (now > (tree.waterUntil || 0)) {
    newLastTick = Math.max(newLastTick, tree.waterUntil || newLastTick)
  }

  return { tree: { ...tree, fruit, lastTick: newLastTick }, gained }
}

export function isWatered(tree, now) {
  return !!tree && (tree.waterUntil || 0) > now
}

// Seconds until the next fruit ripens (for the countdown UI). null if dry/full.
export function secondsToNextFruit(tree, now) {
  if (!tree) return null
  const def = TREES[tree.type]
  const { tree: t, gained } = computeTree(tree, now)
  void gained
  if (t.fruit >= def.capacity) return null
  if (!isWatered(t, now)) return null
  const intervalMs = def.intervalSec * 1000
  const elapsed = now - (t.lastTick || t.plantedAt)
  return Math.max(0, Math.ceil((intervalMs - elapsed) / 1000))
}

export function plantTree(type, now) {
  return {
    type,
    plantedAt: now,
    waterUntil: now + WATER_DURATION_MS, // starts watered
    fruit: 0,
    lastTick: now,
  }
}

export function waterTree(tree, now) {
  // Settle current growth first, then extend the watered window from `now`.
  const { tree: settled } = computeTree(tree, now)
  return { ...settled, waterUntil: now + WATER_DURATION_MS }
}

export function nextPlotCost(plots) {
  const idx = plots.findIndex((p) => !p.unlocked)
  if (idx === -1) return null
  return { idx, cost: PLOT_UNLOCK_COST[idx] ?? 999 }
}
