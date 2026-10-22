import type { Card } from './cards';
import { shuffledDeck, type RandomInt, secureRandomInt } from './deck';
import { evaluate, describeHand, type HandValue } from './evaluator';
import type {
  HandConfig, HandSeat, HandState, LegalActions, PlayerAction, PlayerState, Pot, PotResult, Street,
} from './types';

/**
 * No-Limit Texas Hold'em rules engine for one hand.
 *
 * Pure in spirit: every exported function returns a new state and never
 * mutates its input, so the same engine can run locally or on a server.
 */

const clone = (s: HandState): HandState => structuredClone(s);

const next = (s: HandState, i: number) => (i + 1) % s.players.length;

/** Players who can still make betting decisions. */
const canAct = (p: PlayerState) => !p.folded && !p.allIn;
const live = (s: HandState) => s.players.filter((p) => !p.folded);

export interface StartHandOptions {
  handNumber?: number;
  /** Supply a pre-ordered deck (tests). Top of deck is index 0. */
  deck?: Card[];
  rand?: RandomInt;
}

/**
 * Start a hand. `seats` are the players dealt in (each with chips), in clockwise
 * order; `buttonIdx` indexes into `seats`.
 */
export function startHand(config: HandConfig, seats: HandSeat[], buttonIdx: number, opts: StartHandOptions = {}): HandState {
  if (seats.length < 2) throw new Error('Need at least two players');
  if (seats.some((p) => p.stack <= 0)) throw new Error('Every dealt-in player needs chips');
  if (buttonIdx < 0 || buttonIdx >= seats.length) throw new Error('Bad button');
  const ids = new Set(seats.map((p) => p.id));
  if (ids.size !== seats.length) throw new Error('Duplicate player ids');
  const deck = opts.deck ? opts.deck.slice() : shuffledDeck(opts.rand ?? secureRandomInt);
  if (deck.length !== 52 || new Set(deck).size !== 52 || deck.some((c) => c < 0 || c > 51 || !Number.isInteger(c))) {
    throw new Error('Deck must be exactly the 52 distinct cards');
  }

  const players: PlayerState[] = seats.map((p) => ({
    ...p, hole: [], committed: 0, total: 0, folded: false, allIn: false, acted: false, lastFacedBet: 0, shown: false, mucked: false,
  }));
  const n = players.length;
  // Heads-up: the button is the small blind.
  const sbIdx = n === 2 ? buttonIdx : (buttonIdx + 1) % n;
  const bbIdx = (sbIdx + 1) % n;

  const s: HandState = {
    handNumber: opts.handNumber ?? 1,
    config, players, buttonIdx, sbIdx, bbIdx,
    deck, burned: [], board: [], street: 'preflop', phase: 'betting', toAct: null,
    currentBet: 0, lastFullRaise: config.bigBlind, aggressor: null, runout: false, events: [], results: null,
  };

  const put = (i: number, amount: number) => {
    const p = s.players[i];
    const amt = Math.min(amount, p.stack);
    p.stack -= amt;
    p.committed += amt;
    p.total += amt;
    if (p.stack === 0) p.allIn = true;
    return amt;
  };

  // Antes go straight into the pot; they are not part of the betting round.
  if (config.ante > 0) {
    for (let k = 0; k < n; k++) {
      const i = (sbIdx + k) % n;
      const amt = put(i, config.ante);
      s.players[i].committed -= amt;
      s.events.push({ t: 'post', id: s.players[i].id, kind: 'ante', amount: amt, allIn: s.players[i].allIn });
    }
  }
  const sbAmt = put(sbIdx, config.smallBlind);
  s.events.push({ t: 'post', id: players[sbIdx].id, kind: 'sb', amount: sbAmt, allIn: players[sbIdx].allIn });
  const bbAmt = put(bbIdx, config.bigBlind);
  s.events.push({ t: 'post', id: players[bbIdx].id, kind: 'bb', amount: bbAmt, allIn: players[bbIdx].allIn });
  // Players must call the full big blind even if the big blind is short.
  s.currentBet = config.bigBlind;

  // Deal one card at a time, starting left of the button.
  const first = (buttonIdx + 1) % n;
  for (let round = 0; round < 2; round++) {
    for (let k = 0; k < n; k++) s.players[(first + k) % n].hole.push(s.deck.shift()!);
  }

  // Preflop action starts left of the big blind (the button/SB when heads-up).
  s.toAct = findNextToAct(s, bbIdx);
  if (s.toAct === null) endBettingRound(s);
  return s;
}

