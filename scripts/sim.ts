import { createGame } from '../src/game/state';
import { endTurn } from '../src/game/turn';
import { victoryProgress } from '../src/game/victory';
import { civDisplayName } from '../src/game/state';
import { VICTORY_TYPES, type GameSpeedId, type SelectableVictoryType } from '../src/game/types';
import { GAME_SPEEDS } from '../src/game/speed';
import { UNIT_BY_ID } from '../src/game/data/units';
import { bestAttackOption, canAttackCity } from '../src/game/combat';
import { hexDistance } from '../src/game/hex';
import { cityIsBesieged } from '../src/game/cities';
import { getTile, isImpassable, isTileInEnemyZoneOfControl, isWater, tileNeighbors } from '../src/game/map';

const victoryArg = process.argv[9];
const victoryTypes: SelectableVictoryType[] | undefined = victoryArg === undefined ? undefined
  : victoryArg === 'none' ? [] : victoryArg.split(',') as SelectableVictoryType[];
const turnLimit = process.argv[10] ? Number(process.argv[10]) : undefined;
const gameSpeed = process.argv[11] as GameSpeedId | undefined;
const aiCivs = process.argv[12]?.split(',').filter(Boolean);
const mapType = process.argv[13] as 'continents' | 'pangaea' | 'archipelago' | undefined;
if (victoryTypes?.some((type) => !VICTORY_TYPES.includes(type))) {
  throw new Error(`Unknown victory type: ${victoryArg}`);
}
if (turnLimit !== undefined && (!Number.isInteger(turnLimit) || turnLimit < 1)) {
  throw new Error(`Invalid turn limit: ${process.argv[10]}`);
}
if (gameSpeed && !Object.hasOwn(GAME_SPEEDS, gameSpeed)) {
  throw new Error(`Unknown game speed: ${gameSpeed}`);
}
if (mapType && !['continents', 'pangaea', 'archipelago'].includes(mapType)) {
  throw new Error(`Unknown map type: ${mapType}`);
}

const state = createGame({
  seed: Number(process.argv[2] ?? 12345),
  spectator: true,
  civCount: Number(process.argv[3] ?? 6),
  cityStateCount: Number(process.argv[5] ?? 6),
  width: process.argv[6] ? Number(process.argv[6]) : undefined,
  height: process.argv[7] ? Number(process.argv[7]) : undefined,
  difficulty: process.argv[8] ?? 'prince',
  ...(gameSpeed ? { gameSpeed } : {}),
  ...(aiCivs ? { aiCivs } : {}),
  ...(mapType ? { mapType } : {}),
  ...(victoryTypes?.includes('diplomatic') ? { ruleset: 'gatheringStorm' as const } : {}),
  ...(victoryTypes ? { victoryTypes } : {}),
  ...(turnLimit !== undefined ? { turnLimit } : {}),
});
// Autoplay every civilization.
for (const civ of state.civs) civ.isHuman = false;

