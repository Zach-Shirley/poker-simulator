import type { Card } from '../engine/cards';
import type { ActionType, HandEvent } from '../engine/types';
import type { TableView } from '../engine/view';
import { classOf, className, parseRange, type HandClass } from './hands';

/**
 * Standard-style preflop charts for a 100-big-blind cash game. They are
 * simplified versions of widely published opening charts, written for
 * teaching (not solver output), and are the "answer key" for live grading and
 * the preflop trainer.
 */

export type Rec = 'raise' | 'call' | 'fold' | 'check';

/** Raise-first-in ranges by number of players still to act behind you (folded to you). */
export const RFI: Record<string, string> = {
  b7: '77+, ATs+, KTs+, QTs+, JTs, AJo+, KQo',
  b6: '66+, A9s+, KTs+, QTs+, JTs, T9s, AJo+, KQo',
  b5: '55+, A2s+, K9s+, Q9s+, J9s+, T9s, 98s, ATo+, KQo',
  b4: '44+, A2s+, K8s+, Q9s+, J9s+, T8s+, 98s, 87s, ATo+, KJo+, QJo',
  b3: '22+, A2s+, K5s+, Q8s+, J8s+, T8s+, 97s+, 87s, 76s, 65s, A8o+, KTo+, QTo+, JTo',
  b2: '22+, A2s+, K2s+, Q5s+, J7s+, T7s+, 96s+, 86s+, 75s+, 65s, 54s, A2o+, K8o+, Q9o+, J9o+, T9o, 98o',
  sb: '22+, A2s+, K4s+, Q7s+, J7s+, T7s+, 97s+, 86s+, 76s, 65s, 54s, A5o+, K9o+, Q9o+, J9o+, T9o',
  hu: '22+, A2s+, K2s+, Q2s+, J4s+, T6s+, 96s+, 85s+, 75s+, 64s+, 54s, A2o+, K5o+, Q8o+, J8o+, T8o+, 98o, 87o',
};

const RFI_NAMES: Record<string, string> = {
  b7: 'under the gun (full ring)', b6: 'early position', b5: 'early position', b4: 'the hijack',
  b3: 'the cutoff', b2: 'the button', sb: 'the small blind', hu: 'the button heads-up',
};

/** Facing one raise. "early" = the raiser opened with 5+ players behind them. */
export const VS_OPEN = {
  early: { raise: 'QQ+, AKs, AKo, A5s', call: 'JJ-77, AQs, AJs, KQs, QJs, JTs, AQo' },
  late: { raise: 'TT+, AQs+, AKo, AQo, KQs, A5s, A4s', call: '99-22, AJs-A8s, KJs, KTs, QJs, QTs, JTs, T9s, 98s, 87s, AJo, KQo' },
  bbEarly: { raise: 'QQ+, AKs, AKo', call: 'JJ-22, A2s+, K9s+, Q9s+, J9s+, T8s+, 97s+, 87s, 76s, 65s, AQo-ATo, KQo, KJo, QJo' },
  bbLate: {
    raise: 'TT+, AQs+, AKo, AQo, A5s, A4s, KQs',
    call: '99-22, AJs-A6s, A3s, A2s, K2s+, Q6s+, J7s+, T7s+, 96s+, 86s+, 75s+, 65s, 54s, AJo-A2o, K8o+, Q9o+, J9o+, T9o, 98o',
  },
};

/**
 * Re-raise bluffs. Small suited aces are the classic choice: the ace means the
 * opponent is less likely to hold AA or AK, and the hand can still make a
 * wheel straight or the nut flush when called. Hands like A9s-A6s look
 * stronger but are usually beaten by the raiser's better aces (AJ, AQ, AK), so
 * they make poor calls and poor bluffs. Real strategies mix these: bluff some
 * of the time, fold the rest. The coach treats either choice as fine.
 */
export const BLUFF_HANDS = 'A5s, A4s';

