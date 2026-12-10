import { describe, expect, it } from 'vitest';
import { parseCards } from '../src/engine/cards';
import { classOf, parseRange, rangePercent, ALL_CLASSES, combosOf } from '../src/coach/hands';
import { advise, gradePreflop, preflopSpot, RFI, range } from '../src/coach/preflop';
import { band, combosFor, equityVsRanges, narrow, STYLE_MODELS, bucketOf, hasDraw } from '../src/coach/villain';
import { gradeDecision } from '../src/coach/review';
import { makeDrill } from '../src/coach/drill';
import { potForCall, viewFor } from '../src/engine/view';
import { buildReplay } from '../src/coach/replay';
import { buildRecord } from '../src/host/history';
import { play, start } from './helpers';
import { seededRandomInt } from '../src/engine/deck';
import type { HandEvent } from '../src/engine/types';

const rng = (seed: number) => {
  const r = seededRandomInt(seed);
  return () => r(1 << 30) / (1 << 30);
};

describe('hand classes and range notation', () => {
  it('169 classes, 1326 combos', () => {
    expect(ALL_CLASSES).toHaveLength(169);
    expect(ALL_CLASSES.reduce((a, h) => a + combosOf(h).length, 0)).toBe(1326);
  });
  it('classOf', () => {
    const [a, b] = parseCards('Ts Ks');
    expect(classOf(a, b)).toBe('KTs');
    const [c, d] = parseCards('7h 7d');
    expect(classOf(c, d)).toBe('77');
    const [e, f] = parseCards('2c Ad');
    expect(classOf(e, f)).toBe('A2o');
  });
  it('parses plus, dash and bare tokens', () => {
    expect([...parseRange('77+')].sort()).toEqual(['77', '88', '99', 'AA', 'JJ', 'KK', 'QQ', 'TT'].sort());
    expect(parseRange('A2s+').size).toBe(12);
    expect([...parseRange('KTo+')].sort()).toEqual(['KJo', 'KQo', 'KTo']);
    expect([...parseRange('99-66')].sort()).toEqual(['66', '77', '88', '99']);
    expect([...parseRange('A9s-A6s')].sort()).toEqual(['A6s', 'A7s', 'A8s', 'A9s']);
    expect([...parseRange('AK')].sort()).toEqual(['AKo', 'AKs']);
  });
  it('every chart parses and opening ranges widen toward the button', () => {
    const order = ['b7', 'b6', 'b5', 'b4', 'b3', 'b2'];
    let prev = 0;
    for (const k of order) {
      const p = rangePercent(range(RFI[k]));
      expect(p).toBeGreaterThan(prev);
      prev = p;
    }
    expect(rangePercent(range(RFI.b5))).toBeGreaterThan(0.12);
    expect(rangePercent(range(RFI.b5))).toBeLessThan(0.22);
    expect(rangePercent(range(RFI.b2))).toBeGreaterThan(0.38);
    expect(rangePercent(range(RFI.b2))).toBeLessThan(0.5);
    // Tighter ranges are subsets of wider ones.
    for (let i = 1; i < order.length; i++) for (const h of range(RFI[order[i - 1]])) expect(range(RFI[order[i]]).has(h)).toBe(true);
  });
});