/** The amount this player must match. Normally the current bet; when everyone else is all-in it is the most any opponent has in. */
function callTarget(s: HandState, i: number): number {
  const others = s.players.filter((_, j) => j !== i && !s.players[j].folded);
  const othersCanAct = others.some(canAct);
  if (othersCanAct) return s.currentBet;
  return Math.min(s.currentBet, Math.max(0, ...others.map((p) => p.committed)));
}

function needsToAct(s: HandState, i: number): boolean {
  const p = s.players[i];
  if (!canAct(p)) return false;
  const target = callTarget(s, i);
  const othersCanAct = s.players.some((q, j) => j !== i && canAct(q));
  if (!othersCanAct) return p.committed < target; // nobody left to bet against
  return !p.acted || p.committed < target;
}

/** First player strictly after `from` (clockwise) who needs to act. */
function findNextToAct(s: HandState, from: number): number | null {
  let i = from;
  for (let k = 0; k < s.players.length; k++) {
    i = next(s, i);
    if (needsToAct(s, i)) return i;
  }
  return null;
}

export function legalActions(s: HandState): LegalActions | null {
  if (s.phase !== 'betting' || s.toAct === null) return null;
  const i = s.toAct;
  const p = s.players[i];
  const target = callTarget(s, i);
  const toCall = Math.max(0, target - p.committed);
  const callAmount = Math.min(toCall, p.stack);
  const maxRaiseTo = p.committed + p.stack;
  const othersCanAct = s.players.some((q, j) => j !== i && canAct(q));
  // Re-open rule: a player who already acted may only raise if facing at least a full raise since.
  const reopened = !p.acted || s.currentBet - p.lastFacedBet >= s.lastFullRaise;
  const minRaiseTo = Math.min(s.currentBet + s.lastFullRaise, maxRaiseTo);
  const canRaise = othersCanAct && reopened && maxRaiseTo > s.currentBet && maxRaiseTo > target;
  return {
    canFold: toCall > 0,
    canCheck: toCall === 0,
    canCall: toCall > 0,
    callAmount,
    canRaise,
    raiseKind: s.currentBet === 0 ? 'bet' : 'raise',
    minRaiseTo,
    maxRaiseTo,
    committed: p.committed,
    stack: p.stack,
  };
}

/** Apply the current player's action. Throws on any illegal action. */
export function applyAction(state: HandState, action: PlayerAction): HandState {
  const la = legalActions(state);
  if (!la) throw new Error('No action expected');
  const s = clone(state);
  const i = s.toAct!;
  const p = s.players[i];
  const add = (amt: number) => {
    p.stack -= amt;
    p.committed += amt;
    p.total += amt;
    if (p.stack === 0) p.allIn = true;
  };

  switch (action.type) {
    case 'fold':
      // Folding when you could check is allowed in real poker but pointless; we allow it only facing a bet.
      if (!la.canFold) throw new Error('Cannot fold when you can check');
      p.folded = true;
      s.events.push({ t: 'action', id: p.id, type: 'fold', added: 0, to: p.committed, allIn: false });
      break;
    case 'check':
      if (!la.canCheck) throw new Error('Cannot check facing a bet');
      s.events.push({ t: 'action', id: p.id, type: 'check', added: 0, to: p.committed, allIn: false });
      break;
    case 'call': {
      if (!la.canCall) throw new Error('Nothing to call');
      add(la.callAmount);
      s.events.push({ t: 'action', id: p.id, type: 'call', added: la.callAmount, to: p.committed, allIn: p.allIn });
      break;
    }
    case 'bet':
    case 'raise': {
      if (!la.canRaise) throw new Error('Raising is not allowed here');
      if (action.type !== la.raiseKind) throw new Error(`Use "${la.raiseKind}" here`);
      const to = action.to;
      if (to === undefined || !Number.isInteger(to)) throw new Error('Raise needs a whole-chip amount');
      if (to > la.maxRaiseTo) throw new Error('Not enough chips');
      if (to < la.minRaiseTo && to !== la.maxRaiseTo) throw new Error(`Minimum ${la.raiseKind} is to ${la.minRaiseTo}`);
      const increment = to - s.currentBet;
      add(to - p.committed);
      if (increment >= s.lastFullRaise) s.lastFullRaise = increment;
      s.currentBet = to;
      s.aggressor = i;
      s.events.push({ t: 'action', id: p.id, type: action.type, added: to - la.committed, to, allIn: p.allIn });
      break;
    }
    default:
      throw new Error('Unknown action');
  }
  p.acted = true;
  p.lastFacedBet = s.currentBet;

  if (live(s).length === 1) {
    endBettingRound(s);
    return s;
  }
  const nxt = findNextToAct(s, i);
  if (nxt === null) endBettingRound(s);
  else s.toAct = nxt;
  return s;
}

