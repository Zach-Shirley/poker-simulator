import { useEffect, useMemo, useState } from 'react';
import { choiceOf, LEARNED_AFTER, loadMistakes, recordAnswer, removeMistake, type Choice, type SavedMistake } from '../coach/mistakes';
import { buildReplay } from '../coach/replay';
import { HERO_ID } from '../host/table';
import type { Preferences } from '../host/settings';
import { GradeCard } from './Coach';
import { replaySnap, Replayer } from './Replayer';
import { Table } from './Table';
import { chips } from './format';

const LABEL: Record<Choice, string> = { fold: 'Fold', call: 'Check / call', raise: 'Bet / raise' };

/** Drill your saved mistakes: each one replays up to the decision and asks what you'd do now. */
export function MistakeReview({ prefs, onClose }: { prefs: Preferences; onClose: () => void }) {
  // Oldest first, so you work through them in order; snapshot at open so the queue doesn't shift mid-session.
  const [queue] = useState<SavedMistake[]>(() => loadMistakes().slice().reverse());
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState<Choice | null>(null);
  const [learned, setLearned] = useState(false);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [fullReplay, setFullReplay] = useState(false);
  const m = queue[idx];

  const scenario = useMemo(() => {
    if (!m) return null;
    const replay = buildReplay(m.record, HERO_ID, false);
    const grade = (m.record.decisions ?? [])[m.decisionIndex];
    const at = replay.steps.findIndex((s) => s.heroDecision?.grade === grade);
    if (at < 0) return null;
    const before = Math.max(0, at - 1);
    return { replay, grade, before, at };
  }, [m]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (fullReplay) return;
      if (e.key === 'Escape') onClose();
      if (!answer && scenario) {
        if (e.key === 'f') pick('fold');
        else if (e.key === 'c' || e.key === 'k') pick('call');
        else if (e.key === 'r' || e.key === 'b') pick('raise');
      } else if (answer && (e.key === ' ' || e.key === 'Enter' || e.key === 'n')) {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!queue.length) {
    return (
      <Shell onClose={onClose} title="Mistake review">
        <p className="muted">No saved mistakes yet. Play with the coach on and any decision it flags is saved here for review.</p>
      </Shell>
    );
  }
  if (!m) {
    return (
      <Shell onClose={onClose} title="Mistake review">
        <h3>Session done</h3>
        <p>You got <b>{score.right}</b> of <b>{score.total}</b> right. Mistakes answered correctly {LEARNED_AFTER} times are marked learned and removed.</p>
        <button className="btn primary" onClick={onClose}>Done</button>
      </Shell>
    );
  }
  if (!scenario) {
    // Old or unmatched record: skip it quietly.
    return (
      <Shell onClose={onClose} title="Mistake review">
        <p className="muted">This saved spot couldn't be rebuilt.</p>
        <button className="btn primary" onClick={() => { removeMistake(m.id); setIdx(idx + 1); }}>Skip and remove</button>
      </Shell>
    );
  }

  const { replay, grade, before, at } = scenario;
  const shownStep = replay.steps[answer ? at : before];
  const snap = replaySnap(replay, shownStep, prefs);
  const did = replay.steps[at].heroDecision!.text;
  const better = grade.better ? choiceOf(grade.better) : null;
  const facing = replay.steps[before].view;
  const me = facing.players.find((p) => p.id === HERO_ID)!;
  const toCall = Math.max(0, facing.currentBet - me.committed);

  function pick(c: Choice) {
    setAnswer(c);
    const right = better ? c === better : c !== choiceOf(did.split(' ')[1]?.replace(/ed$/, '') ?? '');
    setScore((s) => ({ right: s.right + (right ? 1 : 0), total: s.total + 1 }));
    setLearned(recordAnswer(m.id, right));
  }
  function next() {
    setAnswer(null);
    setLearned(false);
    setIdx(idx + 1);
  }
  const right = answer && better ? answer === better : null;

  return (
    <Shell onClose={onClose} title={`Mistake review · ${idx + 1} of ${queue.length}`}>
      <div className="mr-main">
        <div className="mr-table">
          <Table snap={snap} />
        </div>
        <div className="mr-side">
          <div className="mr-spot">
            <div className="muted small">
              Hand #{m.record.handNumber} · {grade.street} · {chips(m.record.smallBlind)}/{chips(m.record.bigBlind)} · saved {new Date(m.savedAt).toLocaleDateString()}
            </div>
            <div className="mr-q">
              You're <b>{me.position}</b>. Pot <b>{chips(facing.pot)}</b>
              {toCall > 0 ? <>, <b>{chips(toCall)}</b> to call.</> : ', no bet to you.'}
            </div>
          </div>
          {!answer ? (
            <>
              <b>What's the right play?</b>
              <div className="mr-btns">
                {(['fold', 'call', 'raise'] as Choice[]).map((c) => (
                  <button key={c} className={`btn ${c === 'fold' ? 'fold' : c === 'call' ? 'call' : 'raise'}`} onClick={() => pick(c)}>
                    {c === 'call' && toCall === 0 ? 'Check' : c === 'raise' && toCall === 0 ? 'Bet' : LABEL[c]} <kbd>{c === 'fold' ? 'F' : c === 'call' ? 'C' : 'R'}</kbd>
                  </button>
                ))}
              </div>
              <p className="muted small">Answer this spot correctly {LEARNED_AFTER} times to mark it learned ({m.correct} so far).</p>
            </>
          ) : (
            <>
              <div className={`mr-verdict ${right === null ? '' : right ? 'good' : 'bad'}`}>
                {right === null ? 'Compare with the coach below.' : right ? 'Right.' : `Not quite. The better play was ${LABEL[better!].toLowerCase()}.`}
                {learned && <span className="mr-learned"> Learned: removed from your list.</span>}
              </div>
              <div className="mr-did">In the hand: {did.toLowerCase().replace(/^you /, 'you ')}.</div>
              <GradeCard g={grade} />
              <div className="mr-btns">
                <button className="btn ghost" onClick={() => setFullReplay(true)}>Replay full hand</button>
                <button className="btn primary" onClick={next}>Next <kbd>Space</kbd></button>
              </div>
            </>
          )}
        </div>
      </div>
      {fullReplay && <Replayer record={m.record} prefs={prefs} onClose={() => setFullReplay(false)} />}
    </Shell>
  );
}

function Shell({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="trainer-back">
      <div className="trainer replayer">
        <header className="trainer-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose}>Close</button>
        </header>
        {children}
      </div>
    </div>
  );
}
