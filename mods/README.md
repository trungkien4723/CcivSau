# CcivSau mods

Mods live outside `src/` so their data stays separate from the game engine. The
first supported format is **data-only balance mods**: JSON can add numeric
modifiers to every civilization or to selected civilization IDs. A mod never
runs JavaScript, so installing a data mod cannot execute code in the browser.

## Add a mod

1. Create `mods/<your-mod-id>/mod.json`.
2. Copy `example-balance/mod.json` and change its `id`, `name`, description,
   and modifier values.
3. Run `npm run build`; the new mod appears in New Game → Mods.
4. Enable it before starting a game. The chosen mod IDs are saved in the game.

Use unique lowercase IDs containing only letters, numbers, and hyphens. The
`modifiers` object applies to every civilization. `civilizations` can
override/add modifiers for individual internal civilization IDs. Supported modifier
names and their current effects are documented in `src/game/types.ts` under
`Mods`; unsupported keys or non-numeric values are ignored.

Example:

```json
{
  "id": "my-mod",
  "name": "My Balance Mod",
  "version": "1.0.0",
  "description": "A small production rebalance.",
  "modifiers": { "productionPct": 10 },
  "civilizations": { "rome": { "combat": 2 } }
}
```

This initial API is deliberately limited to numeric balance changes. New
civilizations, units, buildings, map-generation rules, and scripted mechanics
need dedicated data/API support; arbitrary code mods are not loaded.

## Distribution

Mods placed here are included when building or self-hosting CcivSau. A static
Cloudflare deployment cannot discover files added to a player's computer; a
future in-game import/share flow can build on this format.
