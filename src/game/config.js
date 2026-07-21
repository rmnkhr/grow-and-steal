// Game balance & content — faithful to the original drawings.
// Currency: 🍃 leaves (green, main soft currency) + 🍂 gold leaves (premium,
// earned by levelling up). Trees produce fruit over real wall-clock time, but
// only while they still have water.

// ---- Starting purse ---------------------------------------------------------
// Enough to plant on both free plots right away and keep a small buffer, so the
// very first minute of play is active, not a waiting screen.
export const START_LEAVES = 120
export const START_GOLD = 0

// ---- Watering ---------------------------------------------------------------
// Trees grow from real wall-clock time: plant/water now, come back hours later
// and fruit has accumulated (up to capacity) — as long as the tree stayed
// watered. One watering lasts most of a day so trees keep producing while away.
export const WATER_DURATION_MS = 8 * 60 * 60 * 1000 // 8 hours per watering

// ---- Trees -------------------------------------------------------------------
// Four tiers with a clean risk/reward curve. Higher tiers cost more and grow
// slower per fruit, but pay far more per full harvest and per hour — and they
// unlock as you level up, giving the game a sense of progression.
//
//   intervalSec = real seconds per fruit   capacity = max fruit on the tree
//   sell        = leaves per fruit         unlockLevel = player level required
//   full harvest = capacity * sell         (nice round numbers on purpose)
export const TREES = {
  apple: { key: 'apple', name: 'Apple', emoji: '🍎', cost: 25, intervalSec: 60, capacity: 10, sell: 5, unlockLevel: 1 },
  peach: { key: 'peach', name: 'Peach', emoji: '🍑', cost: 75, intervalSec: 120, capacity: 10, sell: 12, unlockLevel: 2 },
  pear: { key: 'pear', name: 'Pear', emoji: '🍐', cost: 150, intervalSec: 180, capacity: 8, sell: 30, unlockLevel: 4 },
  plum: { key: 'plum', name: 'Plum', emoji: '🫐', cost: 300, intervalSec: 300, capacity: 8, sell: 60, unlockLevel: 6 },
}
//   Apple : full 50   in ~10m  → +25 profit,  ~150 leaves/hr (active)
//   Peach : full 120  in ~20m  → +45 profit
//   Pear  : full 240  in ~24m  → +90 profit
//   Plum  : full 480  in ~40m  → +180 profit, best leaves/hr but big upfront cost

export const TREE_LIST = Object.values(TREES)

// ---- Plots -------------------------------------------------------------------
// 9-plot garden. First two are free; the rest are a growing leaf sink so there's
// always something to save toward.
export const PLOT_COUNT = 9
export const PLOT_UNLOCK_COST = [0, 0, 150, 350, 700, 1200, 2000, 3200, 5000]

// ---- Levels / progression ----------------------------------------------------
// XP comes from working your orchard. Harvesting and (especially) stealing level
// you up; each level unlocks better trees and pays out gold + leaves.
export const XP_PER_HARVEST = 1 // per fruit harvested
export const XP_PER_STEAL = 3 // per fruit stolen (stealing is riskier → worth more)

// Cumulative XP needed to REACH each level (index 0 = level 1).
export const LEVEL_XP = [0, 30, 80, 160, 280, 450, 700, 1050, 1500, 2100]
// Past the table, each further level costs a flat step.
export const LEVEL_XP_STEP = 800
// Reward granted on each level-up.
export const LEVELUP_GOLD = 2
export const LEVELUP_LEAVES = 60

// ---- Fence (забор) -----------------------------------------------------------
// Each level blocks another slice of what neighbours can steal from you.
export const FENCE = {
  maxLevel: 3,
  cost: [0, 100, 300, 700], // leaves to reach level 1, 2, 3
  protectionPerLevel: 0.25, // lvl3 => 75% of a raid blocked
}

// ---- Stealing ----------------------------------------------------------------
// A raid takes at most this share of a tree's ripe fruit (before fence),
// and you can only raid the SAME neighbour once per cooldown.
export const STEAL_BASE_SHARE = 0.4
export const STEAL_COOLDOWN_MS = 5 * 60 * 1000 // 5 minutes per neighbour

// ---- Potions / зілля (timed tree boosts) ------------------------------------
// Bought in the Shop, applied to one tree; effect lasts a while.
export const POTION_DURATION_MS = 30 * 60 * 1000 // 30 minutes
export const POTIONS = {
  speed: { key: 'speed', name: 'Speed', emoji: '⚡', cost: 120, factor: 2, desc: '2× faster fruit (best while you watch)' },
  fertility: { key: 'fertility', name: 'Fertility', emoji: '🐝', cost: 150, factor: 1.5, desc: '+50% fruit capacity' },
  drought: { key: 'drought', name: 'Self-water', emoji: '🌀', cost: 100, desc: 'Needs no water' },
}
export const POTION_LIST = Object.values(POTIONS)

// ---- Well / колодязь ---------------------------------------------------------
// A one-time building that keeps your WHOLE garden watered automatically.
export const WELL = { cost: 250, emoji: '⛲', unlockLevel: 3 }

// ---- Saw + gasoline / пила + бензин (offensive raid) -------------------------
// With fuel, a high-level raider can cut down a neighbour's tree entirely,
// taking whatever fruit was on it. Faithful to the drawing's later levels.
export const GASOLINE = { emoji: '⛽', cost: 50 } // leaves per 1 fuel
export const SAW = { emoji: '🪚', fuelCost: 1, unlockLevel: 5 }
// Rate limit: a player may only fell so many trees per rolling window.
export const SAW_LIMIT = { max: 5, windowMs: 60 * 60 * 1000 } // 5 saws / hour

// ---- Coop map / shared territory ---------------------------------------------
// A single shared 5×5 grid where every player holds ONE spot (their foothold).
// Hold it by keeping a tree alive; if an attacker saws your tree down, the spot
// empties and it's a free-for-all to re-claim. Hedge guards buy you saws of grace.
export const MAP_SIZE = 5 // 5×5 = 25 spots
export const MAP_MAX_CELLS = 1 // one spot per player
export const MAP_GUARD = {
  maxLevel: 3,
  cost: [0, 60, 150, 300], // leaves to raise hedge to level 1/2/3
  emoji: '🌿',
}

// ---- Currency exchange -------------------------------------------------------
export const GOLD_TO_LEAVES = 40 // 1 🍂 gold leaf -> 40 🍃 leaves
