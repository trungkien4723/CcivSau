# Civilization and leader roster audit

Civilization identities and their unique content remain available in every ruleset and content-pack selection. This is a deliberate project rule: selecting Base Game, Rise & Fall, Gathering Storm, or an optional DLC pack must not remove a civilization.

## Base Game roster

All 18 civilizations from the standard launch roster are selectable in CcivSau with Base Game rules and DLC packs disabled: America, Arabia, Brazil, China, Egypt, England, France, Germany, Greece, India, Japan, Kongo, Norway, Rome, Russia, Scythia, Spain, and Sumeria. Greece counts once because this check covers civilizations. Aztec is also selectable and covered by the same match-creation tests. It became free to all Civilization VI owners after the pre-order exclusivity period. [Publisher announcement](https://store.steampowered.com/news/posts/?appids=289070&enddate=1487713302)

## Full project roster

The match-creation regression test starts a Base Game with all optional packs disabled once per civilization. Each of the 50 entries must become the human civilization and receive a starting Settler.

The Gathering Storm roster contains 50 civilizations. The project exposes all 50 identities, with none filtered by ruleset or content-pack selection. This is identity coverage only: 15 profiles still have unique effects marked pending; other leader effects, unique units/infrastructure, agendas, start biases, and detailed rules parity remain incomplete. See the main audit ledger for each mechanic’s status.

| Civilization | Current project state |
|---|---|
| America | Entry exists; trait parity remains under audit |
| Arabia | Entry exists; trait parity remains under audit |
| Australia | John Curtin entry selectable. Coastal Housing, Digger and Outback Station (placement, Guilds unlock, yields, Housing, adjacency), Pasture Culture Bomb (only captures tiles outside the owner’s current borders within three tiles of the source city; National Parks, City Centers, districts, and Wonders are protected), the 10-turn +100% Production response to war declarations, and Charming/Breathtaking adjacency yields for eligible districts are implemented. Citadel’s liberation bonus triggers after the post-capture city-panel action returns an eligible city to its living original major owner. Razing, City-State liberation and liberation diplomacy remain incomplete. |
| Aztec | Entry exists; trait parity remains under audit |
| Babylon | Entry exists; trait parity remains under audit |
| Brazil | Entry exists; trait parity remains under audit |
| Byzantium | Unique gameplay pending; civilization identity remains selectable |
| Canada | Wilfrid Laurier entry selectable. Four Faces of Peace blocks Surprise Wars by or against Canada and wars declared by Canada against City-States; Last Best West enables Tundra Farms, discounted cold-tile purchases and doubled strategic extraction on Tundra/Snow; Ice Hockey Rink and Mountie rules are represented. Emergency/Scored Competition Favor bonuses and exact start-bias weights remain incomplete. |
| Cree | Nîhithaw grants Trade Route capacity and a Trader with Pottery; Poundmaker’s route Food/Gold and Alliance visibility, Okihtcitaw (Scout replacement with a free Promotion), and Mekewap placement/yields are implemented. Cree has no start bias. Agenda and exact runtime/ruleset parity remain unverified. |
| China | Entry exists; trait parity remains under audit |
| Egypt | Entry exists; trait parity remains under audit |
| England | Entry exists; trait parity remains under audit |
| Ethiopia | Unique gameplay pending; civilization identity remains selectable |
| France | Grand Tour, Catherine de Medici’s visibility/+1 Spy capacity/free Spy at Castles, Agent rank/free Spy promotion, Garde Impériale and Château have core paths. Corrected the panel description to one free Spy plus capacity (not two Spy units). Château now counts adjacent World Wonder tiles only (Natural Wonders do not count, per the adjacency data); agenda AI, alternate leaders including Magnificences Catherine and exact edge cases remain under audit. |
| Gaul | Unique gameplay pending; civilization identity remains selectable |
| Georgia | Tamar’s Faith-on-kill and qualifying double Envoys, Strength in Unity’s defensive-building Production / Golden-Heroic dedication score, Khevsur and Tsikhe have core runtime paths. Tsikhe’s +200 wall HP is represented separately from its +3 wall tier. Agenda behavior, free-promotion UX, exact game-speed/ruleset parity and edge cases remain under audit. |
| Germany | Entry exists; trait parity remains under audit |
| Gran Colombia | Simón Bolívar entry selectable. Ejército Patriota movement/promotion effects, Hacienda placement/yields/Housing/adjacency, Llanero Cavalry replacement/adjacency Combat Strength and ruleset-specific Horse requirement are implemented. Comandante Generals are granted on era transitions and provide +5 Combat Strength within 2 tiles; Urdaneta restores nearby units’ Movement/attacks; Santander grants a random Civic in Base or a Governor Title in R&F/GS; Páez permanently grants +4 Combat Strength to all friendly Cavalry-class units within 2 tiles; Mariño permanently grants +4 to friendly Melee and Anti-Cavalry units within 2 tiles; MacGregor grants a promotion to a military land unit within 2 tiles and 50% of its Gold purchase cost; Piar gives +7 Strength to a friendly land military unit on his tile; Nariño adds one Trade Route capacity and creates a Trader in the nearest friendly city; Montilla permanently gives friendly military units within 2 tiles +4 Combat Strength against city/district defenses; Ribas removes 30 HP from hostile military units within 2 tiles; any of the ten implemented retirement effects fully heals nearby Llaneros. Sucre currently selects the highest Combat Strength military unit that passes build and local spawn checks, grants one free promotion, and exempts it from strategic upkeep in Gathering Storm; ranking and resource requirements remain unverified; Ribas target scope still needs reference-runtime verification; MacGregor’s Gold-cost basis and rounding, and Piar’s targeting rule, need runtime verification. |
| Greece | Pericles and Hoplite remain selectable. Hoplite now has 28 Strength, 65 base Production and +10 Strength beside another friendly Hoplite; exact ownership scope of the adjacency predicate still needs reference-game confirmation. The false Odeon building was removed. Acropolis replaces Theater Square, costs 27 base Production, unlocks at Drama and Poetry, requires a Hill adjacent to the City Center, grants 1 Envoy on completion, and has its +1-per-district/+1 additional City Center Culture adjacency. Gorgo’s alternate leader and trait remain absent. |
| Hungary | Entry exists; trait parity remains under audit |
| Inca | Pachacuti entry and unique content exist; Mountain work/yields, Terrace Farms, Qhapaq Ñan and Warak’aq are represented; ability edge cases remain under audit |
| India | Gandhi’s Satyagraha and Dharma/Follower-belief paths are represented but still need full interaction review. Varu is now Classical Heavy Cavalry at 40 Strength, 2 Movement, 3 Sight, 120 Production, 3 Gold upkeep in Base/Rise & Fall and 2 in Gathering Storm, and upgrades to Cuirassier. Its adjacent-enemy −5 Strength aura stacks in Base/Rise & Fall and is non-stacking in Gathering Storm. Stepwell now grants its Holy Site/Farm adjacency yields before progression, then separate per-Stepwell Faith at Feudalism and Food at Professional Sports; Sanitation adds Housing. Drought immunity is not yet modeled. Other India trait and unique-content parity remains under audit. |
| Indonesia | Unique gameplay pending; civilization identity remains selectable |
| Japan | Entry exists; trait parity remains under audit |
| Khmer | Unique gameplay pending; civilization identity remains selectable |
| Kongo | Mvemba a Nzinga selectable; Nkisi yields, Palace slots, Mbanza and Ngao Mbeba core rules partly implemented; belief spread/edge cases remain |
| Korea | Seondeok entry, Three Kingdoms mine/farm yields, Hwarang governor bonuses, Seowon district placement/yields/adjacency, Divine Spark and Astronomy interactions, and Hwacha base stats are represented; all three attack eligibility paths share the Hwacha move-then-attack restriction; profile-specific Governor availability remains under audit |
| Macedon | Alexander’s Hellenistic Fusion grants one Eureka per captured Campus/Encampment and one Inspiration per Holy Site/Theater Square. To the World’s End removes War Weariness and heals all military units after capturing a Wonder city. Hypaspist replaces Swordsman; Hetairoi replaces Horseman; Basilikoi Paides replaces Barracks and adds unit Science. Macedon remains available in every pack selection. Free-promotion UI, AI agenda and exact runtime parity remain unverified. |
| Mali | Unique gameplay pending; civilization identity remains selectable |
| Mapuche | Unique gameplay pending; civilization identity remains selectable |
| Maya | Unique gameplay pending; civilization identity remains selectable |
| Mongolia | Entry exists; trait parity remains under audit |
| Māori | Unique gameplay pending; civilization identity remains selectable |
| Netherlands | Unique gameplay pending; civilization identity remains selectable |
| Nubia | Amanitore’s Ta-Seti gives +50% Production toward land Ranged units, +50% Combat Experience to those units, +1 Production to Mines over Strategic resources and +2 Gold to Mines over Bonus/Luxury resources. Kandake of Meroë gives +20% District Production, doubled to +40% in a city with a Nubian Pyramid adjacent to its City Center. Pítati Archer replaces Archer (17 Melee, 30 Ranged, 3 Movement, 70 Production); Nubian Pyramid unlocks at Masonry, gives +2 Food/+2 Faith, +1 Food adjacent to City Center and the corresponding yield adjacent to Campus/Commercial Hub/Harbor/Holy Site/Industrial Zone/Theater Square. City Planner agenda identity and a Desert start preference are recorded; agenda behavior, exact start-bias weighting and runtime edge cases remain under audit. |
| Norway | Entry exists; trait parity remains under audit |
| Ottomans | Unique gameplay pending; civilization identity remains selectable |
| Persia | Entry exists; trait parity remains under audit |
| Phoenicia | Unique gameplay pending; civilization identity remains selectable |
| Poland | Jadwiga selectable; Golden Liberty, Lithuanian Union, Sukiennice and Winged Hussar implemented. Jadwiga’s Holy Sites receive +1 Faith per adjacent District instead of the standard +0.5. Hussar retreats when it deals more damage than it receives; if no legal retreat tile exists, the defender takes damage calculated with +10 Hussar Combat Strength. This numeric behavior is based on community combat observations and still needs reference-runtime validation. |
| Portugal | Unique gameplay pending; civilization identity remains selectable |
| Rome | Entry exists; trait parity remains under audit |
| Russia | Entry exists; trait parity remains under audit |
| Scotland | Unique gameplay pending; civilization identity remains selectable |
| Scythia | Entry exists; trait parity remains under audit |
| Spain | Philip II entry exists; Treasure Fleet, El Escorial, Conquistador, Mission, overseas-settlement, Trade Route, formation, and Mission Loyalty/yield rules are partly implemented; exact parity remains under audit |
| Sumeria | Gilgamesh entry, Epic Quest rewards, half-cost levies, War-Cart and Ziggurat behavior partly implemented; Adventures with Enkidu and exact roster parity remain under audit |
| Sweden | Unique gameplay pending; civilization identity remains selectable |
| Vietnam | Entry exists; trait parity remains under audit |
| Zulu | Shaka is now selectable with Ikanda and Impi data. Ikanda replaces Encampment, adds +1 Housing/+1 Great General point, grants its buildings +2 Gold/+1 Science, allows direct Corps/Army training at the matching Shaka Civic without a Military Academy, and grants +25% Production toward those formations. Impi replaces Pikeman (45 Strength, 2 Movement, 125 Production, 1 Gold maintenance), earns 25% more combat XP and doubles its flanking bonus. Shaka formations get +5 Combat Strength, unlock at Mercenaries/Nationalism, and city captures upgrade the capturing unit to its strongest unlocked formation. Garrison Loyalty +3/+5 is applied in Loyalty rulesets. The Zulu has no start bias (the project’s invented Grassland/Plains bias was removed). AI formation/capture strategy and Base Game behavior for its Loyalty-only trait remain under audit. |

## Required follow-up

- Complete and verify gameplay for all 50 identities without gating civilization identity/content on expansions or optional DLC.
- Complete Korea’s remaining Seowon/Hwacha edge cases, then compare each civilization and leader trait separately against Gathering Storm rules. Finish Gran Colombia Sucre targeting/resource edges, name-selection, MacGregor purchase-cost rounding, Piar target validation, and Ribas target scope.
- Model every unique unit, district, building, improvement, replacement, unlock and start bias; do not treat a description string as an implemented ability.
- Add alternate leaders as distinct selectable leader profiles while preserving their shared civilization identity and unique content.
- Verify that every civilization remains selectable and encounterable in Base, Rise & Fall, Gathering Storm and every optional-pack combination.

## Evidence

- [Civilopedia: civilization and leader traits are separate and include unique units/infrastructure](https://www.civilopedia.net/en-US/gathering-storm/civilizations/civilizations_intro/)
- [Civilization VI Support: Leader Pass roster and alternate leaders](https://support.civilization.com/hc/en-us/articles/37658016431891-Civilization-VI-Leader-Pass)
- [Gathering Storm roster summary: 50 civilizations](https://civilization.fandom.com/wiki/Civilizations_%28Civ6%29)