/** You opened and got re-raised. */
export const VS_3BET = { raise: 'QQ+, AKs, AKo, A5s', call: 'JJ-88, AQs, AJs, ATs, KQs, KJs, QJs, JTs, T9s, AQo' };
/** Re-raise in front of you, you had not opened (cold). */
export const COLD_3BET = { raise: 'QQ+, AKs, AKo', call: 'JJ, TT, AQs' };
/** Facing a 4-bet or more. */
export const VS_4BET = { raise: 'KK+, AKs', call: 'QQ, AKo' };
/** Limpers in front: iso-raise, over-limp from late position, else fold. */
export const VS_LIMP = { overlimp: '22-66, A2s-A9s, 54s, 65s, 76s, 87s, 98s, T9s, JTs' };
export const BB_VS_LIMP = '99+, AJs+, KQs, AQo+';
/** Short stacks (15 big blinds or less): shove or fold. */
export const SHORT = { open: { b7: '77+, AJs+, AQo+', b5: '55+, A7s+, KTs+, ATo+, KQo', b3: '22+, A2s+, K8s+, QTs+, JTs, A7o+, KJo+', b2: '22+, A2s+, K5s+, Q8s+, J9s+, T9s, A2o+, K9o+, QJo', sb: '22+, A2s+, K2s+, Q5s+, J8s+, T8s+, 98s, A2o+, K7o+, Q9o+, J9o+' }, call: '77+, ATs+, KQs, AJo+' };

const cache = new Map<string, Set<HandClass>>();
export function range(text: string): Set<HandClass> {
  let r = cache.get(text);
  if (!r) cache.set(text, (r = parseRange(text)));
  return r;
}

export type SpotKind = 'unopened' | 'limped' | 'vs-open' | 'vs-3bet' | 'cold-3bet' | 'vs-4bet';

export interface PreflopSpot {
  kind: SpotKind;
  /** Players left to act after you (preflop order). */
  behind: number;
  heroPos: string;
  isBB: boolean;
  isSB: boolean;
  headsUp: boolean;
  /** Position label of the (first) raiser, if any. */
  openerPos?: string;
  openerEarly?: boolean;
  limpers: number;
  callers: number;
  /** The bet you face, in big blinds. */
  betBB: number;
  /** Effective stack in big blinds. */
  effBB: number;
  /** Plain-English description of what happened before you. */
  story: string;
}

interface Act { id: string; type: ActionType; to: number }

/** Work out the preflop situation from what the hero can see. */
export function preflopSpot(view: TableView, heroId: string): PreflopSpot {
  const n = view.players.length;
  const btn = view.players.findIndex((p) => p.id === view.buttonId);
  const bbIdx = n === 2 ? (btn + 1) % 2 : (btn + 2) % n;
  const order = Array.from({ length: n }, (_, k) => (bbIdx + 1 + k) % n);
  const heroIdx = view.players.findIndex((p) => p.id === heroId);
  const behind = n - 1 - order.indexOf(heroIdx);
  const pos = (id: string) => view.players.find((p) => p.id === id)!.position;
  const behindOf = (id: string) => n - 1 - order.indexOf(view.players.findIndex((p) => p.id === id));

  const acts: Act[] = [];
  for (const e of view.events as HandEvent[]) {
    if (e.t === 'street') break;
    if (e.t === 'action') acts.push({ id: e.id, type: e.type, to: e.to });
  }
  const raises = acts.filter((a) => a.type === 'raise' || a.type === 'bet');
  const heroRaised = raises.some((a) => a.id === heroId);
  const opener = raises[0];
  const limpers = opener ? acts.slice(0, acts.indexOf(opener)).filter((a) => a.type === 'call').length : acts.filter((a) => a.type === 'call' && a.id !== heroId).length;
  const callers = opener ? acts.slice(acts.indexOf(opener) + 1).filter((a) => a.type === 'call' && a.id !== heroId).length : 0;

  let kind: SpotKind;
  if (raises.length === 0) kind = limpers > 0 ? 'limped' : 'unopened';
  else if (raises.length === 1) kind = 'vs-open';
  else if (raises.length === 2) kind = heroRaised && opener.id === heroId ? 'vs-3bet' : 'cold-3bet';
  else kind = 'vs-4bet';

  const me = view.players[heroIdx];
  const bb = view.config.bigBlind;
  const others = view.players.filter((p) => p.id !== heroId && !p.folded);
  const eff = Math.min(me.stack + me.committed, Math.max(0, ...others.map((p) => p.stack + p.committed)));

  const parts: string[] = [];
  for (const a of acts) {
    if (a.id === heroId) {
      parts.push(a.type === 'raise' || a.type === 'bet' ? `you raise to ${a.to}` : a.type === 'call' ? 'you call' : 'you check');
      continue;
    }
    const verb = a.type === 'fold' ? 'folds' : a.type === 'call' ? (raises.length && acts.indexOf(a) > acts.indexOf(opener) ? 'calls' : 'limps') : a.type === 'check' ? 'checks' : `raises to ${a.to}`;
    parts.push(`${pos(a.id)} ${verb}`);
  }
  return {
    kind,
    behind,
    heroPos: me.position,
    isBB: heroIdx === bbIdx,
    isSB: n > 2 ? me.position === 'SB' : false,
    headsUp: n === 2,
    openerPos: opener ? pos(opener.id) : undefined,
    openerEarly: opener ? behindOf(opener.id) >= 5 : undefined,
    limpers,
    callers,
    betBB: view.currentBet / bb,
    effBB: eff / bb,
    story: parts.length ? parts.join(', ') : `You're first to act`,
  };
}

