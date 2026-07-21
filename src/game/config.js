// Game balance & content — faithful to the original drawings.
// Currency: 🍃 leaves (green, main soft currency) + 🍂 gold leaves (premium).
// Trees produce fruit over real time, but only while they still have water.

// How long a single watering keeps a tree productive (ms).
export const WATER_DURATION_MS = 6 * 60 * 1000 // 6 minutes per watering

// Fruit trees available in the Tree Shop (Магазин дерева).
// interval = seconds to grow one fruit; capacity = max fruit held on the tree.
export const TREES = {
  apple: { key: 'apple', name: 'Apple', emoji: '🍎', cost: 20, intervalSec: 30, capacity: 8, sell: 4 },
  peach: { key: 'peach', name: 'Peach', emoji: '🍑', cost: 40, intervalSec: 45, capacity: 8, sell: 7 },
  pear: { key: 'pear', name: 'Pear', emoji: '🍐', cost: 60, intervalSec: 55, capacity: 6, sell: 10 },
  plum: { key: 'plum', name: 'Plum', emoji: '🫐', cost: 80, intervalSec: 70, capacity: 6, sell: 14 },
}

export const TREE_LIST = Object.values(TREES)

// Garden layout: a grid of plots. The first ones are free/cheap; later plots
// cost more leaves to unlock — mirroring the 100/200/400/500 grid in the drawing.
export const PLOT_COUNT = 9
export const PLOT_UNLOCK_COST = [0, 0, 100, 100, 200, 300, 400, 400, 500]

// Fence (забор) — each level reduces the share a neighbour can steal.
// Level 0 = no fence (100% stealable), each level blocks an extra 20%.
export const FENCE = {
  maxLevel: 3,
  cost: [0, 50, 150, 300], // cost to reach level 1, 2, 3
  protectionPerLevel: 0.25, // 25% less stealable per level (lvl3 => 75% protected)
}

// A thief can take at most this share of a tree's ripe fruit in one raid,
// before fence protection is applied.
export const STEAL_BASE_SHARE = 0.5
// Cooldown between raiding the SAME neighbour (ms).
export const STEAL_COOLDOWN_MS = 60 * 1000

export const START_LEAVES = 60
export const START_GOLD = 3

// Value of the two leaf currencies (from the "10" / "3" note in the drawing).
export const GOLD_TO_LEAVES = 25 // 1 gold leaf sells for 25 green leaves
