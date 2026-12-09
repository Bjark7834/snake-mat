# Snake-mat

A browser learning game: classic Snake, but the snake eats whole pineapples carrying numbers, and you have to eat the one that answers the sum at the top of the screen.

TypeScript + Vite, HTML5 Canvas 2D for the board, DOM/CSS for menus and HUD. No runtime dependencies, no external fonts, images or audio files — graphics are drawn on the canvas and all sound is generated with WebAudio.

## Run it

Requires Node 18+ (or Bun).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-checks and builds a static site into dist/
npm run preview    # serves the production build
```

With Bun instead of Node:

```bash
bun install
bun run dev
bun run build
```

The build in `dist/` is a plain static folder — it can be hosted anywhere. `file://` does not work because ES modules need a server.

## Hosting

The game is published on GitHub Pages: https://bjark7834.github.io/snake-mat/

`.github/workflows/deploy.yml` builds the site with Bun and deploys `dist/` on every push to `main`. It can also be started by hand from the Actions tab. `vite.config.ts` sets `base` to `/snake-mat/` for builds, because a project site is served from that path; the dev server keeps `/`.

To publish a new version, run `bun run release …`: the push to `main` deploys it. A deploy takes about a minute, and GitHub can take a few more minutes before the change is visible.

## Controls

- **Keyboard:** the arrow keys always steer; the four WASD keys can be rebound under Indstillinger → Styring (with a reset button). `Esc`/`Space` to pause, `Enter` to start or play again.
- **Touch:** swipe on the board (threshold 24 px), or use the on-screen direction pad (on by default on touch devices, switchable in settings).

## What is in the game

- Ten difficulty levels, grade 0–9, all answerable in your head (no writing, no calculator).
- 3 or 5 pineapples on the board, chosen before a round.
- Board size 11 × 11, 14 × 14 or 17 × 17.
- Speed Slow (5 moves/s), Medium (8), Fast (11), constant for the whole round.
- Every round starts with a short countdown ("Klar") before the snake moves, so you can see the board before it goes.
- **Hård tilstand** on the start screen: a wrong pineapple ends the round immediately instead of growing the snake.
- Correct answer: +1 point and one step on the streak bar. Every 5 correct answers the snake grows 1 segment, and only then does the bar reset — a wrong answer never empties it.
- Wrong pineapple: the snake grows 2 segments.
- Ginger shot: half speed for 6 s, shown as a bar in the HUD that empties, then a 10 s cooldown. Scissors: the snake loses 3 segments (never below 3) with a short cut animation: the lost segments fade out and the scissors snap shut on the line where they leave the rest of the snake.
- There is no goal: a round ends only when you crash, so you play until you die.
- Pineapples, ginger and scissors never spawn in the three cells straight ahead of the head, so nothing can be swallowed before you have time to react.
- Ginger eases you down to the slower pace and back up again instead of snapping between speeds.
- Settings: board size, speed and pineapple count apply from the next round; volume, reduced motion and larger text can be changed at any time, including from the pause menu.
- Tilpas opens before every round and shows the snake and the board as pictures, each stepped through with ‹ › arrows. Board themes no longer appear in Settings.
- Cosmetics (snake skins, board themes) unlock with total points and are saved in `localStorage`.

## Versions

The build version is shown in the header and lives in one place: `src/version.ts`, mirrored in `package.json`. Every release is saved as a git tag, so any earlier version can be restored later.

```bash
bun run release 0.2 "What changed"   # bump, build, commit and tag v0.2.0
git tag -l                          # list saved versions
git switch -c restore-0.1 v0.1.0    # work from an older version
git switch main                     # back to the newest code
```

`VERSIONS.md` keeps the human-readable history and the restore instructions.

History is backed up to a public remote, `origin` = https://github.com/Bjark7834/snake-mat, so versions survive losing this computer. `bun run release` pushes `main` and the new tag automatically; push by hand with `git push origin main --tags`.

On a new machine: `git clone https://github.com/Bjark7834/snake-mat.git && cd snake-mat && bun install`.

## Debug menu

Ships in the build. On the start screen, press the **"a" in "Snake" in the logo five times** (the counter resets after 3 seconds without presses). The **Indstillinger** button then turns into **Debug** and opens the debug menu. Leaving the menu turns the button back into Indstillinger, and five new presses are needed. It changes every gameplay value: board size, moves per second, pineapple count, answers per growth, segments per growth, start length, wrong-answer segments, ginger interval/duration/speed factor/cooldown, scissors interval and segments removed, the start delay, and level. **Nulstil** restores the defaults. Changes apply to the next round.
