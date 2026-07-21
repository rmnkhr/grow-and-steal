import {
  TREES,
  WATER_DURATION_MS,
  PLOT_COUNT,
  PLOT_UNLOCK_COST,
  START_LEAVES,
  START_GOLD,
  LEVEL_XP,
  LEVEL_XP_STEP,
  LEVELUP_GOLD,
  LEVELUP_LEAVES,
  POTIONS,
  POTION_DURATION_MS,
  SAW_LIMIT,
} from './config.js'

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
    leaves: START_LEAVES,
    gold: START_GOLD,
    level: 1,
    xp: 0,
    fenceLevel: 0,
    hasWell: false, // ⛲ auto-waters the whole garden
    potions: {}, // { speed: n, fertility: n, drought: n } owned potions
    gasoline: 0, // ⛽ fuel for sawing down neighbours' trees
    plots,
    inventory: {}, // { apple: n, peach: n, ... } harvested + stolen fruit
    harvested: 0, // lifetime fruit collected (for leaderboard/rank)
    stolen: 0, // lifetime fruit stolen from neighbours
    stolenFrom: {}, // { uid: lastRaidTimestamp } — cooldown bookkeeping
    createdAt: Date.now(),
    lastActive: Date.now(),
  }
}

// ---- Levelling ---------------------------------------------------------------

// Cumulative XP required to reach a given level (level >= 1).
export function xpForLevel(level) {
  if (level <= LEVEL_XP.length) return LEVEL_XP[level - 1]
  return LEVEL_XP[LEVEL_XP.length - 1] + (level - LEVEL_XP.length) * LEVEL_XP_STEP
}

// Which level a given XP total corresponds to.
export function levelForXp(xp) {
  let level = 1
  while (xp >= xpForLevel(level + 1)) level++
  return level
}

// Progress within the current level, for the XP bar. Returns 0..1.
export function levelProgress(xp) {
  const lvl = levelForXp(xp)
  const base = xpForLevel(lvl)
  const next = xpForLevel(lvl + 1)
  return { level: lvl, into: xp - base, span: next - base, frac: (xp - base) / (next - base) }
}

// Apply an XP gain, returning the fields that changed (including level-up
// rewards). Pure: safe to call on the client and inside a Firestore transaction.
export function grantXp(player, amount) {
  const xp = (player.xp || 0) + amount
  const oldLevel = player.level || levelForXp(player.xp || 0)
  const newLevel = levelForXp(xp)
  let gold = player.gold || 0
  let leaves = player.leaves || 0
  for (let l = oldLevel + 1; l <= newLevel; l++) {
    gold += LEVELUP_GOLD
    leaves += LEVELUP_LEAVES
  }
  return { xp, level: newLevel, gold, leaves, leveledUp: newLevel > oldLevel, newLevel }
}

// A boost is active if its "until" timestamp is in the future.
const active = (until, now) => !!until && until > now

// Effective fruit capacity — the fertility potion (🐝) raises it by 50%.
export function effectiveCapacity(tree, now) {
  const def = TREES[tree.type]
  const b = tree.boosts || {}
  return active(b.fertilityUntil, now)
    ? Math.ceil(def.capacity * POTIONS.fertility.factor)
    : def.capacity
}

// The timestamp until which a tree counts as watered. A well (⛲) waters
// forever; the self-water potion (🌀) waters until its own expiry.
function wateredUntil(tree, opts) {
  const b = tree.boosts || {}
  if (opts && opts.well) return Infinity
  return Math.max(tree.waterUntil || 0, b.autoWaterUntil || 0)
}

// Current seconds-per-fruit, halved while the speed potion (⚡) is active.
function currentIntervalMs(tree, now) {
  const def = TREES[tree.type]
  const b = tree.boosts || {}
  const speed = active(b.speedUntil, now) ? POTIONS.speed.factor : 1
  return (def.intervalSec * 1000) / speed
}

// Pure growth calculation. Returns an updated tree object + how much fruit grew.
// Fruit only accrues while the tree is watered (well / rain window / 🌀 potion).
// `opts.well` = the OWNER has a well (whole-garden auto-water).
export function computeTree(tree, now, opts = {}) {
  if (!tree) return { tree: null, gained: 0 }
  const def = TREES[tree.type]
  if (!def) return { tree, gained: 0 }

  const intervalMs = currentIntervalMs(tree, now)
  const cap = effectiveCapacity(tree, now)
  const wUntil = wateredUntil(tree, opts)
  const lastTick = tree.lastTick || tree.plantedAt
  const effectiveNow = Math.min(now, wUntil)

  let fruit = tree.fruit || 0
  let newLastTick = lastTick
  let gained = 0

  if (effectiveNow > lastTick && fruit < cap) {
    const ticks = Math.floor((effectiveNow - lastTick) / intervalMs)
    if (ticks > 0) {
      gained = Math.min(ticks, cap - fruit)
      fruit += gained
      newLastTick = lastTick + gained * intervalMs
    }
  }
  // If the tree is dry, freeze the clock at waterUntil so growth resumes fairly
  // once re-watered (rather than instantly dumping backlog). (No-op for wells.)
  if (now > wUntil) {
    newLastTick = Math.max(newLastTick, wUntil)
  }

  return { tree: { ...tree, fruit, lastTick: newLastTick }, gained }
}

export function isWatered(tree, now, opts = {}) {
  return !!tree && wateredUntil(tree, opts) > now
}

// Seconds until the next fruit ripens (for the countdown UI). null if dry/full.
export function secondsToNextFruit(tree, now, opts = {}) {
  if (!tree) return null
  const { tree: t } = computeTree(tree, now, opts)
  if (t.fruit >= effectiveCapacity(t, now)) return null
  if (!isWatered(t, now, opts)) return null
  const intervalMs = currentIntervalMs(t, now)
  const elapsed = now - (t.lastTick || t.plantedAt)
  return Math.max(0, Math.ceil((intervalMs - elapsed) / 1000))
}

// Apply a potion to a tree — settle current growth first, then extend the boost.
export function applyPotion(tree, kind, now, opts = {}) {
  const { tree: settled } = computeTree(tree, now, opts)
  const boosts = { ...(settled.boosts || {}) }
  const until = now + POTION_DURATION_MS
  const field = { speed: 'speedUntil', fertility: 'fertilityUntil', drought: 'autoWaterUntil' }[kind]
  boosts[field] = Math.max(boosts[field] || 0, until)
  return { ...settled, boosts }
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

export function waterTree(tree, now, opts = {}) {
  // Settle current growth first, then extend the watered window from `now`.
  const { tree: settled } = computeTree(tree, now, opts)
  return { ...settled, waterUntil: now + WATER_DURATION_MS }
}

// How many plots currently hold a tree (used for map-spot ownership).
export function countTrees(plots) {
  return (plots || []).filter((p) => p.tree).length
}

// Saw rate-limit bookkeeping. Given a player's log of recent saw timestamps,
// returns how many saws remain in the window and when a slot next frees up.
export function sawWindow(player, now) {
  const recent = (player.sawLog || []).filter((t) => now - t < SAW_LIMIT.windowMs)
  const left = Math.max(0, SAW_LIMIT.max - recent.length)
  const nextInMs = left > 0 || recent.length === 0 ? 0 : SAW_LIMIT.windowMs - (now - Math.min(...recent))
  return { recent, left, max: SAW_LIMIT.max, nextInMs }
}

export function nextPlotCost(plots) {
  const idx = plots.findIndex((p) => !p.unlocked)
  if (idx === -1) return null
  return { idx, cost: PLOT_UNLOCK_COST[idx] ?? 999 }
}
