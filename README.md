# Pixel Flap — Retro Arcade

A polished, retro arcade Flappy Bird-style browser game built with **HTML5 Canvas**, **CSS**, and **vanilla JavaScript** (no React, external game engines, or paid APIs).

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
- **Local Leaderboard:** Displays the top 10 local runs in the browser, clearly labeled as **LOCAL**.

## Controls

| Input | Action |
| --- | --- |
| `Space` / `↑` / `W` | Flap / Start game / Restart after Game Over |
| Mouse Click / Touch | Flap / Start game |
| `M` | Toggle sound effects (mute/unmute) |

## Project Architecture

```text
public/
├── index.html   # Arcade cabinet layout, HUD, overlays (Nickname, Start, Game Over), LOCAL leaderboard
├── style.css    # Retro pixel-arcade styling and responsive layout
└── game.js      # Modular game engine, Web Audio SFX, Canvas renderer, and StorageAdapter
```

### `StorageAdapter` & Local-Only Persistence

All persistence is currently isolated in `StorageAdapter` at the top of `public/game.js` using `localStorage` (no Firebase or cloud backend is connected yet):

- `flappy_local_nickname` — Saved player callsign
- `flappy_local_best_score` — Personal best score
- `flappy_local_leaderboard` — Top 10 local runs (`nickname`, `score`, `medal`, `timestamp`)
- `flappy_local_muted` — Audio mute preference

Because storage operations are encapsulated in `StorageAdapter`, cloud integration (e.g., Firebase Auth / Firestore) can be added later without rewriting the game loop or renderer.

## Running Locally

Serve the `public/` directory with any static HTTP server, for example:

```bash
python3 -m http.server 8090 --directory public
```

Then open `http://localhost:8090` in your browser.
