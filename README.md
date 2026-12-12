# White Elephant

Run an in-person white elephant (Yankee swap, Dirty Santa) from one phone or laptop. The app tracks who
holds what, steal counts, frozen gifts, whose turn it is and who is up mid-chain. It enforces your house
rules, makes every mis-tap harmless with unlimited undo, and ends with a recap you can paste into the
group chat.

Everything runs in the browser. There is no account, no server and no network request: the game is
saved in this browser's `localStorage` after every move, so a reload (or a dead battery) picks up
exactly where you left off.

The full product and engineering contract is in [SPEC.md](./SPEC.md).

## Run it

Requires Node 20.19+ or 22.12+ (Vite 8).

```sh
npm install
npm run dev        # http://localhost:5173
```

Production build and a local preview of it:

```sh
npm run build      # typecheck (tsc -b) + vite build into dist/
npm run preview    # http://localhost:4173
```

The production build is an installable, offline-capable PWA: open it once while online, and it keeps
working with the network off (Add to Home Screen on a phone, or Install in a desktop browser). When a
new version is deployed, the app shows "A new version is ready · Reload" instead of swapping code in
the middle of a game.

## Test and check

```sh
npm test           # Vitest (engine, store, components, the full app flow)
npm run typecheck  # tsc -b
npm run lint       # oxlint
npm run test:watch
```

- Engine tests (`src/engine/__tests__`) run in Node and include a 200-game seeded fuzz test that checks
  the invariants after every event.
- Component and app tests run in jsdom. `src/app/__tests__/app.test.tsx` plays a whole game through the
  real UI: setup, opens and steals with a freeze, the final swap, and the recap.

## Testing on a phone over your LAN

`npm run dev -- --host` (or `npm run preview -- --host`) serves the app on your network, for example at
`http://192.168.1.20:5173`. The game itself works there, but browsers only enable some features in a
**secure context**, which means `https://` or `http://localhost`:

- **Wake Lock** (keeps the screen on during the party): off over plain LAN `http`.
- **Clipboard** ("Copy summary" on the recap): may fail over plain LAN `http`; the app says so.
- **Share** (the share sheet on the recap): hidden over plain LAN `http`.
- **Install / offline** (the service worker): needs a secure context too.

For the real party, use a secure origin: run on the device itself at `localhost`, deploy `dist/` to any
static https host, or put the dev server behind an https tunnel.

## The TV window

Press **T**, or open **Settings → Open TV window**, to open a read-only TV view (`#/tv`) in a second
window. Drag it to the TV or projector and press **F** for fullscreen (**G** switches between the
player and gift boards).

- **The TV window works on the same computer only.** It syncs with the host window through
  `BroadcastChannel` and `localStorage`, which never leave the browser. There is no cross-device sync.
- Only one window controls the game at a time. A second host window shows "Open in another tab ·
  Take over".
- **Using a phone?** Mirror the phone's screen to the TV (AirPlay or Chromecast) and turn on
  **Presenter mode** (Settings, or **P** on the board): the TV layout, with your controls.
- For a washed-out projector, choose **Settings → TV screen → Light (projector)**.

## Keyboard shortcuts

| Key | Action |
|---|---|
| O | Open a gift |
| S | Steal (or swap, in the final round) |
| N | Name the newest gift |
| H | History |
| P | Presenter mode |
| T | Open the TV window |
| Cmd/Ctrl + Z | Undo |
| Shift + Cmd/Ctrl + Z, Ctrl + Y | Redo |
| ? | Keyboard shortcuts |
| Esc | Close the open sheet |

## Backups

Settings → **Download backup (JSON)** saves the whole game, and **Import backup** restores one. Finished
games are kept under **Past games** on the start screen (the last 5). If a save can't be read, the app
keeps a copy of it and starts fresh instead of losing it.

## Project layout

```
src/
  engine/      pure TypeScript game engine: events in, state out (no React, no DOM)
  store/       game store, persistence, prefs, cross-window sync and the control lock
  hooks/ lib/  routing, hotkeys, wake lock, sharing, sound, ids
  styles/      design tokens and global CSS
  components/  common (design system), landing, setup, reveal, play, game, tv, recap
  app/         App shell: hash router, header, settings, global toasts and live region
```