/** Bluff hands inside a raising range. */
export function bluffsIn(raise: Set<HandClass>): Set<HandClass> {
  return new Set([...range(BLUFF_HANDS)].filter((h) => raise.has(h)));
}

function bluffReason(h: HandClass): string {
  return `${className(h)} is a standard re-raise bluff, not a value hand. Your ace makes it less likely they hold AA or AK, and if they call you can still make a wheel straight or the nut flush. Bigger suited aces like A9s-A6s look better but are usually dominated by the raiser's AJ, AQ and AK, so they just fold. Good players bluff with this hand some of the time and fold it the rest, so either choice is fine.`;
}

const rfiKey = (s: PreflopSpot) => (s.headsUp ? 'hu' : s.isSB ? 'sb' : s.behind >= 7 ? 'b7' : `b${Math.max(2, s.behind)}`);
const shortKey = (s: PreflopSpot) => (s.isSB || s.headsUp ? 'sb' : s.behind >= 6 ? 'b7' : s.behind >= 4 ? 'b5' : s.behind === 3 ? 'b3' : 'b2');

export interface PreflopAdvice {
  rec: Rec;
  /** Ranges that define the answer, for drawing the chart. */
  chart: { raise: Set<HandClass>; call: Set<HandClass>; title: string; bluff?: Set<HandClass> };
  /** Hands right at the edge: either choice is fine. */
  borderline: boolean;
  reason: string;
}

