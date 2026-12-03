import type { Civ, GameState, Tile, Unit } from './types';
import { GREAT_PERSON_CLASSES } from './types';
import { UNIT_BY_ID } from './data/units';
import { DISTRICT_BY_ID } from './data/districts';
import { cityBuildings, cityStats, civYields } from './yields';
import { getSuzerain } from './mods';
import { getTile, tileNeighbors } from './map';
import { hexDistance } from './hex';
import { RESOURCE_BY_ID } from './data/terrain';
import { BELIEF_BY_ID } from './data/religions';
import { tileAppeal } from './appeal';
import { diplomaticVisibilityLevel } from './diplomacy';
import { resourceShortagePenalty } from './resources';
import { greatPersonCost, greatPersonRestriction, nextGreatPerson } from './greatPeople';

function ownedCities(state: GameState, civ: Civ) {
  return state.cities.filter((city) => city.owner === civ.id);
}

function ownedTiles(state: GameState, civ: Civ): Tile[] {
  return state.tiles.filter((tile) => tile.owner === civ.id);
}

function militaryUnits(state: GameState, civ: Civ): Unit[] {
  return state.units.filter((unit) => {
    if (unit.owner !== civ.id) return false;
    const def = UNIT_BY_ID[unit.type];
    return !!def && !['settler', 'builder', 'trader', 'missionary', 'naturalist', 'archaeologist', 'greatPerson', 'support'].includes(def.class) &&
      !!(def.strength || def.rangedStrength || def.bombardStrength);
  });
}

function cityMajorityReligion(state: GameState, civ: Civ): number | null {
  const cities = ownedCities(state, civ);
  const counts = new Map<number, number>();
  for (const city of cities) if (city.religion !== null) counts.set(city.religion, (counts.get(city.religion) ?? 0) + 1);
  for (const [religion, count] of counts) if (count > cities.length / 2) return religion;
  return null;
}

function suzerainCount(state: GameState, civ: Civ): number {
  return state.civs.filter((other) => other.isCityState && getSuzerain(state, other.id) === civ.id).length;
}

function unitCount(state: GameState, civ: Civ, predicate: (unit: Unit) => boolean): number {
  return state.units.filter((unit) => unit.owner === civ.id && predicate(unit)).length;
}

function districtProfile(state: GameState, civ: Civ): { count: number; kinds: Set<string>; average: number } {
  const districts = state.tiles.filter((tile) => tile.owner === civ.id && tile.district?.complete && tile.district.type !== 'cityCenter');
  const cities = ownedCities(state, civ);
  const perCity = cities.map((city) => districts.filter((tile) => tile.cityId === city.id).length);
  // Unique district replacements still represent their standard district
  // type for agenda variety (for example, a Royal Navy Dockyard is a Harbor).
  const kinds = new Set(districts.map((tile) => {
    const type = tile.district!.type;
    return DISTRICT_BY_ID[type]?.replaces ?? type;
  }));
  return { count: districts.length, kinds, average: perCity.length ? perCity.reduce((a, b) => a + b, 0) / perCity.length : 0 };
}

const landmassSizeCache = new WeakMap<GameState, { tiles: Tile[]; sizes: Map<number, number> }>();

function landmassSizes(state: GameState): Map<number, number> {
  const cached = landmassSizeCache.get(state);
  if (cached?.tiles === state.tiles) return cached.sizes;
  const sizes = new Map<number, number>();
  for (const tile of state.tiles) {
    if (['coast', 'lake', 'ocean'].includes(tile.terrain)) continue;
    sizes.set(tile.continent, (sizes.get(tile.continent) ?? 0) + 1);
  }
  landmassSizeCache.set(state, { tiles: state.tiles, sizes });
  return sizes;
}

function exploration(state: GameState, civ: Civ): number {
  return Object.keys(civ.explored).length / Math.max(1, state.tiles.length);
}

/**
 * Signed target-specific opinion from the acting AI's historic agenda.
 * Zero means the represented agenda has no current reason to react. This is
 * deliberately a small modifier to the existing relationship score, not a
 * replacement for grievances, promises, wars, or direct diplomatic actions.
 */