describe('preflop spots and grading', () => {
  it('6-max: folded to the cutoff is an unopened spot with 3 behind', () => {
    // button p0; SB p1, BB p2, UTG p3, HJ p4, CO p5
    let s = start([1000, 1000, 1000, 1000, 1000, 1000], 0, ['', '', '', '', '', 'Ks 9s']);
    s = play(s, 'fold', 'fold');
    const sp = preflopSpot(viewFor(s, 'p5'), 'p5');
    expect(sp.kind).toBe('unopened');
    expect(sp.behind).toBe(3);
    expect(sp.heroPos).toBe('CO');
    expect(advise(sp, 'K9s').rec).toBe('raise');
    expect(advise(sp, '72o').rec).toBe('fold');
  });
  it('limping K9o under the gun is graded too loose', () => {
    const s = start([1000, 1000, 1000, 1000, 1000, 1000], 0, ['', '', '', 'Kd 9c']);
    const sp = preflopSpot(viewFor(s, 'p3'), 'p3');
    expect(sp.behind).toBe(5);
    const g = gradePreflop(sp, parseCards('Kd 9c'), 'call', 10);
    expect(g.verdict).toBe('mistake');
    expect(g.action).toBe('limp');
  });
  it('folding aces is a mistake, raising them is good', () => {
    const s = start([1000, 1000, 1000, 1000, 1000, 1000], 0, ['', '', '', 'As Ad']);
    const sp = preflopSpot(viewFor(s, 'p3'), 'p3');
    expect(gradePreflop(sp, parseCards('As Ad'), 'fold', 10).verdict).toBe('mistake');
    expect(gradePreflop(sp, parseCards('As Ad'), 'raise', 10).verdict).toBe('good');
  });
  it('facing an early raise: KJo folds, QQ 3-bets, 88 calls', () => {
    let s = start([1000, 1000, 1000, 1000, 1000, 1000], 0);
    s = play(s, 'raise 30'); // UTG opens
    const sp = preflopSpot(viewFor(s, 'p4'), 'p4');
    expect(sp.kind).toBe('vs-open');
    expect(sp.openerEarly).toBe(true);
    expect(advise(sp, 'KJo').rec).toBe('fold');
    expect(advise(sp, 'QQ').rec).toBe('raise');
    expect(advise(sp, '88').rec).toBe('call');
    // A5s is a bluff 3-bet: raising is the chart play, folding is also fine.
    const a5 = advise(sp, 'A5s');
    expect(a5.rec).toBe('raise');
    expect(a5.borderline).toBe(true);
    expect(a5.chart.bluff?.has('A5s')).toBe(true);
    expect(gradePreflop(sp, parseCards('As 5s'), 'fold', 30).verdict).toBe('ok');
    expect(gradePreflop(sp, parseCards('As 5s'), 'raise', 30).verdict).toBe('good');
    expect(advise(sp, 'A8s').rec).toBe('fold');
  });
  it('big blind defends wider against a button raise', () => {
    let s = start([1000, 1000, 1000, 1000, 1000, 1000], 0);
    s = play(s, 'fold', 'fold', 'fold', 'raise 25', 'fold'); // UTG, HJ, CO fold, BTN raises, SB folds
    const sp = preflopSpot(viewFor(s, 'p2'), 'p2');
    expect(sp.isBB).toBe(true);
    expect(sp.openerEarly).toBe(false);
    expect(advise(sp, 'K8o').rec).toBe('call');
    expect(advise(sp, '72o').rec).toBe('fold');
  });
  it('you opened and got 3-bet', () => {
    let s = start([1000, 1000, 1000, 1000, 1000, 1000], 0);
    s = play(s, 'raise 30', 'raise 90'); // p3 opens, p4 3-bets
    s = play(s, 'fold', 'fold', 'fold', 'fold'); // p5, p0, p1, p2 fold -> back to p3
    const sp = preflopSpot(viewFor(s, 'p3'), 'p3');
    expect(sp.kind).toBe('vs-3bet');
    expect(advise(sp, 'KK').rec).toBe('raise');
    expect(advise(sp, 'TT').rec).toBe('call');
    expect(advise(sp, 'A9o').rec).toBe('fold');
  });
  it('short stack switches to shove-or-fold', () => {
    const s = start([1000, 1000, 1000, 120, 1000, 1000], 0);
    const sp = preflopSpot(viewFor(s, 'p3'), 'p3');
    expect(sp.effBB).toBe(12);
    expect(advise(sp, 'A7s').chart.title).toContain('Short stack');
  });
});

describe('villain ranges', () => {
  it('bands cover the right share of hands', () => {
    const b = band(0, 0.1);
    let combos = 0;
    for (const [h, f] of b) combos += combosOf(h).length * f;
    expect(combos / 1326).toBeCloseTo(0.1, 2);
    expect(b.has('AA')).toBe(true);
    expect(b.has('72o')).toBe(false);
  });
  it('a big river bet narrows a range toward strong hands', () => {
    const board = parseCards('Kh 8d 3c 2s Jh');
    const dead = new Set(board);
    const base = combosFor({ label: '', lo: 0, hi: 0.4 }, dead);
    const events: HandEvent[] = [
      { t: 'post', id: 'v', kind: 'sb', amount: 5, allIn: false },
      { t: 'post', id: 'x', kind: 'bb', amount: 10, allIn: false },
      { t: 'action', id: 'v', type: 'call', added: 5, to: 10, allIn: false },
      { t: 'street', street: 'flop', cards: board.slice(0, 3) },
      { t: 'street', street: 'turn', cards: [board[3]] },
      { t: 'street', street: 'river', cards: [board[4]] },
      { t: 'action', id: 'v', type: 'bet', added: 20, to: 20, allIn: false },
    ];
    const madeShare = (cs: { cards: [number, number]; w: number }[]) => {
      let s = 0;
      let t = 0;
      for (const c of cs) {
        t += c.w;
        if (bucketOf(c.cards, board) !== 'air') s += c.w;
      }
      return s / t;
    };
    const after = narrow(base, events, 'v', events.length, STYLE_MODELS['Tight-aggressive']).combos;
    expect(madeShare(after)).toBeGreaterThan(madeShare(base) + 0.15);
  });
  it('equity of aces vs a kings-only range is about 82%', () => {
    const kk = combosOf('KK').map((cards) => ({ cards, w: 1 }));
    const e = equityVsRanges(parseCards('As Ah'), [], [kk], 6000, rng(1));
    expect(e).toBeGreaterThan(0.78);
    expect(e).toBeLessThan(0.86);
  });
  it('draw detection', () => {
    expect(hasDraw(parseCards('Ah 5h'), parseCards('Kh 9h 2c'))).toBe(true);
    expect(hasDraw(parseCards('9c 8d'), parseCards('7h 6s Kc'))).toBe(true);
    expect(hasDraw(parseCards('9c 8d'), parseCards('Ah 3s Kc'))).toBe(false);
  });
});

