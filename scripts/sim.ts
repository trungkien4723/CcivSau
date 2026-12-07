import { createGame } from '../src/game/state';
import { endTurn } from '../src/game/turn';
import { victoryProgress } from '../src/game/victory';
import { civDisplayName } from '../src/game/state';

const state = createGame({
  seed: Number(process.argv[2] ?? 12345),
  civCount: Number(process.argv[3] ?? 6),
  cityStateCount: Number(process.argv[5] ?? 6),
  width: process.argv[6] ? Number(process.argv[6]) : undefined,
  height: process.argv[7] ? Number(process.argv[7]) : undefined,
  difficulty: process.argv[8] ?? 'prince',
});
// Autoplay every civilization.
for (const civ of state.civs) civ.isHuman = false;

const turns = Number(process.argv[4] ?? 100);
const t0 = Date.now();
for (let i = 0; i < turns; i++) {
  if (state.winner) break;
  endTurn(state);
  if ((i + 1) % 10 === 0) {
    const alive = state.civs.filter((c) => !c.isCityState && c.alive);
    console.log(`turn ${state.turn}: cities=${state.cities.length} units=${state.units.length} civs=${alive.length} religions=${state.religions.length}`);
  }
}
const elapsed = Date.now() - t0;
console.log(`\nSimulated ${state.turn - 1} turns in ${elapsed}ms (${(elapsed / Math.max(1, state.turn - 1)).toFixed(1)}ms/turn)`);
if (state.winner) console.log(`Winner: ${civDisplayName(state.civs[state.winner.civ])} (${state.winner.type})`);
for (const civ of state.civs) {
  if (civ.isCityState) continue;
  const p = victoryProgress(state, civ);
  console.log(`${civDisplayName(civ).padEnd(10)} alive=${civ.alive} cities=${state.cities.filter((c) => c.owner === civ.id).length} techs=${civ.techs.length} civics=${civ.civics.length} score=${p.score} gold=${Math.round(civ.gold)} faith=${Math.round(civ.faith)} dom=${p.domination}% sci=${p.science}% cul=${p.culture}% rel=${p.religion}%`);
}
