import type { Card } from '../engine/cards';
import type { PlayerAction } from '../engine/types';
import { potForCall, type TableView } from '../engine/view';
import { estimateEquity } from '../bots/equity';
import { gradePreflop, preflopSpot, type Grade, type Verdict } from './preflop';
import { seededRandomInt } from '../engine/deck';
import { breakdown, combosFor, DEFAULT_STYLE, equityVsRanges, narrow, preflopRead, STYLE_MODELS } from './villain';

/** Iterations for every range-equity estimate, so the hint and the coach always agree. */
export const RANGE_ITERATIONS = 3000;

/** Each opponent still in the hand, with their estimated range right now. */
export function readRanges(view: TableView, heroId: string, styles: Record<string, string | undefined>) {
  const me = view.players.find((p) => p.id === heroId)!;
  const n = view.players.length;
  const btn = view.players.findIndex((p) => p.id === view.buttonId);
  const bbIdx = n === 2 ? (btn + 1) % 2 : (btn + 2) % n;
  const order = Array.from({ length: n }, (_, k) => (bbIdx + 1 + k) % n);
  const dead = new Set<Card>([...(me.hole as Card[]), ...view.board]);
  return view.players.filter((p) => p.id !== heroId && !p.folded).map((p) => {
    const idx = view.players.indexOf(p);
    const style = STYLE_MODELS[styles[p.id] ?? ''] ?? DEFAULT_STYLE;
    const read = preflopRead(view.events, p.id, n - 1 - order.indexOf(idx), idx === bbIdx, n === 2, style);
    const narrowed = narrow(combosFor(read, dead), view.events, p.id, view.events.length, style);
    return { p, style: styles[p.id], read, combos: narrowed.combos, notes: narrowed.notes };
  });
}

let lastEquity: { key: string; value: { equity: number; reads: ReturnType<typeof readRanges> } } | null = null;

/**
 * Your equity against everyone's likely ranges at this moment. The random
 * stream is seeded from the situation, so the same spot always gives the
 * same number (the hint and the coach show identical values).
 */
export function rangeEquity(view: TableView, heroId: string, styles: Record<string, string | undefined>) {
  const me = view.players.find((p) => p.id === heroId)!;
  const hole = me.hole as Card[];
  // The hint and the coach ask about the same moment; work it out once.
  const key = JSON.stringify([view.handNumber, hole, view.board, view.events.length, view.players.map((p) => p.id + p.folded)]);
  if (lastEquity?.key === key) return lastEquity.value;
  const reads = readRanges(view, heroId, styles);
  let seed = view.handNumber * 7919 + view.events.length * 104729;
  for (const c of [...hole, ...view.board]) seed = (seed * 31 + c + 1) >>> 0;
  const r = seededRandomInt(seed);
  const rand = () => r(1 << 30) / (1 << 30);
  const equity = reads.length ? equityVsRanges(hole, view.board, reads.map((x) => x.combos), RANGE_ITERATIONS, rand) : 1;
  // If a range can't be sampled, fall back to random hands rather than no answer.
  const value = { equity: Number.isNaN(equity) ? estimateEquity(hole, view.board, reads.length, RANGE_ITERATIONS, rand).equity : equity, reads };
  lastEquity = { key, value };
  return value;
}

/**
 * Grade one of your decisions, using only what you could see at the time:
 * your cards, the board, the bets, and each opponent's seat, visible play
 * style and actions. Never their hole cards.
 */
