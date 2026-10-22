import { useEffect, useState } from 'react';
import { decide, PERSONALITIES } from '../bots/bot';
import { secureRandomInt } from '../engine/deck';
import { advanceStreet, applyAction, startHand } from '../engine/hand';
import type { HandState } from '../engine/types';
import { viewFor } from '../engine/view';
import type { Preferences } from '../host/settings';
import type { Snapshot, TablePlayer } from '../host/table';
import { Table } from './Table';

const NAMES = ['Vera', 'Marco', 'Dex', 'Juno', 'Otis', 'Priya'];
const START = 1000;

/**
 * Bots playing real hands behind the home screen, as a living backdrop.
 * Runs its own engine loop: nothing is saved and no stats are touched.
 */
export function DemoTable({ prefs }: { prefs: Preferences }) {
  const [snap, setSnap] = useState<Snapshot | null>(null);

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const stacks = NAMES.map(() => START);
    let button = secureRandomInt(NAMES.length);
    let handNumber = 0;
    let s: HandState;

    const publish = () => {
      const players: TablePlayer[] = NAMES.map((name, seat) => ({
        id: `d${seat}`, name, seat, stack: s.players.find((p) => p.id === `d${seat}`)?.stack ?? stacks[seat],
        isHuman: false, personality: PERSONALITIES[seat % PERSONALITIES.length], busted: false, finish: null,
      }));
      setSnap({ settings: { seats: NAMES.length, difficulty: 'medium' }, prefs: { ...prefs, felt: prefs.felt }, players, view: viewFor(s, null), thinkingId: null } as unknown as Snapshot);
    };

    const deal = () => {
      // Keep the demo lively: anyone short gets topped back up.
      for (let i = 0; i < stacks.length; i++) if (stacks[i] < 200) stacks[i] = START;
      button = (button + 1) % NAMES.length;
      handNumber++;
      s = startHand({ smallBlind: 5, bigBlind: 10, ante: 0 }, NAMES.map((name, i) => ({ id: `d${i}`, name, seat: i, stack: stacks[i] })), button, { handNumber });
      publish();
      timer = setTimeout(step, 900);
    };

    const step = () => {
      if (!alive) return;
      if (s.phase === 'complete') {
        s.players.forEach((p, i) => (stacks[i] = p.stack));
        timer = setTimeout(deal, 3200);
        return;
      }
      if (s.phase === 'between-streets') s = advanceStreet(s);
      else {
        const actor = s.players[s.toAct!];
        const idx = Number(actor.id.slice(1));
        s = applyAction(s, decide({ view: viewFor(s, actor.id), personality: PERSONALITIES[idx % PERSONALITIES.length], difficulty: 'easy' }));
      }
      publish();
      timer = setTimeout(step, s.phase === 'complete' ? 400 : 700 + Math.random() * 600);
    };

    deal();
    if (reduce) clearTimeout(timer!); // a still table for reduced-motion users
    return () => {
      alive = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!snap) return null;
  return (
    <div className="demo-bg" aria-hidden="true" inert>
      <Table snap={snap} />
    </div>
  );
}