describe('postflop grading', () => {
  it('calling a big river bet from a tight-passive player with a weak pair is graded down', () => {
    // p0 BTN (hero), p1 SB, p2 BB. Hero has bottom pair; p2 bets pot on the river.
    let s = start([1000, 1000, 1000], 0, ['3c 4d', '7c 2d', 'Ah Kd'], 'Kc 9s 4h 2h 8c');
    s = play(s, 'call', 'fold', 'check'); // hero calls, SB folds, BB checks
    s = play(s, 'check', 'check', 'check', 'check'); // flop, turn checked
    s = play(s, 'bet 25'); // BB bets the pot on the river
    const v = viewFor(s, 'p0');
    const g = gradeDecision(v, 'p0', { type: 'call' }, { p2: 'Tight-passive' });
    expect(g.need).toBeCloseTo(25 / 75, 2);
    expect(['mistake', 'minor']).toContain(g.verdict);
    expect(g.breakdown!.length).toBe(4);
  });
  it('folding the nuts to a small bet is a mistake', () => {
    let s = start([1000, 1000, 1000], 0, ['Qh Jh', '7c 2d', '5c 5d'], 'Ah Kh Th 3c 2s');
    s = play(s, 'call', 'fold', 'check');
    s = play(s, 'bet 10'); // flop: BB bets small
    const v = viewFor(s, 'p0');
    expect(gradeDecision(v, 'p0', { type: 'fold' }, { p2: 'Balanced' }).verdict).toBe('mistake');
  });
});

describe('preflop drills', () => {
  it('builds the requested spot with you to act, for 2, 6 and 9 seats', () => {
    for (const n of [2, 6, 9]) {
      for (const kind of ['unopened', 'vs-open', 'vs-3bet', 'limped'] as const) {
        for (let k = 0; k < 25; k++) {
          const d = makeDrill(n, [kind]);
          expect(d.view.toActId).toBe('hero');
          expect(d.view.legal).not.toBeNull();
          const expectKind = kind === 'vs-3bet' ? 'vs-3bet' : kind;
          expect(d.spot.kind).toBe(expectKind);
          const all = d.view.players.find((p) => p.id === 'hero')!.hole;
          expect(new Set(all).size).toBe(2);
        }
      }
    }
  });
});

describe('quality-pass regressions', () => {
  it('a call is priced only against chips you can win', () => {
    // Heads-up: p0 shoves 1000, p1 has 100 in total. Calling 90 plays for 110, not 1010.
    let s = start([1000, 100], 0);
    s = play(s, 'raise 1000');
    const v = viewFor(s, 'p1');
    expect(v.legal!.callAmount).toBe(90);
    expect(v.pot).toBe(1010);
    expect(potForCall(v, 'p1')).toBe(110);
  });
  it('does not mark you down for calling when raising is impossible', () => {
    let s = start([1000, 100], 0, ['2c 3d', 'As Ad']);
    s = play(s, 'raise 1000');
    const v = viewFor(s, 'p1');
    expect(v.legal!.canRaise).toBe(false);
    expect(gradeDecision(v, 'p1', { type: 'call' }, {}).verdict).toBe('good');
  });
  it('a huge shove is not graded like a normal raise', () => {
    let s = start([1000, 1000, 1000, 1000, 1000, 1000], 0);
    s = play(s, 'raise 1000');
    const sp = preflopSpot(viewFor(s, 'p4'), 'p4');
    expect(advise(sp, '88').rec).toBe('fold');
    expect(advise(sp, 'AA').rec).toBe('raise');
  });
  it('a replay starts at the blinds, so acting first is not spoiled', () => {
    let s = start([1000, 1000, 1000, 1000], 0); // p3 acts first
    const stacks = Object.fromEntries(s.players.map((p) => [p.id, p.stack + p.total]));
    s = play(s, 'fold', 'fold', 'fold');
    const rp = buildReplay(buildRecord(s, 'p3', stacks, 'cash', false), 'p3', false);
    expect(rp.steps[0].heroDecision).toBeUndefined();
    expect(rp.steps[0].nextIsHero).toBe(true);
    expect(rp.steps[1].heroDecision).toBeDefined();
  });
});
