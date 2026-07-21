# 🌳 Grow & Steal

A backyard farming game built from a kid's hand-drawn design. Grow an orchard of
fruit trees, water them, harvest the fruit — then sneak into your neighbours'
gardens and **steal** their ripe fruit. Build a fence to protect your own.

Live: **https://growandsteal.web.app**

## Gameplay

- **🌳 Garden** — clear plots, plant trees (🍎 apple, 🍑 peach, 🍐 pear, 🫐 plum),
  water them and harvest fruit into your basket. Sell the basket for 🍃 leaves.
- **🛒 Shop** — buy a fence (забор) to reduce raids, exchange 🍂 gold leaves.
- **🥷 Steal** — visit neighbours' gardens and raid ripe trees (fences and a
  per-neighbour cooldown limit how much you can take).
- **🏆 Rating** — leaderboard across all players.

Trees keep producing only while watered — a thirsty 🍂 tree stops growing fruit.
Growth is computed from timestamps, so it works fully client-side (idle-game style).

## Tech

- React + Vite
- Firebase Auth (Google sign-in), Cloud Firestore (live sync), Firebase Hosting

## Develop

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # -> dist/
```

## Deploy

```bash
npm run build
firebase deploy --project growandsteal          # hosting + firestore rules
```

## Backend setup (one-time, Firebase console)

1. **Firestore** → create the default database.
2. **Authentication** → Sign-in method → enable **Google**.

Then `firebase deploy --only firestore:rules`.

---

Built with [Claude Code](https://claude.com/claude-code) from a child's drawing. 🎨