const turns = Number(process.argv[4] ?? 100);
console.log(`Ruleset: ${state.ruleset}; speed: ${state.gameSpeed}; turn limit: ${state.turnLimit}; victory types: ${state.victoryTypes.length ? state.victoryTypes.join(', ') : 'none'}`);
const t0 = Date.now();
for (let i = 0; i < turns; i++) {
  if (state.winner) break;
  endTurn(state, undefined, undefined, (currentState, civ, observation) => {
    if (observation.decisionReason?.startsWith('gather-for-domination') ||
        observation.decisionReason === 'domination-siege-ring' ||
        observation.decisionReason === 'domination-capital-strike' ||
        observation.decisionReason === 'domination-capital-assault') {
      console.log(`  ai-action T${currentState.turn} ${civ.civ} ${observation.type} ${observation.decisionReason} at=${observation.q},${observation.r} target=${observation.decisionTarget?.q ?? '?'},${observation.decisionTarget?.r ?? '?'}`);
    }
  }, (_currentState, civ, peace) => {
    console.log(`  peace T${_currentState.turn} ${civ.civ} offerer=${_currentState.civs[peace.offererId]?.civ} recipient=${_currentState.civs[peace.recipientId]?.civ} outcome=${peace.outcome} terms=${JSON.stringify(peace.terms)}`);
  });
  if ((i + 1) % 10 === 0) {
    const alive = state.civs.filter((c) => !c.isCityState && c.alive);
    const wars = state.civs.flatMap((civ) => Object.entries(civ.diplomacy)
      .filter(([id, relation]) => Number(id) > civ.id && relation.war).map(([id, relation]) =>
        `${civ.civ}-${state.civs[Number(id)]?.civ ?? id}:${relation.warTurns ?? 0}`));
    const capitals = state.cities.filter((city) => city.originalCapital)
      .map((city) => `${state.civs[city.originalOwner]?.civ ?? city.originalOwner}>${state.civs[city.owner]?.civ ?? city.owner}`);
    const relations = alive.flatMap((civ) => alive.filter((other) => other.id !== civ.id && other.id > civ.id)
      .map((other) => {
        const relation = civ.diplomacy[other.id];
        const strength = (ownerId: number) => state.units.filter((unit) => unit.owner === ownerId)
          .reduce((sum, unit) => sum + Math.max(UNIT_BY_ID[unit.type]?.strength ?? 0,
            UNIT_BY_ID[unit.type]?.rangedStrength ?? 0, UNIT_BY_ID[unit.type]?.bombardStrength ?? 0), 0);
        return `${civ.civ}-${other.civ}:met=${!!relation?.met},friend=${!!relation?.friendship},att=${Math.round(relation?.attitude ?? 0)},force=${Math.round(strength(civ.id))}/${Math.round(strength(other.id))},rally=${civ.flags.aiWarRallyTargetCiv ?? 0}`;
      }));
    const front = alive.flatMap((civ) => {
      const enemyCapitals = state.cities.filter((city) => city.originalCapital && city.owner !== civ.id && civ.diplomacy[city.owner]?.war);
      return enemyCapitals.flatMap((city) => state.units.filter((unit) => unit.owner === civ.id &&
        hexDistance(unit.q, unit.r, city.q, city.r) <= 3).map((unit) => {
        const option = bestAttackOption(state, unit);
        const target = option?.target;
        return `${civ.civ}.${unit.type}@${unit.q},${unit.r}:hp${unit.hp}:mv${unit.moves}:att${unit.hasAttacked}:canCity${canAttackCity(state, unit, city)}:best=${target && 'pop' in target ? `city${target.id}` : target && 'moves' in target ? `unit${target.owner}/${target.type}` : 'none'}`;
      }));
    });
    const capitalRings = state.cities.filter((city) => city.originalCapital &&
      state.civs.some((civ) => civ.aiVictoryGoal === 'domination' && civ.diplomacy[city.owner]?.war))
      .map((city) => `${state.civs[city.owner]?.civ}@${city.q},${city.r}[${tileNeighbors(state, getTile(state, city.q, city.r)!).map((tile) => {
        const domain = isWater(tile) ? 'sea' : 'land';
        const occupants = state.units.filter((unit) => unit.q === tile.q && unit.r === tile.r)
          .map((unit) => `${state.civs[unit.owner]?.civ ?? unit.owner}:${unit.type}`).join('+') || '-';
        const blocked = isImpassable(tile) ? 'impassable' : `zoc:${isTileInEnemyZoneOfControl(state, city.owner, tile, domain) ? 'yes' : 'no'}`;
        return `${tile.q},${tile.r}/${domain}/${occupants}/${blocked}`;
      }).join(';')}]`);
    console.log(`turn ${state.turn}: cities=${state.cities.length} units=${state.units.length} civs=${alive.length} religions=${state.religions.length} wars=${wars.join(',') || 'none'} capitals=${capitals.join(',')} goals=${alive.map((c) => `${c.civ}:${c.aiVictoryGoal ?? '-'}`).join(',')} relations=${relations.join(';')} cityHp=${state.cities.filter((city) => city.originalCapital).map((city) => `${state.civs[city.owner]?.civ}@${city.q},${city.r}:${city.hp}/wall${city.wallHp}/sieged${cityIsBesieged(state, city)}`).join(',')} ring=${capitalRings.join(' ')} front=${front.slice(0, 18).join('|')}`);
  }
}
const elapsed = Date.now() - t0;
console.log(`\nSimulated ${state.turn - 1} turns in ${elapsed}ms (${(elapsed / Math.max(1, state.turn - 1)).toFixed(1)}ms/turn)`);
if (state.winner) console.log(`Winner: ${civDisplayName(state.civs[state.winner.civ])} (${state.winner.type})`);
for (const civ of state.civs) {
  if (civ.isCityState) continue;
  const p = victoryProgress(state, civ);
  const civCities = state.cities.filter((city) => city.owner === civ.id);
  const foreignCapitals = civCities.filter((city) => city.originalCapital && city.originalOwner !== civ.id).length;
  const capital = state.cities.find((city) => city.owner === civ.id && city.isCapital);
  const convertedForeignCities = civ.religion === null ? 0 : state.cities.filter((city) => city.owner !== civ.id && city.religion === civ.religion).length;
  const greatWorks = (state.greatWorks ?? []).filter((work) => work.ownerId === civ.id).length;
  const wars = Object.entries(civ.diplomacy).filter(([, relation]) => relation.war)
    .map(([id, relation]) => `${state.civs[Number(id)]?.civ ?? id}:${relation.warTurns ?? 0}`).join(',') || 'none';
  const relations = state.civs.filter((other) => !other.isCityState && other.id !== civ.id).map((other) => {
    const relation = civ.diplomacy[other.id];
    return `${other.civ}:met=${!!relation?.met},friend=${!!relation?.friendship},att=${Math.round(relation?.attitude ?? 0)}`;
  }).join(';') || 'none';
  const unitCounts = state.units.filter((unit) => unit.owner === civ.id).reduce<Record<string, number>>((counts, unit) => {
    counts[unit.type] = (counts[unit.type] ?? 0) + 1;
    return counts;
  }, {});
  const cityDetails = civCities.map((city) => `${city.name}@${city.q},${city.r}:hp${city.hp}:walls${city.wallHp}/${city.wallMaxHp ?? 0}:pop${city.pop}${city.originalCapital ? ':capital' : ''}`).join('|');
  const armyDetails = state.units.filter((unit) => unit.owner === civ.id && UNIT_BY_ID[unit.type]?.strength)
    .map((unit) => `${unit.type}@${unit.q},${unit.r}:hp${unit.hp}:mv${unit.moves}`).join('|');
  console.log(`${civDisplayName(civ).padEnd(10)} alive=${civ.alive} goal=${civ.aiVictoryGoal ?? 'unset'} capital=${capital ? `${capital.q},${capital.r}` : 'none'} cities=${civCities.length} cityDetails=${cityDetails} armyDetails=${armyDetails} capturedCapitals=${foreignCapitals} techs=${civ.techs.length} civics=${civ.civics.length} score=${p.score} gold=${Math.round(civ.gold)} faith=${Math.round(civ.faith)} dom=${p.domination}% sci=${p.science}% space=${JSON.stringify(civ.spaceship)} cul=${p.culture}% greatWorks=${greatWorks} rel=${p.religion}% convertedForeignCities=${convertedForeignCities} diploVP=${civ.diplomaticVictoryPoints} favor=${Math.round(civ.diplomaticFavor)} wars=${wars} relations=${relations} rally=${civ.flags.aiWarRallyTargetCiv ?? 0} units=${JSON.stringify(unitCounts)}`);
}
