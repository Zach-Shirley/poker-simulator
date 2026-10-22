import { rankOf, suitOf, type Card } from '../engine/cards';
import { evaluate, HandCategory } from '../engine/evaluator';
import type { HandEvent, Street } from '../engine/types';
import { ALL_CLASSES, combosOf, comboCount, type HandClass } from './hands';
import { PREFLOP_ORDER } from './ranking';

/**
 * Estimating an opponent's range from public information only: their seat,
 * their table-visible play style, and every bet, call and check they made.
 * This is a teaching model (simple, explainable rules), not a solver.
 */

export interface WeightedCombo {
  cards: [Card, Card];
  w: number;
}

/** How a play style shifts ranges: widths multiply "top X%" sizes, bluff is the share of weak hands that still bet. */
export interface StyleModel {
  width: number;
  bluff: number;
  /** How much of a calling range survives (stations call with anything). */
  stick: number;
  /** Passive players bet only strong hands; < 1 tightens their betting range. */
  betWidth: number;
}

export const STYLE_MODELS: Record<string, StyleModel> = {
  'Tight-aggressive': { width: 0.9, bluff: 0.1, stick: 0.6, betWidth: 1 },
  'Loose-aggressive': { width: 1.4, bluff: 0.22, stick: 0.7, betWidth: 1.3 },
  'Tight-passive': { width: 0.75, bluff: 0.03, stick: 0.6, betWidth: 0.7 },
  'Calling station': { width: 1.6, bluff: 0.05, stick: 0.92, betWidth: 0.8 },
  Balanced: { width: 1, bluff: 0.13, stick: 0.65, betWidth: 1 },
  Maniac: { width: 1.9, bluff: 0.38, stick: 0.8, betWidth: 1.7 },
};
export const DEFAULT_STYLE = STYLE_MODELS.Balanced;

/** Cumulative combo share at the start of each class in strength order. */
const startPct = new Map<HandClass, [number, number]>();
{
  let acc = 0;
  for (const h of PREFLOP_ORDER) {
    const c = comboCount(h) / 1326;
    startPct.set(h, [acc, acc + c]);
    acc += c;
  }
}

/** Classes whose strength band overlaps [lo, hi] (fractions of all hands, 0 = strongest). */
export function band(lo: number, hi: number): Map<HandClass, number> {
  const m = new Map<HandClass, number>();
  for (const h of ALL_CLASSES) {
    const [a, b] = startPct.get(h)!;
    const overlap = Math.max(0, Math.min(b, hi) - Math.max(a, lo));
    if (overlap > 0) m.set(h, Math.min(1, overlap / (b - a)));
  }
  return m;
}

export interface PreflopRead {
  label: string;
  lo: number;
  hi: number;
}

/** Players-behind count for the opening-range width table. */
const OPEN_WIDTH: Record<number, number> = { 0: 0.4, 1: 0.36, 2: 0.42, 3: 0.27, 4: 0.21, 5: 0.17, 6: 0.14, 7: 0.11 };

/**
 * Read a player's preflop range from their actions. `behind` is how many
 * players were left to act after them preflop.
 */
export function preflopRead(events: HandEvent[], id: string, behind: number, isBB: boolean, headsUp: boolean, style: StyleModel): PreflopRead {
  const pre: HandEvent[] = [];
  for (const e of events) {
    if (e.t === 'street') break;
    pre.push(e);
  }
  let raisesBefore = 0;
  let last: { kind: string; raisesBefore: number } | null = null;
  for (const e of pre) {
    if (e.t !== 'action') continue;
    if (e.id === id) last = { kind: e.type, raisesBefore };
    if (e.type === 'raise' || e.type === 'bet') raisesBefore++;
  }
  const w = (x: number) => Math.min(1, x * style.width);
  const openW = headsUp ? 0.65 : OPEN_WIDTH[Math.min(7, behind)];
  if (!last) return { label: 'any two cards', lo: 0, hi: 1 };
  if (last.kind === 'raise' || last.kind === 'bet') {
    if (last.raisesBefore === 0) return { label: `an opening range (~${Math.round(w(openW) * 100)}% of hands)`, lo: 0, hi: w(openW) };
    if (last.raisesBefore === 1) return { label: `a 3-bet range (~${Math.round(w(0.07) * 100)}%)`, lo: 0, hi: w(0.07) };
    return { label: 'a 4-bet range (very strong)', lo: 0, hi: w(0.03) };
  }
  if (last.kind === 'check') return isBB ? { label: 'a big-blind check (anything except strong hands)', lo: w(0.08), hi: 1 } : { label: 'any two cards', lo: 0, hi: 1 };
  if (last.kind === 'call') {
    if (last.raisesBefore === 0) return { label: `a limping range (~${Math.round(w(0.45) * 100)}%, no premiums)`, lo: 0.06, hi: Math.min(1, 0.06 + w(0.45)) };
    if (last.raisesBefore === 1) {
      if (isBB) return { label: `a big-blind defend (~${Math.round(w(0.38) * 100)}%)`, lo: 0.03, hi: Math.min(1, 0.03 + w(0.38)) };
      return { label: `a calling range (~${Math.round(w(0.16) * 100)}%)`, lo: 0.025, hi: Math.min(1, 0.025 + w(0.16)) };
    }
    return { label: 'a 3-bet calling range', lo: 0.015, hi: Math.min(1, 0.015 + w(0.08)) };
  }
  return { label: 'any two cards', lo: 0, hi: 1 };
}

