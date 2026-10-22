import { describe, expect, it } from 'vitest';
import { buildReplay } from '../src/coach/replay';
import { seededRandomInt } from '../src/engine/deck';
import { advanceStreet, applyAction, legalActions, startHand } from '../src/engine/hand';
import type { PlayerAction } from '../src/engine/types';
import { buildRecord } from '../src/host/history';
import { seats } from './helpers';

describe('hand replay', () => {
  it('rebuilds 2,000 random hands: chips add up at every step and end at the real stacks', () => {
    const r = seededRandomInt(77);
    for (let h = 0; h < 2000; h++) {
      const n = 2 + r(7);
      const st = seats(Array.from({ length: n }, () => 20 + r(1500)));
      st[0].id = 'hero';
      let s = startHand({ smallBlind: 5, bigBlind: 10, ante: 0 }, st, r(n), { rand: r });
      const start = Object.fromEntries(s.players.map((p) => [p.id, p.stack + p.total]));
      let heroActs = 0;
      while (s.phase !== 'complete') {
        if (s.phase === 'between-streets') { s = advanceStreet(s); continue; }
        const la = legalActions(s)!;
        const opts: PlayerAction[] = [];
        if (la.canCheck) opts.push({ type: 'check' });
        if (la.canCall) opts.push({ type: 'call' });
        if (la.canFold) opts.push({ type: 'fold' });
        if (la.canRaise) opts.push({ type: la.raiseKind, to: la.minRaiseTo });
        if (s.players[s.toAct!].id === 'hero') heroActs++;
        s = applyAction(s, opts[r(opts.length)]);
      }
      const rec = buildRecord(s, 'hero', start, 'cash', false);
      const rp = buildReplay(rec, 'hero', false);
      expect(rp.order[0].id).toBe('hero');
      expect(rp.steps.length).toBeGreaterThan(0);
      const total = Object.values(start).reduce((a, b) => a + b, 0);
      let boardLen = 0;
      for (const step of rp.steps) {
        const v = step.view;
        if (v.phase !== 'complete') expect(v.players.reduce((a, p) => a + p.stack + p.total, 0)).toBe(total);
        expect(v.board.length).toBeGreaterThanOrEqual(boardLen);
        boardLen = v.board.length;
        expect(v.players.every((p) => p.stack >= 0)).toBe(true);
        // Never shows an opponent's cards unless they were shown at the table.
        for (const p of v.players) if (p.id !== 'hero' && !p.shown) expect(p.hole.every((c) => c === null)).toBe(true);
      }
      const last = rp.steps[rp.steps.length - 1].view;
      expect(last.phase).toBe('complete');
      for (const p of rec.players) expect(last.players.find((q) => q.id === p.id)!.stack).toBe(p.endStack);
      expect(rp.steps.filter((x) => x.heroDecision).length).toBe(heroActs);
    }
  });
});
