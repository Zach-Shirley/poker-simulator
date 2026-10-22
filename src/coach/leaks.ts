import type { HandRecord } from '../host/history';
import { HERO_ID } from '../host/table';

export type LeakStatus = 'good' | 'high' | 'low' | 'na';

export interface LeakMetric {
  key: string;
  label: string;
  /** Glossary term for the "?" button, if any. */
  term?: string;
  value: number | null;
  /** Healthy range for a 6-max cash game. */
  target: [number, number];
  format: 'pct' | 'num';
  status: LeakStatus;
  sample: number;
  tip: string;
}

function status(v: number | null, [lo, hi]: [number, number], sample: number, min: number): LeakStatus {
  if (v === null || sample < Math.ceil(min / 2)) return 'na';
  return v < lo ? 'low' : v > hi ? 'high' : 'good';
}

/** Compute the main leak indicators from your hand history. */
export function computeLeaks(history: HandRecord[]): { metrics: LeakMetric[]; mistakes: { title: string; count: number }[]; graded: number; goodShare: number | null } {
  let hands = 0, vpip = 0, pfr = 0, sawFlop = 0, showdowns = 0, sdWins = 0;
  let aggr = 0, calls = 0, riverFaced = 0, riverCalls = 0;
  const mistakes = new Map<string, number>();
  let graded = 0, good = 0;

  for (const r of history) {
    hands++;
    if (r.heroVPIP) vpip++;
    if (r.heroPFR) pfr++;
    const flopAt = r.events.findIndex((e) => e.t === 'street');
    const foldAt = r.events.findIndex((e) => e.t === 'action' && e.id === HERO_ID && e.type === 'fold');
    if (flopAt >= 0 && (foldAt < 0 || foldAt > flopAt)) sawFlop++;
    if (r.heroSawShowdown) {
      showdowns++;
      if (r.heroWon) sdWins++;
    }
    let street = 'preflop';
    for (const e of r.events) {
      if (e.t === 'street') street = e.street;
      if (e.t !== 'action' || e.id !== HERO_ID || street === 'preflop') continue;
      if (e.type === 'bet' || e.type === 'raise') aggr++;
      if (e.type === 'call') calls++;
      if (street === 'river' && (e.type === 'call' || e.type === 'fold' || e.type === 'raise')) {
        riverFaced++;
        if (e.type === 'call') riverCalls++;
      }
    }
    for (const g of r.decisions ?? []) {
      graded++;
      if (g.verdict === 'good' || g.verdict === 'ok') good++;
      if (g.verdict === 'mistake') mistakes.set(`${g.street === 'preflop' ? 'Preflop' : 'Postflop'}: ${g.title}`, (mistakes.get(`${g.street === 'preflop' ? 'Preflop' : 'Postflop'}: ${g.title}`) ?? 0) + 1);
    }
  }
  const ratio = (a: number, b: number) => (b ? a / b : null);
  const m = (key: string, label: string, value: number | null, target: [number, number], sample: number, min: number, tips: { low: string; high: string; good: string }, term?: string, format: 'pct' | 'num' = 'pct'): LeakMetric => {
    const st = status(value, target, sample, min);
    return { key, label, term, value, target, format, status: st, sample, tip: st === 'na' ? `Needs about ${min} samples (have ${sample}).` : `${sample < min ? 'Early read: ' : ''}${st === 'good' ? tips.good : st === 'low' ? tips.low : tips.high}` };
  };
  const metrics: LeakMetric[] = [
    m('vpip', 'Hands played (VPIP)', ratio(vpip, hands), [0.2, 0.3], hands, 20, {
      high: 'You play too many hands. Fold more preflop: use the opening charts, especially from early seats.',
      low: 'You play very few hands. Open wider from the cutoff and button.',
      good: 'Healthy hand selection.',
    }, 'VPIP'),
    m('pfr', 'Preflop raise (PFR)', ratio(pfr, hands), [0.15, 0.24], hands, 20, {
      high: 'Lots of raising; make sure your raises follow the charts.',
      low: 'You raise too rarely. When you play a hand, raise it instead of calling or limping.',
      good: 'Good raising frequency.',
    }, 'PFR'),
    m('gap', 'VPIP minus PFR', vpip && hands ? (vpip - pfr) / hands : null, [0, 0.08], hands, 20, {
      high: 'Big gap: you call a lot preflop. Calling is the weakest way to play a hand; raise or fold.',
      low: '',
      good: 'You raise most hands you play. Good.',
    }),
    m('af', 'Aggression after the flop', calls ? aggr / calls : aggr > 0 ? 9 : null, [1.5, 4], aggr + calls, 15, {
      high: 'Very aggressive. Make sure your bets have a reason (value or a real chance they fold).',
      low: 'Passive: you call far more than you bet. Bet your strong hands and draws instead of only calling.',
      good: 'Balanced aggression.',
    }, undefined, 'num'),
    m('wtsd', 'Went to showdown', ratio(showdowns, sawFlop), [0.24, 0.33], sawFlop, 15, {
      high: 'You go to showdown too often, so you are calling down with hands that lose. Fold more on the turn and river.',
      low: 'You rarely reach showdown. You may be folding too often to bets.',
      good: 'Healthy showdown rate.',
    }, 'Showdown'),
    m('wsd', 'Won at showdown', ratio(sdWins, showdowns), [0.48, 1], showdowns, 8, {
      low: 'You lose most showdowns: you are calling with second-best hands. Ask "what do they bet here that I beat?"',
      high: '',
      good: 'You win your showdowns: your calls are well chosen.',
    }),
    m('rivercall', 'Call a river bet', ratio(riverCalls, riverFaced), [0.3, 0.5], riverFaced, 8, {
      high: 'You call river bets too often. Most players under-bluff the river, so big river bets are usually strong.',
      low: 'You fold the river a lot. Fine against tight players; call more against maniacs.',
      good: 'Reasonable river defense.',
    }),
  ];
  return {
    metrics,
    mistakes: [...mistakes.entries()].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count).slice(0, 5),
    graded,
    goodShare: graded ? good / graded : null,
  };
}
