import type { Card } from '../engine/cards';
import { secureRandomInt, shuffle } from '../engine/deck';
import { applyAction, legalActions, startHand } from '../engine/hand';
import type { HandSeat, HandState } from '../engine/types';
import { viewFor, type TableView } from '../engine/view';
import { combosOf, rangePercent, type HandClass } from './hands';
import { advise, preflopSpot, range, RFI, type PreflopSpot } from './preflop';
import { PREFLOP_ORDER } from './ranking';

export type DrillKind = 'unopened' | 'vs-open' | 'vs-3bet' | 'limped';

export interface Drill {
  view: TableView;
  spot: PreflopSpot;
  hole: Card[];
  kind: DrillKind;
}

const HERO = 'hero';
const BB = 10;

/** Pick a hand: half uniformly random, half near the edge of the chart where decisions are hard. */
function pickHand(spotFor: (h: HandClass) => { raise: Set<HandClass>; call: Set<HandClass> }): HandClass {
  if (secureRandomInt(2) === 0) {
    // Uniform over combos.
    let r = secureRandomInt(1326);
    for (const h of PREFLOP_ORDER) {
      const c = combosOf(h).length;
      if (r < c) return h;
      r -= c;
    }
  }
  const chart = spotFor('AA');
  const p = rangePercent(new Set([...chart.raise, ...chart.call]));
  const target = Math.min(0.98, Math.max(0.01, p + (secureRandomInt(2001) / 1000 - 1) * 0.12));
  let acc = 0;
  for (const h of PREFLOP_ORDER) {
    acc += combosOf(h).length / 1326;
    if (acc >= target) return h;
  }
  return '72o';
}

function pickFrom(set: Set<HandClass>): HandClass {
  const list = [...set];
  let r = secureRandomInt(list.reduce((a, h) => a + combosOf(h).length, 0));
  for (const h of list) {
    const c = combosOf(h).length;
    if (r < c) return h;
    r -= c;
  }
  return list[0];
}

/** RFI chart key for the seat you opened from. */
function openKey(spot: PreflopSpot, n: number, heroPos: number): string {
  if (n === 2) return 'hu';
  if (spot.heroPos === 'SB') return 'sb';
  const behind = n - 1 - heroPos;
  return behind >= 7 ? 'b7' : `b${Math.max(2, behind)}`;
}

/** Build a 100-big-blind preflop situation by actually playing the actions before you. */
export function makeDrill(n: number, kinds: DrillKind[] = ['unopened', 'unopened', 'vs-open', 'vs-open', 'vs-3bet', 'limped']): Drill {
  for (let attempt = 0; attempt < 200; attempt++) {
    const kind = kinds[secureRandomInt(kinds.length)];
    const heroIdx = secureRandomInt(n);
    const seats: HandSeat[] = Array.from({ length: n }, (_, i) => ({ id: i === heroIdx ? HERO : `v${i}`, name: i === heroIdx ? 'You' : `P${i}`, seat: i, stack: 100 * BB }));
    const button = secureRandomInt(n);
    // Deal: hero gets placeholder cards now; we swap in the chosen hand afterwards.
    let s: HandState = startHand({ smallBlind: BB / 2, bigBlind: BB, ante: 0 }, seats, button);
    const bbIdx = n === 2 ? (button + 1) % 2 : (button + 2) % n;
    const order = Array.from({ length: n }, (_, k) => (bbIdx + 1 + k) % n);
    const heroPos = order.indexOf(heroIdx);
    const before = order.slice(0, heroPos);
    const after = order.slice(heroPos + 1);

    if (kind === 'unopened' && heroIdx === bbIdx) continue;
    if ((kind === 'vs-open' || kind === 'limped') && before.length === 0 && heroIdx !== bbIdx) continue;
    if (kind === 'vs-3bet' && (after.length === 0 || heroIdx === bbIdx)) continue;

    const act = (type: 'fold' | 'call' | 'raise', to?: number) => {
      const la = legalActions(s)!;
      if (type === 'fold' && !la.canFold) s = applyAction(s, { type: 'check' });
      else s = applyAction(s, type === 'raise' ? { type: la.raiseKind, to: to! } : { type });
    };
    const heroTurn = () => s.toAct !== null && s.players[s.toAct].id === HERO;

    if (kind === 'unopened') {
      while (!heroTurn()) act('fold');
    } else if (kind === 'vs-open') {
      const candidates = heroIdx === bbIdx ? order.slice(0, -1) : before;
      const opener = candidates[secureRandomInt(candidates.length)];
      const size = [25, 25, 30, 30, 35][secureRandomInt(5)];
      while (!heroTurn()) {
        const i = s.toAct!;
        if (i === opener) act('raise', size);
        else if (s.currentBet > BB && secureRandomInt(6) === 0 && s.players[i].id !== HERO) act('call');
        else act('fold');
      }
    } else if (kind === 'limped') {
      const limpers = new Set(shuffle(heroIdx === bbIdx ? order.slice(0, -1) : before).slice(0, 1 + secureRandomInt(2)));
      while (!heroTurn()) act(limpers.has(s.toAct!) ? 'call' : 'fold');
    } else {
      while (!heroTurn()) act('fold');
      act('raise', 25);
      const threeBettor = after[secureRandomInt(after.length)];
      while (!heroTurn()) act(s.toAct === threeBettor ? 'raise' : 'fold', 80 + 10 * secureRandomInt(3));
    }

    const view0 = viewFor(s, HERO);
    const spot = preflopSpot(view0, HERO);
    // After you opened, your hand must be one you would actually open.
    const h = kind === 'vs-3bet' ? pickFrom(range(RFI[openKey(spot, n, heroPos)])) : pickHand((cls) => advise(spot, cls).chart);
    // Choose a combo of that class that isn't already in someone else's hand.
    const taken = new Set(s.players.filter((p) => p.id !== HERO).flatMap((p) => p.hole));
    const options = combosOf(h).filter(([a, b]) => !taken.has(a) && !taken.has(b));
    if (!options.length) continue;
    const hole = options[secureRandomInt(options.length)];
    s.players[heroIdx].hole = hole.slice();
    return { view: viewFor(s, HERO), spot, hole: hole.slice(), kind };
  }
  throw new Error('Could not build a drill');
}

export const DRILL_HERO = HERO;