/** Close the betting round: refund any uncalled bet, then end the hand or wait for the next street. */
function endBettingRound(s: HandState) {
  s.toAct = null;
  // Uncalled bet: the top contributor gets back what nobody matched.
  const sorted = s.players.map((p, i) => ({ c: p.committed, i })).sort((a, b) => b.c - a.c);
  if (sorted.length > 1 && sorted[0].c > sorted[1].c) {
    const top = s.players[sorted[0].i];
    const refund = sorted[0].c - sorted[1].c;
    top.stack += refund;
    top.committed -= refund;
    top.total -= refund;
    if (top.stack > 0) top.allIn = false;
    s.events.push({ t: 'refund', id: top.id, amount: refund });
  }
  for (const p of s.players) {
    p.committed = 0;
    p.acted = false;
    p.lastFacedBet = 0;
  }
  s.currentBet = 0;
  s.lastFullRaise = s.config.bigBlind;

  if (live(s).length === 1) {
    finishHand(s, false);
    return;
  }
  if (live(s).filter(canAct).length <= 1) s.runout = true;
  if (s.street === 'river') {
    finishHand(s, true);
    return;
  }
  s.phase = 'between-streets';
}

const NEXT_STREET: Record<Street, Street | null> = { preflop: 'flop', flop: 'turn', turn: 'river', river: null };

/** Deal the next street (or go to showdown). Call when phase is 'between-streets'. */
export function advanceStreet(state: HandState): HandState {
  if (state.phase !== 'between-streets') throw new Error('Not between streets');
  const s = clone(state);
  const street = NEXT_STREET[s.street]!;
  s.burned.push(s.deck.shift()!);
  const count = street === 'flop' ? 3 : 1;
  const cards = s.deck.splice(0, count);
  s.board.push(...cards);
  s.street = street;
  s.aggressor = null;
  s.events.push({ t: 'street', street, cards });
  s.phase = 'betting';
  if (s.runout) {
    endBettingRound(s);
    return s;
  }
  // Postflop action starts with the first active player left of the button.
  s.toAct = findNextToAct(s, s.buttonIdx);
  if (s.toAct === null) endBettingRound(s);
  return s;
}

/** Build main and side pots from each player's total contribution. */
export function buildPots(players: Pick<PlayerState, 'id' | 'total' | 'folded'>[]): Pot[] {
  const remaining = new Map(players.map((p) => [p.id, p.total]));
  const pots: Pot[] = [];
  for (;;) {
    const contenders = players.filter((p) => !p.folded && remaining.get(p.id)! > 0);
    const any = [...remaining.values()].some((v) => v > 0);
    if (!any) break;
    if (contenders.length === 0) {
      // Only dead money left (should not happen after uncalled refunds); add it to the last pot.
      const dead = [...remaining.values()].reduce((a, b) => a + b, 0);
      if (pots.length) pots[pots.length - 1].amount += dead;
      break;
    }
    const cap = Math.min(...contenders.map((p) => remaining.get(p.id)!));
    let amount = 0;
    for (const p of players) {
      const take = Math.min(cap, remaining.get(p.id)!);
      amount += take;
      remaining.set(p.id, remaining.get(p.id)! - take);
    }
    const eligible = contenders.map((p) => p.id);
    const prev = pots[pots.length - 1];
    if (prev && prev.eligible.length === eligible.length && prev.eligible.every((id, k) => id === eligible[k])) prev.amount += amount;
    else pots.push({ amount, eligible });
  }
  return pots;
}

