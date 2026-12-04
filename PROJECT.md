# CcivSau Project

CcivSau is an independent, open-source turn-based 4X strategy game about exploring a hex world, founding cities, developing an empire, and interacting with rival powers. The browser version uses TypeScript, Vite, HTML, CSS, and Canvas 2D.

## Project principles

- Implement game simulation and rules in the project's own TypeScript code.
- Keep presentation assets self-created or separately licensed.
- Keep user-authored balance mods in `mods/`, separate from the game engine.
- Make the source and the rights granted to contributors clear to people who copy or modify the project.

## Gameplay scope

CcivSau contains 50 civilization identities and alternate leaders, each with unique gameplay content. It supports single-player games and local Hot Seat games for up to four players on one device. The simulation includes city development, production, research, civics, governments, policy cards, combat, diplomacy, trade, city-states, religion, Great People, espionage, natural wonders, and several victory paths. Civilization data is organized under `src/game/data/` and the turn simulation is maintained in `src/game/`.

The interface renders a procedural hex map with Canvas 2D. The game also supports data-only balance mods; see [mods/README.md](mods/README.md) for the current format and limitations.

## Independent project and trademarks

CcivSau is an independent strategy project. It is not affiliated with, endorsed by, or sponsored by Take-Two Interactive, 2K, or Firaxis Games. “Sid Meier’s Civilization,” “Civilization,” and “CIV” are trademarks of Take-Two Interactive Software, Inc. They are referenced only to identify the gameplay inspiration and comparison point. This project does not include the Civilization VI game, its executable, source code, official maps, soundtrack, or official artwork.

Historical names and game-rule references do not transfer ownership of any third-party trademark or other intellectual property to CcivSau. The codebase provides an independent implementation; trademark and other third-party rights remain with their respective owners.

## License and forks

The original CcivSau source code, project documentation, and project-created interface assets are licensed under the [GNU General Public License, version 3 or any later version](LICENSE) (GPL-3.0-or-later). Third-party names, marks, libraries, and separately licensed materials are not relicensed by this notice; each remains subject to its own rights and license.

Anyone may copy, modify, and fork the GPL-covered project. If a person distributes a copy or a modified version of GPL-covered work, they must comply with the GPL terms, including preserving required notices, providing the applicable license, and making the corresponding source available under the GPL. A distributor must mark modified versions appropriately and may not impose additional restrictions that remove the freedoms granted by the GPL. The GPL does not require a fork's author to send changes upstream.

## Legal information

This notice describes the project's intended scope; it is not a legal opinion or a guarantee that every use is lawful in every jurisdiction. Copyright and trademark rules differ by country. The project aims to avoid distributing Civilization VI software and expressive assets, while implementing its own code and graphics.

References:

- [Take-Two Terms of Service](https://www.take2games.com/legal/en-US/)
- [U.S. Copyright Office: Games](https://www.copyright.gov/register/tx-games.html)
- [GNU GPL version 3](https://www.gnu.org/licenses/gpl-3.0.html)

## Contributing

Contributions should be original or accompanied by a license that permits their inclusion and distribution under the project's terms. Do not submit Civilization VI assets, extracted game files, copied source code, or material for which you lack redistribution rights. Keep relevant attribution and license notices with any third-party work.