/** The chart answer for a hand in a spot. */
export function advise(spot: PreflopSpot, h: HandClass): PreflopAdvice {
  const empty = new Set<HandClass>();
  const pick = (raise: Set<HandClass>, call: Set<HandClass>, title: string, foldRec: Rec = 'fold') => {
    const rec: Rec = raise.has(h) ? 'raise' : call.has(h) ? 'call' : foldRec;
    return { rec, chart: { raise, call, title } };
  };

  if (spot.effBB <= 15 && !spot.isBB && (spot.kind === 'unopened' || spot.kind === 'limped')) {
    const r = range(SHORT.open[shortKey(spot) as keyof typeof SHORT.open]);
    const p = pick(r, empty, `Short stack (${Math.round(spot.effBB)} BB): shove or fold`);
    return { ...p, borderline: false, reason: p.rec === 'raise' ? `With about ${Math.round(spot.effBB)} big blinds, going all-in with ${className(h)} is the simple, strong play.` : `With a short stack, ${className(h)} is not strong enough to shove from here; fold and wait.` };
  }
  if (spot.effBB <= 15 && spot.kind !== 'unopened' && spot.kind !== 'limped') {
    const p = pick(range(SHORT.call), empty, `Short stack (${Math.round(spot.effBB)} BB) facing a raise: shove or fold`);
    return { ...p, borderline: false, reason: p.rec === 'raise' ? `Short-stacked against a raise, ${className(h)} is strong enough to get all-in.` : `Short-stacked against a raise, ${className(h)} should fold.` };
  }

  switch (spot.kind) {
    case 'unopened': {
      const key = rfiKey(spot);
      const r = range(RFI[key]);
      const wider = key === 'hu' ? r : range(RFI[key === 'sb' ? 'b2' : key === 'b7' ? 'b6' : `b${Math.max(2, Number(key.slice(1)) - 1)}`]);
      const tighter = key === 'b7' || key === 'hu' ? r : range(RFI[key === 'sb' ? 'b3' : key === 'b2' ? 'b3' : `b${Math.min(7, Number(key.slice(1)) + 1)}`]);
      const p = pick(r, empty, `Open-raise from ${RFI_NAMES[key]}`);
      const borderline = (p.rec === 'fold' && wider.has(h)) || (p.rec === 'raise' && !tighter.has(h) && key !== 'b2' && key !== 'sb');
      const why = spot.headsUp
        ? 'even heads-up, the weakest hands lose too often'
        : key === 'sb'
          ? 'only the big blind is left, but you will play the whole hand out of position'
          : key === 'b2'
            ? 'even on the button, the weakest hands lose money'
            : `${spot.behind} players still to act behind you, so someone often has better`;
      return {
        ...p,
        borderline,
        reason: p.rec === 'raise'
          ? `${className(h)} is in the standard opening range from ${RFI_NAMES[key]}. When it folds to you, raise rather than limp.`
          : `${className(h)} is too weak to open from ${RFI_NAMES[key]}: ${why}.`,
      };
    }
    case 'limped': {
      if (spot.isBB) {
        const p = pick(range(BB_VS_LIMP), empty, 'Big blind after limpers: raise strong hands, otherwise check', 'check');
        return { ...p, borderline: false, reason: p.rec === 'raise' ? `${className(h)} is strong: raise the limpers and build a pot you're ahead in.` : `Check and see a free flop. ${className(h)} isn't strong enough to raise several players.` };
      }
      const key = rfiKey(spot);
      const iso = range(RFI[key === 'b2' ? 'b3' : key === 'sb' ? 'b4' : key === 'hu' ? 'hu' : `b${Math.min(7, Number(key.slice(1)) + 1)}`]);
      const over = spot.behind <= 3 || spot.isSB ? range(VS_LIMP.overlimp) : empty;
      const p = pick(iso, over, 'Facing limpers: raise (isolate) or fold, over-limp a few hands late');
      return { ...p, borderline: false, reason: p.rec === 'raise' ? `Raise ${className(h)} to punish the limp. Limpers usually hold weak hands.` : p.rec === 'call' ? `${className(h)} plays well cheaply in a multi-way pot: calling behind is fine.` : `${className(h)} is not worth playing here. Fold rather than join a crowded pot.` };
    }
    case 'vs-open': {
      if (spot.betBB >= 8) {
        const p = pick(range(COLD_3BET.raise), range(COLD_3BET.call), `Facing a huge raise from ${spot.openerPos}`);
        return { ...p, borderline: false, reason: p.rec === 'fold' ? `Against a raise this big (${Math.round(spot.betBB)} big blinds), only premium hands continue. Fold ${className(h)}.` : `${className(h)} is one of the few hands worth playing against a raise this big.` };
      }
      const set = spot.isBB ? (spot.openerEarly ? VS_OPEN.bbEarly : VS_OPEN.bbLate) : spot.openerEarly ? VS_OPEN.early : VS_OPEN.late;
      const raise = range(set.raise);
      // Extra callers make speculative calls less attractive outside the big blind.
      const call = range(set.call);
      const p = pick(raise, call, `Facing a raise from ${spot.openerPos}${spot.isBB ? ' (in the big blind)' : ''}`);
      const who = spot.openerEarly ? 'an early-position raise (a strong range)' : `a ${spot.openerPos} raise (a wide range)`;
      const bluffs = bluffsIn(raise);
      if (bluffs.has(h)) return { ...p, chart: { ...p.chart, bluff: bluffs }, borderline: true, reason: bluffReason(h) };
      return {
        ...p,
        borderline: false,
        reason: p.rec === 'raise'
          ? `${className(h)} is strong enough to re-raise (3-bet) ${who}.`
          : p.rec === 'call'
            ? `${className(h)} is a call against ${who}${spot.isBB ? ': you already have a big blind in, so the price is good' : ''}.`
            : `${className(h)} is a fold against ${who}. Playing weak hands against a raise is the most common way to lose chips.`,
      };
    }
    case 'vs-3bet': {
      const p = pick(range(VS_3BET.raise), range(VS_3BET.call), 'You opened and got re-raised (3-bet)');
      const bluffs = bluffsIn(p.chart.raise);
      if (bluffs.has(h)) return { ...p, chart: { ...p.chart, bluff: bluffs }, borderline: true, reason: bluffReason(h) };
      return { ...p, borderline: false, reason: p.rec === 'raise' ? `${className(h)} is strong enough to 4-bet.` : p.rec === 'call' ? `${className(h)} is good enough to call the re-raise.` : `Fold ${className(h)}: a re-raise usually means a strong hand, and you're in bad shape.` };
    }
    case 'cold-3bet': {
      const p = pick(range(COLD_3BET.raise), range(COLD_3BET.call), 'A raise and a re-raise in front of you');
      return { ...p, borderline: false, reason: p.rec === 'fold' ? `With a raise and a re-raise before you, only premium hands continue. Fold ${className(h)}.` : `${className(h)} is one of the few hands that continues here.` };
    }
    default: {
      const p = pick(range(VS_4BET.raise), range(VS_4BET.call), 'Facing a 4-bet or more');
      return { ...p, borderline: false, reason: p.rec === 'fold' ? `A 4-bet is very strong (often QQ+ or AK). Fold ${className(h)}.` : `${className(h)} is strong enough to continue against a 4-bet.` };
    }
  }
}