/** Order players clockwise starting left of the button (odd chips and showdown fallback order). */
function orderFromButton(s: HandState): number[] {
  return s.players.map((_, k) => (s.buttonIdx + 1 + k) % s.players.length);
}

function finishHand(s: HandState, showdown: boolean) {
  s.phase = 'complete';
  s.toAct = null;
  const pots = buildPots(s.players);
  const results: PotResult[] = [];
  const potName = (k: number) => (k === 0 ? 'Main pot' : pots.length === 2 ? 'Side pot' : `Side pot ${k}`);

  if (!showdown) {
    const winner = live(s)[0];
    pots.forEach((pot, k) => {
      winner.stack += pot.amount;
      results.push({ ...pot, name: potName(k), winners: [winner.id], shares: { [winner.id]: pot.amount } });
      s.events.push({ t: 'award', id: winner.id, amount: pot.amount, pot: k, potName: potName(k) });
    });
    s.results = results;
    return;
  }

  const values = new Map<string, HandValue>();
  for (const p of live(s)) values.set(p.id, evaluate([...p.hole, ...s.board]));
  const idxOf = new Map(s.players.map((p, i) => [p.id, i]));

  // Work out winners of every pot first; a player shows if they win any part of a pot.
  const potWinners = pots.map((pot) => {
    const best = Math.max(...pot.eligible.map((id) => values.get(id)!.score));
    return pot.eligible.filter((id) => values.get(id)!.score === best);
  });
  const winsSomething = new Set(potWinners.flat());

  // Showdown order: last aggressor on the river shows first, otherwise first live player left of the button.
  const order = orderFromButton(s).filter((i) => !s.players[i].folded);
  if (s.aggressor !== null && !s.players[s.aggressor].folded) {
    const start = order.indexOf(s.aggressor);
    order.push(...order.splice(0, start));
  }
  let bestShown = -1;
  order.forEach((i, k) => {
    const p = s.players[i];
    const v = values.get(p.id)!;
    // Everyone's cards are tabled in an all-in runout. Otherwise the first player shows, and
    // later players show only if they win something, tie or beat the best so far, or choose to.
    const mustShow = s.runout || k === 0 || winsSomething.has(p.id) || v.score >= bestShown || p.showLosers;
    if (mustShow) {
      p.shown = true;
      bestShown = Math.max(bestShown, v.score);
      s.events.push({ t: 'show', id: p.id, cards: p.hole.slice(), description: describeHand(v) });
    } else {
      p.mucked = true;
      s.events.push({ t: 'muck', id: p.id });
    }
  });

  const oddOrder = orderFromButton(s);
  pots.forEach((pot, k) => {
    const winners = potWinners[k].slice().sort((a, b) => oddOrder.indexOf(idxOf.get(a)!) - oddOrder.indexOf(idxOf.get(b)!));
    const share = Math.floor(pot.amount / winners.length);
    let odd = pot.amount - share * winners.length;
    const shares: Record<string, number> = {};
    for (const id of winners) {
      const amt = share + (odd > 0 ? 1 : 0);
      if (odd > 0) odd--;
      shares[id] = amt;
      s.players[idxOf.get(id)!].stack += amt;
    }
    const description = describeHand(values.get(winners[0])!);
    results.push({ ...pot, name: potName(k), winners, shares, description });
    for (const id of winners) s.events.push({ t: 'award', id, amount: shares[id], pot: k, potName: potName(k), description: describeHand(values.get(id)!) });
  });
  s.results = results;
}

/** Total chips in the pot right now (all streets including the current round). */
export const potTotal = (s: HandState) => s.players.reduce((a, p) => a + p.total, 0);

/** Pot excluding the current round's bets (what sits in the middle). */
export const collectedPot = (s: HandState) => s.players.reduce((a, p) => a + p.total - p.committed, 0);

/** Hand value for a player at showdown/now, if they have enough cards. */
export function currentHandValue(hole: Card[], board: Card[]): HandValue | null {
  if (hole.length < 2 || hole.length + board.length < 5) return null;
  return evaluate([...hole, ...board]);
}