export function combosFor(read: PreflopRead, dead: Set<Card>): WeightedCombo[] {
  const out: WeightedCombo[] = [];
  for (const [h, frac] of band(read.lo, read.hi)) {
    for (const cards of combosOf(h)) {
      if (dead.has(cards[0]) || dead.has(cards[1])) continue;
      out.push({ cards, w: frac });
    }
  }
  return out;
}

/** Flush draw or open-ended straight draw using at least one hole card. */
export function hasDraw(hole: Card[], board: Card[]): boolean {
  if (board.length >= 5) return false;
  const all = [...hole, ...board];
  for (let s = 0; s < 4; s++) {
    const n = all.filter((c) => suitOf(c) === s).length;
    if (n === 4 && hole.some((c) => suitOf(c) === s)) return true;
  }
  const mask = (cs: Card[]) => cs.reduce((m, c) => m | (1 << rankOf(c)) | (rankOf(c) === 14 ? 2 : 0), 0);
  const m = mask(all);
  const mb = mask(board);
  for (let lo = 2; lo <= 10; lo++) {
    const four = 0b1111 << lo;
    if ((m & four) === four && (mb & four) !== four) {
      const below = lo - 1 >= 1 ? 1 << (lo - 1) : 0;
      const above = lo + 4 <= 14 ? 1 << (lo + 4) : 0;
      if ((below && !(m & below)) && (above && !(m & above))) return true;
    }
  }
  return false;
}

export type Bucket = 'strong' | 'pair' | 'draw' | 'air';

/** Made-hand category of the board alone (pairs/trips only below five cards). */
function boardCategory(board: Card[]): HandCategory {
  if (board.length >= 5) return evaluate(board).category;
  const counts = [...board.reduce((m, c) => m.set(rankOf(c), (m.get(rankOf(c)) ?? 0) + 1), new Map<number, number>()).values()].sort((x, y) => y - x);
  if (counts[0] === 4) return HandCategory.Quads;
  if (counts[0] === 3) return HandCategory.Trips;
  if (counts[0] === 2 && counts[1] === 2) return HandCategory.TwoPair;
  if (counts[0] === 2) return HandCategory.Pair;
  return HandCategory.HighCard;
}

/** What a hand really has, ignoring strength that is just the board (e.g. a paired board). */
export function bucketOf(hole: Card[], board: Card[]): Bucket {
  const v = evaluate([...hole, ...board]);
  const bc = boardCategory(board);
  if (v.category <= bc) return hasDraw(hole, board) ? 'draw' : 'air';
  if (v.category === HandCategory.Pair) return 'pair';
  // Two pair that leans on a paired board is really just one pair.
  if (v.category === HandCategory.TwoPair && bc === HandCategory.Pair) return 'pair';
  return 'strong';
}

interface StreetAct { street: Street; type: string; added: number; potBefore: number; board: Card[] }

/** Public actions by one player after the flop, with the pot before each one. */
function postflopActs(events: HandEvent[], id: string, upTo: number): StreetAct[] {
  const out: StreetAct[] = [];
  let pot = 0;
  let street: Street = 'preflop';
  const board: Card[] = [];
  for (let i = 0; i < Math.min(upTo, events.length); i++) {
    const e = events[i];
    if (e.t === 'post') pot += e.amount;
    else if (e.t === 'street') {
      street = e.street;
      board.push(...e.cards);
    } else if (e.t === 'refund') pot -= e.amount;
    else if (e.t === 'action') {
      if (street !== 'preflop' && e.id === id) out.push({ street, type: e.type, added: e.added, potBefore: pot, board: board.slice() });
      pot += e.added;
    }
  }
  return out;
}

/** Strength score used to order a range on a board (made hand, with a bump for draws). */
function strength(c: [Card, Card], board: Card[]): number {
  const v = evaluate([...c, ...board]).score;
  return v + (hasDraw(c, board) ? 0.5 : 0);
}

/**
 * Narrow a range through a player's postflop actions. Bets keep their top
 * share (smaller for bigger bets) plus draws and some bluffs; calls drop the
 * weakest hands; checks make the very strongest hands less likely.
 */
