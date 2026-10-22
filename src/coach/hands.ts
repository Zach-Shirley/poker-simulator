import { makeCard, rankOf, suitOf, type Card } from '../engine/cards';

/**
 * The 169 starting-hand classes ("AA", "AKs", "AKo", ...) and range notation.
 * Grid order: A K Q J T 9 8 7 6 5 4 3 2. Above the diagonal suited, below offsuit.
 */
export const GRID_RANKS = 'AKQJT98765432';
const rankIdx = (ch: string) => 14 - GRID_RANKS.indexOf(ch); // char -> 2..14

export type HandClass = string;

export function classAt(row: number, col: number): HandClass {
  const a = GRID_RANKS[row];
  const b = GRID_RANKS[col];
  if (row === col) return a + b;
  return row < col ? `${a}${b}s` : `${b}${a}o`;
}

export const ALL_CLASSES: HandClass[] = (() => {
  const out: HandClass[] = [];
  for (let r = 0; r < 13; r++) for (let c = 0; c < 13; c++) out.push(classAt(r, c));
  return out;
})();

const CH = (r: number) => GRID_RANKS[14 - r];

/** Class of two hole cards, e.g. (Ks, Ts) -> "KTs". */
export function classOf(a: Card, b: Card): HandClass {
  let r1 = rankOf(a);
  let r2 = rankOf(b);
  if (r2 > r1) [r1, r2] = [r2, r1];
  if (r1 === r2) return CH(r1) + CH(r2);
  return CH(r1) + CH(r2) + (suitOf(a) === suitOf(b) ? 's' : 'o');
}

export const comboCount = (h: HandClass) => (h.length === 2 ? 6 : h[2] === 's' ? 4 : 12);

/** Every concrete two-card combo of a class. */
export function combosOf(h: HandClass): [Card, Card][] {
  const r1 = rankIdx(h[0]);
  const r2 = rankIdx(h[1]);
  const out: [Card, Card][] = [];
  if (h.length === 2) {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = s1 + 1; s2 < 4; s2++) out.push([makeCard(r1, s1), makeCard(r1, s2)]);
  } else if (h[2] === 's') {
    for (let s = 0; s < 4; s++) out.push([makeCard(r1, s), makeCard(r2, s)]);
  } else {
    for (let s1 = 0; s1 < 4; s1++) for (let s2 = 0; s2 < 4; s2++) if (s1 !== s2) out.push([makeCard(r1, s1), makeCard(r2, s2)]);
  }
  return out;
}

/**
 * Parse range notation: "77+", "A2s+", "KTo+", "JTs", "99-66", "A9s-A6s", "AK" (= AKs + AKo).
 * "A2s+" means A2s up to AKs (kicker climbs); "77+" means 77 up to AA.
 */
export function parseRange(text: string): Set<HandClass> {
  const out = new Set<HandClass>();
  for (const raw of text.split(',').map((t) => t.trim()).filter(Boolean)) {
    const plus = raw.endsWith('+');
    const tok = plus ? raw.slice(0, -1) : raw;
    if (tok.includes('-')) {
      const [a, b] = tok.split('-');
      if (a.length === 2 && a[0] === a[1]) {
        const hi = rankIdx(a[0]);
        const lo = rankIdx(b[0]);
        for (let r = lo; r <= hi; r++) out.add(CH(r) + CH(r));
      } else {
        const suf = a.slice(2);
        const hiK = rankIdx(a[1]);
        const loK = rankIdx(b[1]);
        for (let k = loK; k <= hiK; k++) out.add(a[0] + CH(k) + suf);
      }
      continue;
    }
    if (tok.length === 2 && tok[0] === tok[1]) {
      const r = rankIdx(tok[0]);
      if (plus) for (let x = r; x <= 14; x++) out.add(CH(x) + CH(x));
      else out.add(tok);
      continue;
    }
    const suits = tok.length === 2 ? ['s', 'o'] : [tok[2]];
    for (const suf of suits) {
      if (plus) {
        const hi = rankIdx(tok[0]);
        for (let k = rankIdx(tok[1]); k < hi; k++) out.add(tok[0] + CH(k) + suf);
      } else out.add(tok.slice(0, 2) + suf);
    }
  }
  for (const h of out) if (!ALL_CLASSES.includes(h)) throw new Error(`Bad range token producing ${h}`);
  return out;
}

/** Share of all 1326 combos covered by a set of classes. */
export const rangePercent = (s: Set<HandClass>) => [...s].reduce((a, h) => a + comboCount(h), 0) / 1326;

/** "KTs" -> "K-T suited", "77" -> "pocket sevens"-style short text. */
export function className(h: HandClass): string {
  const n = (c: string) => (c === 'T' ? '10' : c);
  const plural: Record<string, string> = { A: 'aces', K: 'kings', Q: 'queens', J: 'jacks', T: 'tens', '9': 'nines', '8': 'eights', '7': 'sevens', '6': 'sixes', '5': 'fives', '4': 'fours', '3': 'threes', '2': 'twos' };
  if (h.length === 2) return `pocket ${plural[h[0]]}`;
  return `${n(h[0])}-${n(h[1])} ${h[2] === 's' ? 'suited' : 'offsuit'}`;
}