export function gradeDecision(view: TableView, heroId: string, action: PlayerAction, styles: Record<string, string | undefined>): Grade {
  const me = view.players.find((p) => p.id === heroId)!;
  const hole = me.hole as Card[];
  const la = view.legal!;
  const toCall = la.callAmount;
  if (view.street === 'preflop') return gradePreflop(preflopSpot(view, heroId), hole, action.type, toCall, la.canRaise);

  const { equity: eq, reads } = rangeEquity(view, heroId, styles);
  const opps = reads.map((r) => r.p);
  const potBefore = potForCall(view, heroId);
  const need = toCall > 0 ? toCall / (potBefore + toCall) : 0;
  // Draws can win more later (implied odds) on the flop and turn.
  const slack = view.street === 'river' ? 0 : 0.04;

  // Main opponent: whoever made the current bet, otherwise the first one still in.
  let mainId: string | undefined;
  for (let i = view.events.length - 1; i >= 0; i--) {
    const e = view.events[i];
    if (e.t === 'street') break;
    if (e.t === 'action' && (e.type === 'bet' || e.type === 'raise') && e.id !== heroId) { mainId = e.id; break; }
  }
  const main = reads.find((r) => r.p.id === mainId) ?? reads[0];
  const station = reads.some((r) => r.style === 'Calling station');
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const who = main ? `${main.p.name}${main.style ? ` (${main.style.toLowerCase()})` : ''}` : 'them';
  const rangeNote = main ? `${who} started with ${main.read.label}${main.notes.length ? `; ${main.notes.join('; ')}` : ''}.` : undefined;
  const bd = main ? breakdown(main.combos, view.board) : undefined;
  const vsWhat = opps.length === 1 ? `${who}'s likely range` : `the ${opps.length} likely ranges`;

  const t = action.type;
  let verdict: Verdict = 'good';
  let better: Grade['better'];
  let title = 'Good';
  let detail = '';
  const actionName = t === 'raise' || t === 'bet' ? (toCall > 0 ? 'raise' : 'bet') : t;

  if (Number.isNaN(eq)) {
    return { street: view.street, verdict: 'ok', title: 'Not graded', action: actionName, detail: 'Could not estimate the opponent range here.' };
  }

  if (toCall > 0) {
    const need2 = Math.max(0, need - slack);
    const head = `You needed ${pct(need)} equity to call (${toCall} into ${potBefore}). Against ${vsWhat} you had about ${pct(eq)}.`;
    if (t === 'fold') {
      if (eq >= need2 + 0.08) { better = 'call'; verdict = 'mistake'; title = 'Folded too much equity'; detail = `${head} That's enough to call profitably.`; }
      else if (eq >= need2) { better = 'call'; verdict = 'minor'; title = 'Close: a call was slightly better'; detail = head; }
      else detail = `${head} Folding saves chips. Good discipline.`;
    } else if (t === 'call') {
      if (eq < need2 - 0.08) { better = 'fold'; verdict = 'mistake'; title = 'Loose call'; detail = `${head} Calls like this lose chips over time; fold unless you have a strong read.`; }
      else if (eq < need2) { better = 'fold'; verdict = 'minor'; title = 'Slightly loose call'; detail = head; }
      else if (eq > 0.66 && la.canRaise) { better = 'raise'; verdict = 'ok'; title = 'Fine, but raising was possible'; detail = `${head} You're well ahead of their range; raising gets more chips in while you're ahead.`; }
      else detail = `${head} Calling is right.`;
    } else {
      if (eq >= 0.58) detail = `Raising for value: about ${pct(eq)} against ${vsWhat}.`;
      else if (eq < 0.35) {
        if (station) { better = 'call'; verdict = 'mistake'; title = 'Bluffing a calling station'; detail = `Only ${pct(eq)} equity, and a calling station rarely folds. Bluff players who can fold.`; }
        else { verdict = 'ok'; title = 'Bluff-raise'; detail = `About ${pct(eq)} equity, so this works only if they fold often. A risky, occasional play.`; }
      } else { better = 'call'; verdict = 'minor'; title = 'Raise with a medium hand'; detail = `About ${pct(eq)} equity. Raising a medium-strength hand often folds out worse and gets called by better; calling is usually best.`; }
    }
  } else {
    if (t === 'check') {
      if (eq >= 0.68 && opps.length <= 2) { better = 'raise'; verdict = 'minor'; title = 'Missed value'; detail = `You had about ${pct(eq)} against ${vsWhat}. Bet strong hands so worse hands pay you.`; }
      else detail = eq < 0.15 ? `You have very little here (about ${pct(eq)}). Checking is right.` : `Checking with about ${pct(eq)} equity is reasonable.`;
    } else {
      if (eq >= 0.55) detail = `Value bet: about ${pct(eq)} against ${vsWhat}.`;
      else if (eq >= 0.35) { verdict = 'ok'; title = 'Thin bet'; detail = `About ${pct(eq)} equity: a thin bet. Fine against players who call too much, risky against strong ones.`; }
      else if (opps.length >= 2) { better = 'check'; verdict = 'minor'; title = 'Multi-way bluff'; detail = `About ${pct(eq)} equity against ${opps.length} opponents. Bluffs rarely work multi-way: someone usually calls.`; }
      else if (station) { better = 'check'; verdict = 'mistake'; title = 'Bluffing a calling station'; detail = `About ${pct(eq)} equity, and calling stations rarely fold. Bet your good hands against them instead.`; }
      else { verdict = 'ok'; title = 'Bluff'; detail = `About ${pct(eq)} equity, so this needs folds. Fine sometimes, best with a draw or on scary boards.`; }
    }
  }
  return { street: view.street, verdict, title, action: actionName, detail, equity: eq, need: toCall > 0 ? need : undefined, rangeNote, breakdown: bd, vs: main?.p.name, better };
}
