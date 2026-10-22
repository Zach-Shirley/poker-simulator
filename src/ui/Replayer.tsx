import { useEffect, useMemo, useState } from 'react';
import type { Personality } from '../bots/bot';
import { buildReplay, type Replay, type ReplayStep } from '../coach/replay';
import type { HandRecord } from '../host/history';
import { HERO_ID, type Snapshot, type TablePlayer } from '../host/table';
import type { Preferences } from '../host/settings';
import { GradeCard } from './Coach';
import { Table } from './Table';
import { chips, describeEvents } from './format';

type Pick = 'fold' | 'call' | 'raise';
const PICK_LABEL: Record<Pick, string> = { fold: 'Fold', call: 'Check / call', raise: 'Bet / raise' };

function pickOf(text: string): Pick {
  if (text.includes('fold')) return 'fold';
  if (text.includes('check') || text.includes('call')) return 'call';
  return 'raise';
}

/** A table snapshot the normal table component can draw for one replay step. */
export function replaySnap(replay: Replay, step: ReplayStep, prefs: Preferences): Snapshot {
  const players: TablePlayer[] = replay.order.map((p, seat) => ({
    id: p.id, name: p.isHero ? 'You' : p.name, seat,
    stack: step.view.players.find((q) => q.id === p.id)!.stack,
    isHuman: p.isHero,
    personality: p.style ? ({ style: p.style } as Personality) : null,
    busted: false, finish: null,
  }));
  return { settings: { seats: players.length, difficulty: 'medium' }, prefs, players, view: step.view, thinkingId: null } as unknown as Snapshot;
}

/** Step through a finished hand on the table, with the coach's notes on your decisions. */
export function Replayer({ record, prefs, onClose }: { record: HandRecord; prefs: Preferences; onClose: () => void }) {
  const [reveal, setReveal] = useState(false);
  const replay = useMemo(() => buildReplay(record, HERO_ID, reveal), [record, reveal]);
  const [i, setI] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [quiz, setQuiz] = useState(false);
  // Quiz answers by step index: what you would do now.
  const [picks, setPicks] = useState<Record<number, Pick>>({});
  const steps = replay.steps;
  const step = steps[Math.min(i, steps.length - 1)];
  const nextStep = steps[i + 1];
  const waitingForPick = quiz && step.nextIsHero && picks[i + 1] === undefined;
  const hasTrainingCards = record.players.some((p) => p.revealedByTraining);

  const go = (k: number) => {
    const target = Math.max(0, Math.min(steps.length - 1, k));
    // In quiz mode, stop before each of your decisions until you answer.
    if (quiz && target > i) {
      for (let j = i; j < target; j++) if (steps[j].nextIsHero && picks[j + 1] === undefined) return setI(j);
    }
    setI(target);
  };

  useEffect(() => {
    if (!playing) return;
    if (i >= steps.length - 1 || waitingForPick) { setPlaying(false); return; }
    const t = setTimeout(() => go(i + 1), 900 * prefs.speed);
    return () => clearTimeout(t);
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') { e.preventDefault(); go(i + 1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
      else if (e.key === 'Home') setI(0);
      else if (e.key === 'End') go(steps.length - 1);
      else if (e.key === ' ') { e.preventDefault(); setPlaying((p) => !p); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const snap = useMemo(() => replaySnap(replay, step, prefs), [replay, step, prefs]);

  const lines = describeEvents(record.events, (id) => (id === HERO_ID ? 'You' : record.players.find((p) => p.id === id)?.name ?? id));
  const decision = step.heroDecision;
  const myPick = picks[i];

  return (
    <div className="trainer-back">
      <div className="trainer replayer">
        <header className="trainer-head">
          <h2>Replay · hand #{record.handNumber}</h2>
          <span className="muted small">
            {record.mode === 'cash' ? 'Cash' : 'Sit-and-go'} · {chips(record.smallBlind)}/{chips(record.bigBlind)} · {record.heroNet > 0 ? '+' : ''}{chips(record.heroNet)}
          </span>
          <button className="icon-btn" onClick={onClose}>Close</button>
        </header>
        <div className="rp-main">
          <div className="rp-left">
            <div className="rp-table">
              <Table snap={snap} />
            </div>
            <div className="rp-controls">
              <button className="icon-btn" onClick={() => setI(0)} title="Start (Home)">⏮</button>
              <button className="icon-btn" onClick={() => setI((x) => Math.max(0, x - 1))} title="Back (←)">◀</button>
              <button className="btn primary rp-play" onClick={() => setPlaying((p) => !p)} disabled={waitingForPick}>{playing ? 'Pause' : 'Play'}</button>
              <button className="icon-btn" onClick={() => go(i + 1)} title="Next (→)" disabled={waitingForPick}>▶</button>
              <button className="icon-btn" onClick={() => go(steps.length - 1)} title="End (End)">⏭</button>
              <span className="muted small">Step {i + 1} / {steps.length}</span>
              <label className="toggle rp-toggle">
                <input type="checkbox" checked={quiz} onChange={(e) => { setQuiz(e.target.checked); setPicks({}); }} />
                <span>Quiz me before my decisions</span>
              </label>
              {hasTrainingCards && (
                <label className="toggle rp-toggle">
                  <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
                  <span>Show bot cards</span>
                </label>
              )}
            </div>
            <div className="rp-note">
              {waitingForPick ? (
                <div className="rp-quiz">
                  <b>Your turn. What do you do here?</b>
                  <div className="rp-quiz-btns">
                    {(['fold', 'call', 'raise'] as Pick[]).map((p) => (
                      <button key={p} className={`btn ${p === 'fold' ? 'fold' : p === 'call' ? 'call' : 'raise'}`} onClick={() => { setPicks((x) => ({ ...x, [i + 1]: p })); setI(i + 1); }}>
                        {PICK_LABEL[p]}
                      </button>
                    ))}
                  </div>
                </div>
              ) : decision ? (
                <>
                  <div className="rp-did">
                    {decision.text}
                    {myPick && (
                      <span className={myPick === pickOf(decision.text) ? 'good' : 'muted'}>
                        {' '}· your quiz answer: {PICK_LABEL[myPick].toLowerCase()}
                      </span>
                    )}
                  </div>
                  {decision.grade ? <GradeCard g={decision.grade} /> : <p className="muted small">No coach grade for this decision (coach was off).</p>}
                </>
              ) : (
                <p className="muted small">
                  {nextStep?.heroDecision ? 'Next: your decision.' : i === steps.length - 1 ? 'End of hand.' : 'Use ▶ or the → key to step through the hand.'}
                </p>
              )}
            </div>
          </div>
          <div className="rp-log">
            {lines.map((l, k) => {
              const target = steps.findIndex((s) => s.eventIndex >= k);
              const past = k <= step.eventIndex;
              const current = past && (k > (steps[i - 1]?.eventIndex ?? -1));
              return (
                <button
                  key={k}
                  className={`log-line ${l.kind} ${l.id === HERO_ID ? 'me' : ''} ${past ? '' : 'future'} ${current ? 'current' : ''}`}
                  onClick={() => target >= 0 && go(target)}
                >
                  {past || !quiz ? l.text : '…'}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
