# CivSau

**CivSau** is an open-source, Civilization VI–inspired 4X strategy game.
It runs in the browser and as an installable PWA (Android via TWA/Bubblewrap),
uses simple vector/emoji graphics, and is built with TypeScript + Vite + Canvas 2D.

- License: GPL-3.0-or-later
- Live: https://civsau.pages.dev

## Features

- Hex map (axial coords, pointy-top) with terrain, features, resources, rivers, fresh water
- Cities, population, housing, amenities, districts with adjacency bonuses
- Tech and civics trees with boosts/inspirations
- Governments and policy cards
- Religions and beliefs
- Great people, trade routes, diplomacy, city-states/envoys
- Barbarians, goody huts, natural wonders, eras/ages
- Unit promotions, all four victory types + score victory
- AI opponents and city-state AI
- Data-only balance mods in `mods/`, selectable per new game

## Civilizations

20 playable civilizations: Rome, Egypt, Greece, China, Japan, America, England,
France, Germany, Russia, India, Aztec, Mongolia, Brazil, Arabia, Norway, Scythia,
Babylon, Persia, Vietnam — each with a unique unit/building/district/improvement.

## Development

```bash
npm install
npm run dev        # Vite dev server
npm run build      # tsc --noEmit && vite build
npm test           # Vitest
npm run sim        # headless AI simulation
```

## Android (PWA / TWA)

The app is a PWA. To ship to Google Play, wrap it with Bubblewrap:

```bash
npm install -g @bubblewrap/cli
bubblewrap init --manifest https://civsau.pages.dev/manifest.webmanifest
bubblewrap build
```

No Android SDK/Java is required locally for the web build; Bubblewrap handles
the TWA packaging.

## Contributing

Pull requests welcome. Please keep `npm run build` and `npm test` green.
Game logic lives in `src/game/` (pure, deterministic, serializable);
rendering and UI live in `src/ui/`.

## Mods

Create a folder under `mods/` with a `mod.json` file to add a selectable,
data-only balance mod. See [mods/README.md](mods/README.md) and the example
mod for the format and its current limits. Mods are selected per new game and
their IDs are stored with the save.
