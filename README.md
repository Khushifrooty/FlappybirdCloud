# Pixel Flap — Retro Arcade

A polished, retro arcade Flappy Bird-style browser game built with **HTML5 Canvas**, **CSS**, **vanilla JavaScript**, and **Firebase** (Anonymous Auth + Cloud Firestore), compatible with the free Firebase Spark plan.

## Features

- **Retro Arcade Visuals:** Pixel-styled UI, scrolling parallax clouds & city skyline, striped ground, animated pixel bird, and crash screen flash/shake.
- **Responsive Controls:** Keyboard (`Space`, `↑`, `W`), mouse click, and mobile touch support.
- **Increasing Difficulty:** Pipe speed gradually increases and pipe gaps narrow as your score climbs (`LVL 1`, `LVL 2`, ...).
- **Sound Effects & Mute Toggle:** Synthesized 8-bit Web Audio API sound effects (`flap`, `score`, `milestone`, `crash`, `click`) with a persistent mute toggle (`M` key or header button).
- **Nickname Entry & Personal Best:** Enter a 1–12 character callsign saved locally, with automatic `NEW!` personal best tracking.
- **Medals & Milestones:**
  - **Bronze:** 5+ points
  - **Silver:** 15+ points
  - **Gold:** 30+ points
  - **Platinum:** 50+ points
- **Real-Time Global Leaderboard:** Displays the top 10 players from Cloud Firestore in real time, with a live **`CLOUD`** / **`OFFLINE`** status badge and seamless local gameplay fallback if offline.

## Controls

| Input | Action |
| --- | --- |
| `Space` / `↑` / `W` | Flap / Start game / Restart after Game Over |
| Mouse Click / Touch | Flap / Start game |
| `M` | Toggle sound effects (mute/unmute) |

## Project Architecture

```text
firestore.rules     # Firestore security rules for the leaderboard collection
firebase.json       # Firebase Hosting (public/) + Firestore rules configuration
.firebaserc         # Firebase project alias (flappy-bird-4a2ef)
public/
├── index.html      # Arcade cabinet layout, HUD, overlays, and global leaderboard panel
├── style.css       # Retro pixel-arcade styling and responsive layout
└── game.js         # ES module: Firebase SDK integration, Canvas renderer, Web Audio SFX, game loop
```

### Cloud Architecture (Firebase Spark Plan)

- **Firebase Anonymous Authentication:** `signInAnonymously()` assigns each player a persistent `uid` without requiring a login form.
- **Cloud Firestore (`leaderboard` collection):**
  - Document ID: the authenticated player's `uid` (`leaderboard/{uid}`).
  - Document fields: `playerName` (1–12 char string), `bestScore` (integer), `updatedAt` (`serverTimestamp()`).
- **Transactional Personal Best Updates:** On Game Over, if the player beats their personal best (`score > 0`), `runTransaction()` checks the existing document and writes only if the new score is strictly higher—preventing accidental overwrites with a lower score.
- **Real-Time Updates:** A single `onSnapshot()` listener on `orderBy("bestScore", "desc"), limit(10)` updates the top 10 leaderboard automatically without polling.
- **Offline Fallback & Local Preferences:** `localStorage` (`flappy_local_nickname`, `flappy_local_best_score`, `flappy_local_muted`) preserves the player's callsign, mute state, and offline personal best so gameplay continues uninterrupted when `OFFLINE`.
- **Security Rules (`firestore.rules`):**
  - Authenticated users can read `leaderboard`.
  - Users can only `create` or `update` their own `leaderboard/{uid}` document.
  - Enforces exact field keys (`playerName`, `bestScore`, `updatedAt`), types, score bounds (`0`–`100000`), `updatedAt == request.time`, and strictly increasing `bestScore` on updates.
  - Denies all deletions and all other collections.

## Live Demo

Play online: **[https://flappy-bird-4a2ef.web.app](https://flappy-bird-4a2ef.web.app)**

## Running Locally

Serve the `public/` directory with any static HTTP server, for example:

```bash
python3 -m http.server 8091 --directory public
```

Then open `http://localhost:8091` in your browser.

## Deploying to Firebase (Spark Plan)

1. Sign in with Firebase CLI:
   ```bash
   firebase login
   ```
2. Deploy Firestore security rules:
   ```bash
   firebase deploy --only firestore:rules --project flappy-bird-4a2ef
   ```
3. Deploy the static site to Firebase Hosting:
   ```bash
   firebase deploy --only hosting --project flappy-bird-4a2ef
   ```
