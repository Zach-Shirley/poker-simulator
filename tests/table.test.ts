import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HERO_ID, LocalTable, type Snapshot } from '../src/host/table';
import { DEFAULT_SETTINGS, sngBlinds } from '../src/host/settings';

// Run the table host with fake timers; you (the hero) always check or call.
function drive(table: LocalTable, until: (s: Snapshot) => boolean, maxSteps = 200000, foldFirst = false) {
  for (let i = 0; i < maxSteps; i++) {
    const s = table.getSnapshot();
    if (until(s)) return s;
    if (s.view?.legal) {
      const la = s.view.legal;
      table.act(la.canCheck ? { type: 'check' } : foldFirst && la.canFold ? { type: 'fold' } : { type: 'call' });
    } else if (s.status === 'hand-over') {
      table.nextHand();
    } else if (s.status === 'need-rebuy') {
      table.rebuy();
    } else {
      vi.advanceTimersByTime(2000);
    }
  }
  throw new Error('did not reach condition');
}

const totalChips = (s: Snapshot) => s.players.reduce((a, p) => a + p.stack, 0);

describe('LocalTable resume', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) });
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('a refresh mid-hand resumes the same hand, cards and pot, and finishes it once', () => {
    const settings = { ...DEFAULT_SETTINGS, seats: 6 };
    const a = new LocalTable(settings);
    a.setPrefs({ speed: 0.25, autoDeal: false });
    a.begin();
    // Stop on your turn after the flop.
    const before = drive(a, (s) => !!s.view?.legal && s.view.board.length >= 3);
    a.destroy();
    const played = before.stats.handsPlayed;
    const b = new LocalTable(settings, { resume: true });
    const after = b.getSnapshot();
    expect(after.status).toBe('playing');
    expect(after.view).toEqual(before.view);
    b.begin();
    const hand = before.view!.handNumber;
    const done = drive(b, (s) => s.status !== 'playing');
    expect(done.view!.handNumber).toBe(hand);
    expect(done.stats.handsPlayed).toBe(played + 1);
    expect(done.lastRecord!.handNumber).toBe(hand);
    expect(done.lastRecord!.players.reduce((t, p) => t + p.endStack - p.startStack, 0)).toBe(0);
    b.destroy();
    // Finished: the next resume deals a new hand rather than replaying this one.
    const c = new LocalTable(settings, { resume: true });
    expect(c.getSnapshot().status).not.toBe('playing');
    c.destroy();
  });
});

describe('LocalTable host', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('cash game: plays 60 hands, button moves one seat each hand, chips stay consistent', () => {
    const t = new LocalTable({ ...DEFAULT_SETTINGS, seats: 6, startingStack: 1000 });
    t.setPrefs({ speed: 0.25, autoDeal: false });
    t.nextHand();
    const buttons: number[] = [];
    let lastHand = 0;
    let rebuys = 0;
    let prevTotal = 6000;
    drive(t, (s) => {
      if (s.status === 'need-rebuy') rebuys++;
      if (s.view && s.view.handNumber !== lastHand && s.status === 'playing') {
        lastHand = s.view.handNumber;
        buttons.push(s.players.find((p) => p.id === s.view!.buttonId)!.seat);
      }
      if (s.status === 'hand-over' && s.lastRecord) {
        // Chips change only through rebuys (bots auto-rebuy at zero).
        const total = totalChips(s);
        expect(total).toBeGreaterThanOrEqual(prevTotal);
        expect((total - prevTotal) % 1000).toBe(0);
        prevTotal = total;
      }
      return (s.view?.handNumber ?? 0) >= 60 && s.status !== 'playing';
    });
    for (let i = 1; i < buttons.length; i++) expect(buttons[i]).toBe((buttons[i - 1] + 1) % 6);
    const snap = t.getSnapshot();
    expect(snap.history.length).toBeGreaterThan(0);
    expect(snap.stats.handsPlayed).toBeGreaterThanOrEqual(60);
    t.destroy();
  });

  it('sit-and-go runs to completion with unique finishing places and rising blinds', () => {
    const t = new LocalTable({ ...DEFAULT_SETTINGS, mode: 'sng', seats: 4, startingStack: 300, handsPerLevel: 3 });
    t.setPrefs({ speed: 0.25, autoDeal: false });
    t.nextHand();
    const seenBlinds = new Set<number>();
    const s = drive(t, (s) => {
      if (s.view) seenBlinds.add(s.view.config.bigBlind);
      if (s.status !== 'playing') expect(totalChips(s)).toBe(1200);
      return s.status === 'sng-over';
    }, 200000, true); // folding keeps you alive long enough for the blinds to rise
    expect(s.sngResult).not.toBeNull();
    const places = s.players.filter((p) => p.finish !== null).map((p) => p.finish!);
    expect(new Set(places).size).toBe(places.length);
    for (const pl of places) expect(pl).toBeGreaterThanOrEqual(1);
    if (s.sngResult!.place === 1) {
      expect(s.players.filter((p) => !p.busted).map((p) => p.id)).toEqual([HERO_ID]);
    }
    expect(seenBlinds.size).toBeGreaterThan(1);
    t.destroy();
  });

  it('blind schedule increases monotonically', () => {
    let prev = 0;
    for (let l = 0; l < 20; l++) {
      const { sb, bb } = sngBlinds(l, 5, 10);
      expect(bb).toBeGreaterThanOrEqual(prev);
      expect(bb).toBeGreaterThan(sb);
      prev = bb;
    }
  });

  it('heads-up cash game works and alternates the button', () => {
    const t = new LocalTable({ ...DEFAULT_SETTINGS, seats: 2 });
    t.setPrefs({ speed: 0.25, autoDeal: false });
    t.nextHand();
    const btn: string[] = [];
    let last = 0;
    drive(t, (s) => {
      if (s.view && s.view.handNumber !== last) {
        last = s.view.handNumber;
        btn.push(s.view.buttonId);
        // Heads-up: button is the small blind.
        const b = s.view.players.find((p) => p.id === s.view!.buttonId)!;
        expect(b.position).toBe('BTN/SB');
      }
      return last >= 20 && s.status !== 'playing';
    });
    for (let i = 1; i < btn.length; i++) expect(btn[i]).not.toBe(btn[i - 1]);
    t.destroy();
  });
});