export type Verdict = 'good' | 'ok' | 'minor' | 'mistake';

export interface Grade {
  street: 'preflop' | 'flop' | 'turn' | 'river';
  verdict: Verdict;
  /** Short headline, e.g. "Too loose". */
  title: string;
  detail: string;
  action: string;
  /** Extra numbers for postflop reviews. */
  equity?: number;
  need?: number;
  rangeNote?: string;
  /** Name of the opponent the range breakdown describes. */
  vs?: string;
  /** The better action when this one was graded down. */
  better?: 'fold' | 'check' | 'call' | 'raise';
  breakdown?: { label: string; pct: number }[];
}

const PREMIUM = parseRange('QQ+, AKs, AKo');

export function gradePreflop(spot: PreflopSpot, hole: Card[], action: ActionType, toCall: number, canRaise = true): Grade {
  const h = classOf(hole[0], hole[1]);
  let a = advise(spot, h);
  // When raising isn't possible (everyone is all-in), a raising hand simply calls.
  if (a.rec === 'raise' && !canRaise) a = { ...a, rec: 'call', reason: `${className(h)} is strong enough to continue here.` };
  const did: Rec = action === 'fold' ? 'fold' : action === 'check' ? 'check' : action === 'call' ? 'call' : 'raise';
  const actionText = did === 'call' && toCall > 0 && (spot.kind === 'unopened' || spot.kind === 'limped') && !spot.isBB ? 'limp' : did;
  const recText = a.rec === 'raise' ? (spot.kind === 'unopened' ? 'raise' : spot.kind === 'limped' ? 'raise' : spot.kind === 'vs-open' ? '3-bet' : 're-raise') : a.rec;
  let verdict: Verdict;
  let title: string;
  if (did === a.rec || (a.rec === 'check' && did === 'check')) {
    verdict = 'good';
    title = 'Good';
  } else if (a.borderline) {
    verdict = 'ok';
    title = 'Borderline: fine either way';
  } else if (a.rec === 'fold' && (did === 'call' || did === 'raise')) {
    verdict = 'mistake';
    title = 'Too loose';
  } else if ((a.rec === 'raise' || a.rec === 'call') && did === 'fold') {
    verdict = PREMIUM.has(h) || a.rec === 'raise' ? 'mistake' : 'minor';
    title = 'Too tight';
  } else if (a.rec === 'raise' && (did === 'call' || did === 'check')) {
    verdict = 'minor';
    title = spot.kind === 'unopened' ? 'Raise, don\'t limp' : 'Raise for value';
  } else if (a.rec === 'call' && did === 'raise') {
    verdict = 'minor';
    title = 'Calling is standard';
  } else if (a.rec === 'check' && did === 'raise') {
    verdict = 'minor';
    title = 'Checking is standard';
  } else {
    verdict = 'ok';
    title = 'Okay';
  }
  return {
    street: 'preflop',
    better: a.rec,
    verdict,
    title,
    action: actionText,
    detail: `${a.reason[0].toUpperCase()}${a.reason.slice(1)}${verdict !== 'good' ? ` Chart says: ${recText}.` : ''}`,
  };
}