export function narrow(combos: WeightedCombo[], events: HandEvent[], id: string, upTo: number, style: StyleModel): { combos: WeightedCombo[]; notes: string[] } {
  let cur = combos.map((c) => ({ ...c }));
  const notes: string[] = [];
  for (const a of postflopActs(events, id, upTo)) {
    const scored = cur.map((c) => ({ c, s: strength(c.cards, a.board), d: hasDraw(c.cards, a.board) })).sort((x, y) => y.s - x.s);
    const total = scored.reduce((t, x) => t + x.c.w, 0);
    if (total <= 0) break;
    const topShare = (q: number) => {
      let acc = 0;
      const cutoff = q * total;
      return scored.map((x) => {
        const inTop = acc < cutoff;
        acc += x.c.w;
        return inTop;
      });
    };
    if (a.type === 'bet' || a.type === 'raise') {
      const frac = a.potBefore > 0 ? a.added / a.potBefore : 1;
      let q = frac <= 0.4 ? 0.6 : frac <= 0.75 ? 0.45 : frac <= 1.1 ? 0.35 : 0.28;
      if (a.type === 'raise') q *= 0.6;
      q = Math.min(0.9, q * style.betWidth);
      const top = topShare(q);
      scored.forEach((x, i) => {
        if (!top[i]) x.c.w *= x.d ? 0.6 : style.bluff;
      });
      notes.push(`${a.street} ${a.type === 'raise' ? 'raise' : 'bet'} of ${Math.round(frac * 100)}% pot: keeps about their top ${Math.round(q * 100)}% plus draws and bluffs`);
    } else if (a.type === 'call') {
      const top = topShare(style.stick);
      scored.forEach((x, i) => {
        if (!top[i]) x.c.w *= x.d ? 0.8 : 0.12;
      });
      notes.push(`${a.street} call: drops their weakest hands`);
    } else if (a.type === 'check') {
      const top = topShare(0.12);
      scored.forEach((x, i) => {
        if (top[i]) x.c.w *= 0.5;
      });
      notes.push(`${a.street} check: their strongest hands become less likely`);
    }
    cur = scored.map((x) => x.c).filter((c) => c.w > 0.001);
  }
  return { combos: cur, notes };
}

/** Share of the range in each bucket on the current board. */
export function breakdown(combos: WeightedCombo[], board: Card[]): { label: string; pct: number }[] {
  const tot: Record<Bucket, number> = { strong: 0, pair: 0, draw: 0, air: 0 };
  let all = 0;
  for (const c of combos) {
    tot[bucketOf(c.cards, board)] += c.w;
    all += c.w;
  }
  if (!all) return [];
  return [
    { label: 'Two pair or better', pct: tot.strong / all },
    { label: 'One pair', pct: tot.pair / all },
    { label: 'Draws', pct: tot.draw / all },
    { label: 'Nothing yet', pct: tot.air / all },
  ];
}

/** Monte Carlo equity of `hole` against weighted ranges for each opponent. */
export function equityVsRanges(hole: Card[], board: Card[], ranges: WeightedCombo[][], iterations: number, rand: () => number = Math.random): number {
  const cum = ranges.map((r) => {
    let acc = 0;
    return { r, cum: r.map((c) => (acc += c.w)), total: acc };
  });
  if (cum.some((c) => c.total <= 0)) return NaN;
  let share = 0;
  let done = 0;
  const known = new Set([...hole, ...board]);
  for (let it = 0; it < iterations * 3 && done < iterations; it++) {
    const used = new Set(known);
    const hands: Card[][] = [];
    let ok = true;
    for (const { r, cum: cs, total } of cum) {
      let picked: [Card, Card] | null = null;
      for (let tries = 0; tries < 12 && !picked; tries++) {
        const x = rand() * total;
        let lo = 0;
        let hi = cs.length - 1;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (cs[mid] < x) lo = mid + 1;
          else hi = mid;
        }
        const c = r[lo].cards;
        if (!used.has(c[0]) && !used.has(c[1])) picked = c;
      }
      if (!picked) { ok = false; break; }
      used.add(picked[0]);
      used.add(picked[1]);
      hands.push(picked);
    }
    if (!ok) continue;
    const rest: Card[] = [];
    for (let c = 0; c < 52; c++) if (!used.has(c)) rest.push(c);
    const full = board.slice();
    while (full.length < 5) {
      const j = Math.floor(rand() * rest.length);
      full.push(rest[j]);
      rest.splice(j, 1);
    }
    const mine = evaluate([...hole, ...full]).score;
    let ties = 0;
    let lost = false;
    for (const h of hands) {
      const sc = evaluate([...h, ...full]).score;
      if (sc > mine) { lost = true; break; }
      if (sc === mine) ties++;
    }
    done++;
    if (!lost) share += 1 / (ties + 1);
  }
  return done ? share / done : NaN;
}