export function agendaOpinion(state: GameState, actor: Civ, target: Civ, yieldCache = new Map<number, ReturnType<typeof civYields>>()): number {
  if (actor.isCityState || target.isCityState || actor.id === target.id) return 0;
  const ours = ownedCities(state, actor);
  const theirs = ownedCities(state, target);
  const ourArmy = militaryUnits(state, actor);
  const theirArmy = militaryUnits(state, target);
  const getYield = (civ: Civ) => {
    let yields = yieldCache.get(civ.id);
    if (!yields) {
      yields = civYields(state, civ);
      yieldCache.set(civ.id, yields);
    }
    return yields;
  };
  const ourYield = () => getYield(actor);
  const theirYield = () => getYield(target);
  const ourDistricts = districtProfile(state, actor);
  const theirDistricts = districtProfile(state, target);
  const cityStateCompetition = state.civs.some((cityState) => cityState.isCityState && cityState.alive &&
    (actor.envoysSent[cityState.id] ?? 0) > 0 && (target.envoysSent[cityState.id] ?? 0) > 0);
  const sameReligion = cityMajorityReligion(state, actor) !== null && cityMajorityReligion(state, actor) === cityMajorityReligion(state, target);
  const armyRatio = theirArmy.length / Math.max(1, ourArmy.length);
  const ourCoasts = ours.filter((city) => {
    const tile = getTile(state, city.q, city.r);
    return !!tile && tileNeighbors(state, tile).some((neighbor) => ['coast', 'lake'].includes(neighbor.terrain));
  }).length;
  const theirCoasts = theirs.filter((city) => {
    const tile = getTile(state, city.q, city.r);
    return !!tile && tileNeighbors(state, tile).some((neighbor) => ['coast', 'lake'].includes(neighbor.terrain));
  }).length;
  const result = (likes: boolean, dislikes: boolean): number => likes === dislikes ? 0 : likes ? 14 : -14;

  if (actor.leaderVariantId === 'eleanorAquitaine') {
    const nearbyCities = (cities: typeof state.cities, rivals: typeof state.cities) => cities.filter((city) =>
      rivals.some((rival) => hexDistance(city.q, city.r, rival.q, rival.r) <= 9));
    const targetNearby = nearbyCities(theirs, ours);
    const ownNearby = nearbyCities(ours, theirs);
    const averagePopulation = (cities: typeof state.cities) => cities.length
      ? cities.reduce((sum, city) => sum + city.pop, 0) / cities.length
      : 0;
    return result(targetNearby.length > 0 && averagePopulation(targetNearby) > averagePopulation(ownNearby),
      targetNearby.length > 0 && averagePopulation(targetNearby) < averagePopulation(ownNearby));
  }

  if (actor.leaderVariantId === 'kublaiKhan') {
    const militaryPower = (civ: Civ, army: Unit[]) => army.reduce((sum, unit) => {
      const def = UNIT_BY_ID[unit.type];
      if (!def) return sum;
      const basePower = Math.max(def.strength ?? 0, def.rangedStrength ?? 0, def.bombardStrength ?? 0);
      // The February 2021 Kublai agenda fix explicitly made military power
      // account for negative modifiers. Strategic-resource shortages apply
      // such a penalty to eligible units, so compare their reduced strength.
      return sum + Math.max(1, basePower - resourceShortagePenalty(civ, def)) * unit.hp / 100;
    }, 0);
    const powerGap = militaryPower(target, theirArmy) - militaryPower(actor, ourArmy);
    return result(powerGap > 0 && theirYield().goldIncome > ourYield().goldIncome,
      powerGap < 0 || theirYield().goldIncome < ourYield().goldIncome);
  }

  switch (actor.civ) {
    case 'rome': {
      if (actor.leaderVariantId === 'juliusCaesar') {
        const clearsOutposts = (target.flags['clearedBarbCamp'] ?? 0) > 0;
        return result(clearsOutposts, !clearsOutposts);
      }
      return result(ownedTiles(state, target).length > ownedTiles(state, actor).length,
        ownedTiles(state, target).length < ownedTiles(state, actor).length);
    }
    case 'egypt': {
      if (actor.leaderVariantId === 'ramsesII') {
        const improvedShare = (civ: Civ) => {
          const tiles = ownedTiles(state, civ).filter((tile) => !tile.cityId || tile.q !== state.cities.find((city) => city.id === tile.cityId)?.q || tile.r !== state.cities.find((city) => city.id === tile.cityId)?.r);
          return tiles.length ? tiles.filter((tile) => !!tile.improvement && !tile.improvementPillaged).length / tiles.length : 0;
        };
        const nationalParks = (civ: Civ) => ownedTiles(state, civ).filter((tile) => tile.nationalParkId !== undefined).length;
        return result(improvedShare(target) > improvedShare(actor) && nationalParks(target) === 0,
          improvedShare(target) < improvedShare(actor) || nationalParks(target) > 0);
      }
      if (actor.leaderVariantId === 'cleopatraPtolemaic') {
        return result(theirYield().yields.food > ourYield().yields.food,
          theirYield().yields.food < ourYield().yields.food);
      }
      return result(armyRatio >= 0.9, armyRatio < 0.65);
    }
    case 'greece': {
      // Gorgo's agenda reacts to items surrendered in peace negotiations.
      // This project has no peace concessions yet, but can still recognize
      // civilizations that have participated in at least one war.
      if (actor.leaderVariantId === 'gorgo') {
        const foughtWar = !!target.flags['warsParticipated'] || Object.values(target.diplomacy).some((entry) => entry.war);
        const capitulated = (target.flags['peaceConcessionsGiven'] ?? 0) > 0;
        return result(foughtWar && !capitulated, !foughtWar || capitulated);
      }
      return result(!cityStateCompetition, cityStateCompetition);
    }
    case 'china': {
      if (actor.leaderVariantId === 'yongle') {
        return result(theirYield().goldIncome > 0, theirYield().goldIncome < 0);
      }
      if (actor.leaderVariantId === 'wuZetian') {
        const nearbyCity = theirs.some((city) => ours.some((own) => hexDistance(city.q, city.r, own.q, own.r) <= 6));
        return result(armyRatio < 0.9 && !nearbyCity, armyRatio > 1.2 || nearbyCity);
      }
      if (actor.leaderVariantId === 'qinUnifier') {
        const destroyedBarbarianCamp = (target.flags['clearedBarbCamp'] ?? 0) > 0;
        return result(!destroyedBarbarianCamp, destroyedBarbarianCamp);
      }
      const plannedWonders = (civ: Civ) => new Set(state.cities
        .filter((city) => city.owner === civ.id)
        .flatMap((city) => [...city.production, ...(city.productionBank ?? [])])
        .filter((order) => order.kind === 'wonder')
        .map((order) => order.id));
      const ourPlans = plannedWonders(actor);
      const theirPlans = plannedWonders(target);
      const directCompetition = [...ourPlans].some((wonderId) => theirPlans.has(wonderId));
      const lostWonderToTarget = (actor.flags[`qinWonderLostTo:${target.id}`] ?? 0) > 0;
      return result(!directCompetition && !lostWonderToTarget, directCompetition || lostWonderToTarget);
    }
    case 'japan': {
      if (actor.leaderVariantId === 'tokugawa') {
        const conqueredOriginalCapital = (target.flags['conqueredOriginalCapital'] ?? 0) > 0;
        return result(!conqueredOriginalCapital, conqueredOriginalCapital);
      }
      const strong = theirArmy.length >= ourArmy.length;
      const balanced = theirYield().faithIncome + theirYield().culture >= (ourYield().faithIncome + ourYield().culture) * 0.75;
      return result(strong && balanced, strong && !balanced);
    }
    case 'america': {
      if (actor.leaderVariantId === 'abrahamLincoln') {
        return result(actor.government === target.government, actor.government !== target.government);
      }
      if (actor.leaderVariantId === 'teddyBullMoose') {
        const avgAppeal = (civ: Civ) => {
          const tiles = ownedTiles(state, civ);
          return tiles.length ? tiles.reduce((sum, tile) => sum + tileAppeal(state, tile), 0) / tiles.length : 0;
        };
        return result(avgAppeal(target) > avgAppeal(actor), avgAppeal(target) < avgAppeal(actor));
      }
      const capital = ours.find((city) => city.isCapital);
      const homeContinent = capital ? getTile(state, capital.q, capital.r)?.continent : undefined;
      const hasHomeCity = homeContinent !== undefined && theirs.some((city) => getTile(state, city.q, city.r)?.continent === homeContinent);
      const declaredBadWarInHistory = (target.flags['bigStickDeclaredWarAgainstCityState'] ?? 0) > 0 ||
        (homeContinent !== undefined && (target.flags[`bigStickDeclaredWarOnContinent:${homeContinent}`] ?? 0) > 0);
      const currentlyAtBadWar = state.civs.some((other) => {
        if (other.id === target.id) return false;
        if (other.isCityState && target.diplomacy[other.id]?.warDeclaredBy === target.id) return true;
        const otherCapital = state.cities.find((city) => city.owner === other.id && city.isCapital);
        const sameContinent = homeContinent !== undefined && !!otherCapital &&
          getTile(state, otherCapital.q, otherCapital.r)?.continent === homeContinent;
        return sameContinent && target.diplomacy[other.id]?.warDeclaredBy === target.id;
      });
      const startedBadWar = declaredBadWarInHistory || currentlyAtBadWar;
      return result(hasHomeCity && !startedBadWar, startedBadWar);
    }
    case 'england': {
      if (actor.leaderVariantId === 'victoriaAgeOfSteam') {
        return result(theirYield().yields.production > ourYield().yields.production,
          theirYield().yields.production < ourYield().yields.production);
      }
      if (actor.leaderVariantId === 'elizabethI') {
        const sendsRoutesToElizabeth = target.tradeRoutes.some((route) => {
          const destination = state.cities.find((city) => city.id === route.toCity);
          return !!destination && destination.owner === actor.id;
        });
        return result(sendsRoutesToElizabeth, !sendsRoutesToElizabeth);
      }
      const settlesOutsideOurContinents = theirs.some((city) => {
      const tile = getTile(state, city.q, city.r);
      return !!tile && ours.length > 0 && ours.every((own) => getTile(state, own.q, own.r)?.continent !== tile.continent);
      });
      const sharesOurContinent = theirs.some((city) => {
        const tile = getTile(state, city.q, city.r);
        return !!tile && ours.some((own) => getTile(state, own.q, own.r)?.continent === tile.continent);
      });
      return result(sharesOurContinent && !settlesOutsideOurContinents, settlesOutsideOurContinents);
    }
    case 'france': {
      if (actor.leaderVariantId === 'catherineMagnificence') {
        const tradesLuxuryToFrance = (state.luxuryResourceDeals ?? []).some((deal) =>
          deal.sellerId === target.id && deal.buyerId === actor.id && deal.turnsRemaining > 0);
        return result(tradesLuxuryToFrance, !tradesLuxuryToFrance);
      }
      const espionageScore = (civ: Civ) => {
        const knownMajors = state.civs.filter((other) => other.alive && !other.isCityState && other.id !== civ.id &&
          civ.diplomacy[other.id]?.met);
        const visibility = knownMajors.reduce((sum, other) => sum + diplomaticVisibilityLevel(state, civ, other.id), 0);
        return (civ.spies?.length ?? 0) + visibility;
      };
      return result(espionageScore(target) > espionageScore(actor), espionageScore(target) < espionageScore(actor));
    }
    case 'germany': {
      if (actor.leaderVariantId === 'ludwigII') {
        return result(theirDistricts.average < ourDistricts.average, theirDistricts.average > ourDistricts.average);
      }
      const associatedWithCityStates = Object.entries(target.envoysSent).some(([cityStateId, count]) =>
        count > 0 && state.civs.some((cityState) => cityState.id === Number(cityStateId) && cityState.isCityState && cityState.alive));
      const isSuzerain = suzerainCount(state, target) > 0;
      const conqueredCityState = (target.flags['cityStatesConquered'] ?? 0) > 0;
      return result(!associatedWithCityStates && !isSuzerain && !conqueredCityState,
        isSuzerain || conqueredCityState);
    }
    case 'hungary': {
      const levied = (civ: Civ) => unitCount(state, civ, (unit) => unit.leviedFrom !== undefined);
      return result(levied(target) > 0, levied(target) === 0 && levied(actor) > 0);
    }
    case 'russia': {
      const ahead = target.techs.length > actor.techs.length && target.civics.length > actor.civics.length;
      const behind = target.techs.length < actor.techs.length && target.civics.length < actor.civics.length;
      return result(ahead, behind);
    }
    case 'india': {
      if (actor.leaderVariantId === 'chandragupta') {
        const neighboring = ours.some((city) => theirs.some((other) =>
          hexDistance(city.q, city.r, other.q, other.r) <= 10));
        return result(!neighboring, neighboring);
      }
      return result(!Object.values(target.diplomacy).some((d) => d.war), Object.values(target.diplomacy).filter((d) => d.war).length >= 2);
    }
    case 'aztec': {
      const luxuries = (civ: Civ) => new Set(ownedTiles(state, civ)
        .filter((tile) => RESOURCE_BY_ID[tile.resource ?? '']?.kind === 'luxury')
        .map((tile) => tile.resource!));
      const ourLuxuries = luxuries(actor);
      const targetLuxuries = luxuries(target);
      const sharesLuxury = [...targetLuxuries].some((resource) => ourLuxuries.has(resource));
      const hasLuxuryWeLack = [...targetLuxuries].some((resource) => !ourLuxuries.has(resource));
      return result(sharesLuxury, hasLuxuryWeLack);
    }
    case 'mongolia': {
      const cavalryCount = (civ: Civ) => unitCount(state, civ, (unit) => {
        const def = UNIT_BY_ID[unit.type];
        return def?.class === 'cavalry' || def?.cavalryRole === 'ranged';
      });
      return result(cavalryCount(target) <= cavalryCount(actor), cavalryCount(target) > cavalryCount(actor));
    }
    case 'brazil': {
      // Patron of the Arts likes civilizations that compete less for Great
      // People. Compare total progress normalized to each live class offer's
      // current cost, rather than counting class-by-class leads. The game does
      // not expose the agenda's exact internal weighting, so this remains a
      // transparent competition-intensity heuristic.
      let targetCompetition = 0;
      let actorCompetition = 0;
      for (const cls of GREAT_PERSON_CLASSES) {
        const actorOffer = nextGreatPerson(state, actor, cls);
        const targetOffer = nextGreatPerson(state, target, cls);
        if (!actorOffer || !targetOffer || actorOffer.id !== targetOffer.id ||
            greatPersonRestriction(actor, actorOffer) || greatPersonRestriction(target, targetOffer)) continue;
        const cost = greatPersonCost(state, actor, actorOffer);
        if (cost <= 0) continue;
        targetCompetition += Math.max(0, target.greatPeoplePoints[cls] ?? 0) / cost;
        actorCompetition += Math.max(0, actor.greatPeoplePoints[cls] ?? 0) / cost;
      }
      return result(targetCompetition < actorCompetition, targetCompetition > actorCompetition);
    }
    case 'arabia': {
      if (actor.leaderVariantId === 'saladinSultan') {
        const foundedReligion = state.religions.find((religion) => religion.founder === target.id);
        const broughtReligion = !!foundedReligion && ours.some((city) => city.religion === foundedReligion.id);
        return result(!!foundedReligion && !broughtReligion, broughtReligion);
      }
      const religion = state.religions.find((entry) => entry.id === actor.religion);
      const worshipBuilding = religion?.beliefs.map((beliefId) => BELIEF_BY_ID[beliefId])
        .find((belief) => belief?.kind === 'worship')?.worshipBuilding;
      const hasOurWorshipBuilding = !!worshipBuilding && theirs.some((city) =>
        cityBuildings(state, city).includes(worshipBuilding));
      const attacksOurFollowers = actor.religion !== null && state.civs.some((followerCiv) => followerCiv.id !== target.id &&
        state.cities.some((city) => city.owner === followerCiv.id && city.religion === actor.religion) &&
        !!target.diplomacy[followerCiv.id]?.war);
      const targetReligion = cityMajorityReligion(state, target);
      const followsOurReligion = actor.religion !== null && targetReligion === actor.religion;
      const followsDifferentReligion = actor.religion !== null && targetReligion !== null && targetReligion !== actor.religion;
      return result(hasOurWorshipBuilding || followsOurReligion, followsDifferentReligion || attacksOurFollowers);
    }
    case 'norway': {
      if (actor.leaderVariantId === 'haraldVarangian') {
        return result((target.flags['protectorateWarsDeclared'] ?? 0) > 0,
          (target.flags['cityStatesAttacked'] ?? 0) > 0);
      }
      const oursNaval = unitCount(state, actor, (u) => UNIT_BY_ID[u.type]?.domain === 'sea');
      const theirsNaval = unitCount(state, target, (u) => UNIT_BY_ID[u.type]?.domain === 'sea');
      return result(theirsNaval >= oursNaval, theirsNaval < oursNaval * 0.6);
    }
    case 'babylon': return result(theirDistricts.kinds.size >= ourDistricts.kinds.size, theirDistricts.kinds.size < Math.max(2, ourDistricts.kinds.size - 1));
    case 'spain': return result(sameReligion, cityMajorityReligion(state, target) !== null && !sameReligion);
    case 'sumeria': {
      // Ally of Enkidu's source triggers on the subject declaring friendship
      // with Gilgamesh and on the subject denouncing one of Gilgamesh's friends.
      const declaredFriend = !!target.diplomacy[actor.id]?.friendship;
      const denouncedOurFriend = Object.entries(actor.diplomacy).some(([friendId, relation]) =>
        Number(friendId) !== target.id && relation.friendship &&
        !!target.diplomacy[Number(friendId)]?.denounced);
      const friendshipKey = `allyOfEnkiduFriendTurn:${actor.id}`;
      const denouncementKey = `allyOfEnkiduDenouncedFriendTurn:${actor.id}`;
      let friendshipTurn = target.flags[friendshipKey];
      if (declaredFriend && friendshipTurn === undefined) {
        friendshipTurn = state.turn;
        target.flags[friendshipKey] = friendshipTurn;
      }
      // The denouncement trigger persists after the public denunciation timer
      // ends. Older saves have no event stamp, so seed the initial value from
      // a still-active relation when first evaluated.
      let denouncementTurn = target.flags[denouncementKey];
      if (denouncementTurn === undefined && denouncedOurFriend) {
        denouncementTurn = state.turn;
        target.flags[denouncementKey] = denouncementTurn;
      }
      const friendshipOpinion = friendshipTurn === undefined ? 0 : Math.max(0,
        12 - Math.floor(Math.max(0, state.turn - friendshipTurn) / 10));
      const denouncementOpinion = denouncementTurn === undefined ? 0 : Math.min(0,
        -12 + Math.floor(Math.max(0, state.turn - denouncementTurn) / 10));
      return friendshipOpinion + denouncementOpinion;
    }
    case 'scythia': {
      const friendship = !!target.diplomacy[actor.id]?.friendship;
      const friendshipKey = `backstabAverseFriendTurn:${actor.id}`;
      const surpriseWarKey = `backstabAverseSurpriseWarTurn:${actor.id}`;
      let friendshipTurn = target.flags[friendshipKey];
      if (friendship && friendshipTurn === undefined) {
        friendshipTurn = state.turn;
        target.flags[friendshipKey] = friendshipTurn;
      }
      const recordedSurpriseWars = target.flags[`surpriseWarAgainstFriend:${actor.id}`] ?? 0;
      let surpriseWarTurn = target.flags[surpriseWarKey];
      if (surpriseWarTurn === undefined && recordedSurpriseWars > 0) {
        surpriseWarTurn = state.turn;
        target.flags[surpriseWarKey] = surpriseWarTurn;
      }
      // Extracted Base arguments: friendship starts at +1 and increases by
      // +1 every 10 turns up to +12; Surprise War starts at -10 and recovers
      // by 1 every 10 turns. Native renewal/stacking behavior remains open.
      const friendshipOpinion = friendshipTurn === undefined ? 0 : Math.min(12,
        1 + Math.floor(Math.max(0, state.turn - friendshipTurn) / 10));
      const surpriseWarOpinion = surpriseWarTurn === undefined ? 0 : Math.min(0,
        -10 + Math.floor(Math.max(0, state.turn - surpriseWarTurn) / 10));
      return friendshipOpinion + surpriseWarOpinion;
    }
    case 'persia': {
      if (actor.leaderVariantId === 'naderShah') {
        const landArmySize = (civ: Civ) => militaryUnits(state, civ)
          .filter((unit) => UNIT_BY_ID[unit.type]?.domain === 'land').length;
        const ourLandUnits = landArmySize(actor);
        const theirLandUnits = landArmySize(target);
        return result(theirLandUnits > 0 && theirLandUnits >= ourLandUnits,
          ourLandUnits > 0 && theirLandUnits < ourLandUnits * 0.6);
      }
      const surpriseDeclarations = target.flags['surpriseWarDeclarations'] ?? 0;
      if (surpriseDeclarations <= 0) return -6; // NeverSurpriseWarPenalty.
      // Civ VI's Opportunist effect data specifies +15 recent bonus, degrading
      // every 3 turns, plus +1 per Surprise War. Apply the interval as a linear
      // one-point decay; native relationship-score rounding remains unverified.
      const lastSurpriseWarTurn = target.flags['surpriseWarLastTurn'];
      const turnsSinceSurpriseWar = typeof lastSurpriseWarTurn === 'number'
        ? Math.max(0, state.turn - lastSurpriseWarTurn)
        : Number.POSITIVE_INFINITY;
      const recentBonus = Number.isFinite(turnsSinceSurpriseWar)
        ? Math.max(0, 15 - Math.floor(turnsSinceSurpriseWar / 3))
        : 0;
      return surpriseDeclarations + recentBonus;
    }
    case 'kongo': {
      if (actor.leaderVariantId === 'nzingaMbande') {
        const ourContinents = new Set(ours.flatMap((city) => {
          const tile = getTile(state, city.q, city.r);
          return tile ? [tile.continent] : [];
        }));
        const capital = ours.find((city) => city.isCapital);
        const homeContinent = capital ? getTile(state, capital.q, capital.r)?.continent : undefined;
        const targetContinents = theirs.flatMap((city) => {
          const tile = getTile(state, city.q, city.r);
          return tile ? [tile.continent] : [];
        });
        return result(targetContinents.some((continent) => !ourContinents.has(continent)),
          homeContinent !== undefined && targetContinents.includes(homeContinent));
      }
      return result(target.religion !== null && ours.some((city) => city.religion === target.religion),
        target.religion !== null && !ours.some((city) => city.religion === target.religion));
    }
    case 'vietnam': {
      const relation = target.diplomacy[actor.id];
      // `warDeclaredBy` also identifies the aggressor for defensive-alliance
      // entrants; only declareWar writes the permanent agenda history.
      const hasDeclaredAgainstVietnam = (actor.flags[`vietnamAgendaDeclaredBy:${target.id}`] ?? 0) > 0 ||
        (!!relation?.war && relation.warDeclaredBy === target.id && relation.warStartedWithAlliance !== undefined);
      if (!hasDeclaredAgainstVietnam) return 14;
      // Civilopedia specifies a worsening opinion each turn of war and that
      // the grudge never decays, but does not publish its numeric rate. Use a
      // one-point-per-turn project heuristic while retaining the full history.
      const warTurns = actor.flags[`vietnamAgendaWarTurns:${target.id}`] ?? 0;
      return -14 - warTurns;
    }
    case 'inca': {
      const mountainCities = (cities: typeof ours) => cities.filter((city) => {
        const tile = getTile(state, city.q, city.r);
        return !!tile && (tile.terrain === 'mountain' || tileNeighbors(state, tile).some((neighbor) => neighbor.terrain === 'mountain'));
      }).length;
      const theirHillCities = mountainCities(theirs);
      // Sapa Inca wants to be the only leader settling near Mountains.
      return result(theirs.length > 0 && theirHillCities === 0, theirHillCities > 0);
    }
    case 'korea': return actor.leaderVariantId === 'sejong'
      ? result(theirYield().science < ourYield().science && theirYield().culture < ourYield().culture,
        theirYield().science > ourYield().science && theirYield().culture > ourYield().culture)
      : result(theirYield().science >= ourYield().science, theirYield().science < ourYield().science * 0.7);
    case 'zulu': {
      // Horn, Chest, Loins concerns land Corps and Armies specifically;
      // naval Fleets/Armadas must not count toward Shaka's comparison.
      const landFormations = (army: Unit[]) => army.filter((unit) =>
        UNIT_BY_ID[unit.type]?.domain === 'land' && (unit.formationSize ?? 1) > 1).length;
      const ourLandFormations = landFormations(ourArmy);
      const theirLandFormations = landFormations(theirArmy);
      // The source says Shaka likes civilizations that form many Corps and
      // Armies and dislikes those with few, but publishes no numeric threshold.
      // Compare the two counts as a first-pass relative heuristic.
      return result(theirLandFormations > 0 && theirLandFormations >= ourLandFormations,
        theirLandFormations < ourLandFormations);
    }
    case 'poland': return result(theirYield().faithIncome >= ourYield().faithIncome, theirYield().faithIncome < ourYield().faithIncome * 0.6);
    case 'cree': {
      const count = (civ: Civ) => Object.values(civ.diplomacy).filter((d) =>
        Object.values(d.alliances ?? {}).some((alliance) => alliance.turns > 0)).length;
      return result(count(target) >= count(actor), count(target) < count(actor));
    }
    case 'netherlands': {
      const routes = state.civs.flatMap((civ) => civ.tradeRoutes);
      return result(routes.some((route) => route.owner === target.id &&
      (state.cities.find((city) => city.id === route.fromCity)?.owner === actor.id || state.cities.find((city) => city.id === route.toCity)?.owner === actor.id)),
      state.turn > 30 && !routes.some((route) => route.owner === target.id &&
        (state.cities.find((city) => city.id === route.fromCity)?.owner === actor.id || state.cities.find((city) => city.id === route.toCity)?.owner === actor.id)));
    }
    case 'georgia': {
      const avgWalls = (cities: typeof ours) => cities.length ? cities.reduce((sum, city) => sum + city.walls, 0) / cities.length : 0;
      return result(avgWalls(theirs) >= avgWalls(ours), avgWalls(theirs) < avgWalls(ours));
    }
    case 'mapuche': {
      const loyalty = (cities: typeof ours) => cities.length ? cities.reduce((sum, city) => sum + (city.loyalty ?? 100), 0) / cities.length : 100;
      return result(loyalty(theirs) >= 80, loyalty(theirs) < 55);
    }
    case 'macedon': {
      const fightsOtherMajor = state.civs.some((other) => !other.isCityState && other.id !== actor.id && other.id !== target.id &&
        other.alive && !!target.diplomacy[other.id]?.war);
      return result(fightsOtherMajor, !fightsOtherMajor);
    }
    case 'nubia': return result(theirDistricts.average >= ourDistricts.average, theirDistricts.average < ourDistricts.average * 0.6);
    case 'khmer': return result(theirDistricts.kinds.has('holySite') && theirs.reduce((s, c) => s + c.pop, 0) / Math.max(1, theirs.length) >= 5,
      !theirDistricts.kinds.has('holySite') || theirs.reduce((s, c) => s + c.pop, 0) / Math.max(1, theirs.length) < 3);
    case 'indonesia': {
      const sizes = landmassSizes(state);
      const citiesOnSmallLandmasses = theirs.filter((city) => {
        const tile = getTile(state, city.q, city.r);
        return !!tile && (sizes.get(tile.continent) ?? Number.POSITIVE_INFINITY) <= 5;
      }).length;
      return result(citiesOnSmallLandmasses === 0, citiesOnSmallLandmasses >= 2);
    }
    case 'maori': {
      const natural = (civ: Civ) => ownedTiles(state, civ).filter((tile) => !!tile.feature || !!tile.naturalWonder).length;
      return result(natural(target) >= natural(actor), natural(target) < natural(actor) * 0.7);
    }
    case 'mali': return actor.leaderVariantId === 'sundiataKeita'
      ? result(theirYield().tourism < ourYield().tourism, theirYield().tourism > ourYield().tourism)
      : result(theirYield().goldIncome >= ourYield().goldIncome, theirYield().goldIncome < ourYield().goldIncome * 0.65);
    case 'sweden': return result(target.greatWorks < actor.greatWorks, target.greatWorks > actor.greatWorks);
    case 'ottomans': {
      if (actor.leaderVariantId === 'suleimanMagnificent') {
        return result(target.age === 'golden', target.age === 'dark');
      }
      const avgLoyalty = theirs.length ? theirs.reduce((sum, city) => sum + (city.loyalty ?? 100), 0) / theirs.length : 100;
      const averageAmenitySurplus = (cities: typeof ours) => cities.length
        ? cities.reduce((sum, city) => {
          const stats = cityStats(state, city);
          return sum + stats.amenities - stats.amenitiesNeeded;
        }, 0) / cities.length
        : 0;
      const capturedCities = (civ: Civ) => ownedCities(state, civ)
        .filter((city) => city.originalOwner !== civ.id).length;
      const targetCapturedCities = capturedCities(target);
      const actorCapturedCities = capturedCities(actor);
      return result(avgLoyalty >= 80 && averageAmenitySurplus(theirs) >= 0 &&
        targetCapturedCities >= actorCapturedCities,
      avgLoyalty < 55 || averageAmenitySurplus(theirs) < -1 ||
        actorCapturedCities > 0 && targetCapturedCities < actorCapturedCities * 0.6);
    }
    case 'phoenicia': return result(
      theirs.length > 0 && theirCoasts < theirs.length * 0.4,
      theirs.length > 0 && theirCoasts >= theirs.length * 0.8,
    );
    case 'portugal': return result(exploration(state, target) >= exploration(state, actor), exploration(state, target) < exploration(state, actor) * 0.6);
    case 'scotland': {
      const targetsNeighbors = state.civs.some((other) => {
        if (other.id === target.id || other.id === actor.id || other.isCityState || !other.alive) return false;
        const otherCapital = state.cities.find((city) => city.owner === other.id && city.isCapital);
        const targetCapital = theirs.find((city) => city.isCapital);
        const distance = otherCapital && targetCapital ? hexDistance(otherCapital.q, otherCapital.r, targetCapital.q, targetCapital.r) : Infinity;
        return distance <= 10 && target.diplomacy[other.id]?.war;
      });
      return result(!targetsNeighbors, targetsNeighbors);
    }
    case 'ethiopia': {
      // Ethiopian Highlands reacts to where civilizations settle, so cities
      // captured from another founder must not count as that civilization's
      // hill settlements.
      const hillCities = (owner: Civ, cities: typeof ours) => cities.filter((city) => {
        if (city.originalOwner !== owner.id) return false;
        const tile = getTile(state, city.q, city.r);
        return !!tile && (tile.hills || tileNeighbors(state, tile).some((neighbor) => neighbor.hills));
      }).length;
      return result(hillCities(target, theirs) <= hillCities(actor, ours), hillCities(target, theirs) > hillCities(actor, ours));
    }
    case 'maya': {
      const capital = ours.find((city) => city.isCapital);
      if (!capital) return 0;
      const foundedTargetCities = theirs.filter((city) => city.originalOwner === target.id);
      if (!foundedTargetCities.length) return 0;
      const averageCapitalDistance = foundedTargetCities.reduce((sum, city) =>
        sum + hexDistance(capital.q, capital.r, city.q, city.r), 0) / foundedTargetCities.length;
      // A rival settlement beside any current Mayan city is encroachment even
      // when it is far from Lady Six Sky's capital; a captured city does not
      // count as a settlement founded by that rival.
      const encroachesOnMaya = foundedTargetCities.some((targetCity) => ours.some((mayanCity) =>
        hexDistance(targetCity.q, targetCity.r, mayanCity.q, mayanCity.r) < 5));
      return result(!encroachesOnMaya && averageCapitalDistance >= 8,
        encroachesOnMaya || averageCapitalDistance < 5);
    }
    case 'granColombia': {
      const promoted = (units: Unit[]) => units.filter((unit) => unit.promotions.length > 0).length / Math.max(1, units.length);
      return result(promoted(theirArmy) >= promoted(ourArmy), promoted(theirArmy) < promoted(ourArmy) * 0.6);
    }
    case 'byzantium': return actor.leaderVariantId === 'theodora'
      ? result(theirYield().culture > ourYield().culture, theirYield().culture < ourYield().culture * 0.7)
      : result(sameReligion, cityMajorityReligion(state, target) !== null && !sameReligion);
    case 'gaul': return result(theirArmy.length >= ourArmy.length, theirArmy.length < ourArmy.length * 0.65);
    case 'australia': {
      const hasLiberatedCity = (target.flags['citiesLiberatedCount'] ?? 0) > 0;
      const occupiesEnemyCityAtWar = theirs.some((city) => {
        const capturedFrom = city.lastCapturedFromOwner ?? city.occupiedBy;
        return capturedFrom !== undefined && capturedFrom !== target.id && !!target.diplomacy[capturedFrom]?.war;
      });
      return result(hasLiberatedCity, occupiesEnemyCityAtWar);
    }
    case 'canada': {
      // Use recorded approval for an active modeled Scored Competition as a
      // participation signal; Emergency behavior remains outside this model.
      const competition = state.activeNobelCompetition;
      if (!competition) return 0;
      const targetParticipates = competition.participants?.includes(target.id) ?? (competition.scores[target.id] ?? 0) > 0;
      return result(targetParticipates, !targetParticipates);
    }
    default: return 0;
  }
}
