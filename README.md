# CcivSau

CcivSau is an independent, open-source turn-based 4X strategy game for the web. It is inspired by historical empire-building games and is implemented with TypeScript, Vite, and Canvas 2D.

See [PROJECT.md](PROJECT.md) for the project overview, architecture, contribution notes, and intellectual-property notices.

## Current features

- Hex maps with terrain, rivers, resources, natural wonders, exploration, and fog of war
- Cities, population, districts, adjacency, buildings, production queues, and tile purchases
- Technology and civics progression, governments, and policy cards
- Diplomacy, trade tables, trade routes, city-states, envoys, and alliances
- Religions, Great People, espionage, eras, disasters, and victory conditions
- 50 civilization identities with alternate leaders and unique gameplay content
- Local Hot Seat mode for up to four human players sharing one device
- Data-only balance mods in `mods/`

## Development

```bash
npm install
npm run dev
npm run build
npm run sim
```

Game rules and state are in `src/game/`. Canvas rendering and interface code are in `src/ui/`. The mod format and its current limits are described in [mods/README.md](mods/README.md).

## License

The project is licensed under [GNU GPL version 3 or later](LICENSE). Names and marks belonging to third parties are not covered by that license; see [PROJECT.md](PROJECT.md).

The web app is available at <https://civsau.pages.dev>.

Instructions for building the Android APK and Windows installer are in [BUILDING.md](BUILDING.md).
