# Rope Rush

A physics-driven 2D cave-tunnel grappling platformer with Fat Monkey mode, a 32-tier Smash Tower, 9 rotatable WebGL 3D voxel monuments with full-screen 3D exploration, Monkey Coins, Shop upgrades & skins, Speedrun Medals, Achievements, and an infinite streaming Endless Cave mode.

**Play live:** https://dan.bulo.us/rope-rush/

## Running Locally

No build step or dependencies required — serve the folder with any static HTTP server:

```bash
python3 -m http.server 8765
```

Then open http://localhost:8765/ in your browser.

## Project Structure

- `index.html` — Game canvas, minimal floating HUD, and menu overlays
- `style.css` — UI styling and responsive layouts
- `game.js` — Core 2D physics, grappling rope, 20 courses, Endless Cave streamer, Smash Tower, Shop, Achievements, and 3-slot Save System
- `voxels.js` — WebGL 3D voxel monument engine and 3D isometric exploration renderer
- `audio.js` — Procedural Web Audio sound effects
- `assets/` — Cleaned pixel-art sprites, skins, accessories, ores, UI panels, and monument references
- `thumbnail.jpg` — Game cover thumbnail
