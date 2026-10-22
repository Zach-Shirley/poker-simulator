import { useCallback, useEffect, useMemo, useState } from 'react';
import { DRILL_HERO, makeDrill, type Drill } from '../coach/drill';
import { classOf } from '../coach/hands';
import { advise, BB_VS_LIMP, bluffsIn, gradePreflop, range, RFI, VS_3BET, VS_OPEN, type Grade } from '../coach/preflop';
import { loadJSON, saveJSON } from '../host/settings';
import { Card } from './Card';
import { GradeCard, RangeGrid } from './Coach';
import { Term } from './Term';

const KEY = 'poker.trainer.v1';

interface TrainerStats {
  answered: number;
  correct: number;
  best: number;
}

type Tab = 'drill' | 'charts';

export function Trainer({ onClose, fourColor }: { onClose: () => void; fourColor: boolean }) {
  const [tab, setTab] = useState<Tab>('drill');
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="trainer-back">
      <div className="trainer">
        <header className="trainer-head">
          <h2>Preflop trainer</h2>
          <nav className="seg">
            <button className={tab === 'drill' ? 'on' : ''} onClick={() => setTab('drill')}>Drill</button>
            <button className={tab === 'charts' ? 'on' : ''} onClick={() => setTab('charts')}>Charts</button>
          </nav>
          <button className="icon-btn" onClick={onClose}>Close</button>
        </header>
        {tab === 'drill' ? <DrillView fourColor={fourColor} /> : <Charts />}
      </div>
    </div>
  );
}

function DrillView({ fourColor }: { fourColor: boolean }) {
  const [seats, setSeats] = useState(6);
  const [drill, setDrill] = useState<Drill>(() => makeDrill(6));
  const [grade, setGrade] = useState<Grade | null>(null);
  const [stats, setStats] = useState<TrainerStats>(() => loadJSON(KEY, { answered: 0, correct: 0, best: 0 }));
  const [streak, setStreak] = useState(0);
  const [session, setSession] = useState({ answered: 0, correct: 0 });

  const next = useCallback((n = seats) => {
    setDrill(makeDrill(n));
    setGrade(null);
  }, [seats]);

  const { spot, hole, view } = drill;
  const h = classOf(hole[0], hole[1]);
  const advice = useMemo(() => advise(spot, h), [spot, h]);
  const canCheck = spot.isBB && spot.kind === 'limped';
  const callLabel = canCheck ? 'Check' : spot.kind === 'unopened' ? 'Limp' : 'Call';
  const raiseLabel = spot.kind === 'unopened' || spot.kind === 'limped' ? 'Raise' : spot.kind === 'vs-open' ? '3-bet' : '4-bet';

  const answer = (a: 'fold' | 'call' | 'raise') => {
    if (grade) return;
    const type = a === 'call' && canCheck ? 'check' : a;
    const g = gradePreflop(spot, hole, type, view.legal?.callAmount ?? 0);
    setGrade(g);
    const ok = g.verdict === 'good' || g.verdict === 'ok';
    const st = { answered: stats.answered + 1, correct: stats.correct + (ok ? 1 : 0), best: Math.max(stats.best, ok ? streak + 1 : 0) };
    setStats(st);
    saveJSON(KEY, st);
    setStreak(ok ? streak + 1 : 0);
    setSession((s) => ({ answered: s.answered + 1, correct: s.correct + (ok ? 1 : 0) }));
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (!grade) {
        if (k === 'f') answer('fold');
        else if (k === 'c' || k === 'k') answer('call');
        else if (k === 'r') answer('raise');
      } else if (k === ' ' || k === 'enter' || k === 'n') {
        e.preventDefault();
        next();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const me = view.players.find((p) => p.id === DRILL_HERO)!;
  // Seats in preflop action order, so you can read the story left to right.
  const n = view.players.length;
  const btn = view.players.findIndex((p) => p.id === view.buttonId);
  const bbIdx = n === 2 ? (btn + 1) % 2 : (btn + 2) % n;
  const order = Array.from({ length: n }, (_, k) => view.players[(bbIdx + 1 + k) % n]);
  const lastAct = (id: string) => {
    let label = '';
    for (const e of view.events) {
      if (e.t === 'post' && e.id === id) label = e.kind === 'sb' ? 'posts SB' : e.kind === 'bb' ? 'posts BB' : label;
      if (e.t === 'action' && e.id === id) label = e.type === 'fold' ? 'folds' : e.type === 'call' ? (e.to <= 10 ? 'limps' : `calls ${e.to}`) : e.type === 'check' ? 'checks' : `raises to ${e.to}`;
    }
    return label;
  };

  return (
    <div className="drill">
      <div className="drill-top">
        <div className="drill-score">
          <span>Session <b>{session.correct}/{session.answered}</b></span>
          <span>Streak <b>{streak}</b></span>
          <span className="muted">All time {stats.answered ? Math.round((stats.correct / stats.answered) * 100) : 0}% of {stats.answered} · best streak {stats.best}</span>
        </div>
        <label className="drill-seats">
          Table
          <select value={seats} onChange={(e) => { const v = Number(e.target.value); setSeats(v); next(v); }}>
            <option value={6}>6 seats</option>
            <option value={9}>9 seats</option>
            <option value={2}>Heads-up</option>
          </select>
        </label>
      </div>

      <div className="drill-story">
        {order.map((p) => {
          const isHero = p.id === DRILL_HERO;
          const label = isHero ? 'you' : lastAct(p.id) || 'to act';
          return (
            <div key={p.id} className={`ds-seat ${isHero ? 'me' : ''} ${label === 'folds' ? 'gone' : ''} ${label.startsWith('raises') ? 'agg' : ''}`}>
              <Term k={p.position} className="pos-badge">{p.position}</Term>
              <span>{label}</span>
            </div>
          );
        })}
      </div>

      <div className="drill-main">
        <div className="drill-hand">
          <div className="drill-cards">
            {hole.map((c) => <Card key={c} card={c} size="lg" fourColor={fourColor} className="deal-in" />)}
          </div>
          <div className="muted small">
            You're <b>{me.position}</b> · 100 <Term k="BB">big blinds</Term> deep · {spot.story}
          </div>
          {!grade ? (
            <div className="drill-buttons">
              <button className="btn fold" onClick={() => answer('fold')}>Fold <kbd>F</kbd></button>
              <button className="btn call" onClick={() => answer('call')}>{callLabel} <kbd>C</kbd></button>
              <button className="btn raise" onClick={() => answer('raise')}>{raiseLabel} <kbd>R</kbd></button>
            </div>
          ) : (
            <div className="drill-result">
              <GradeCard g={grade} />
              <button className="btn primary" onClick={() => next()}>Next hand <kbd>Space</kbd></button>
            </div>
          )}
        </div>
        <div className="drill-chart">
          {grade ? (
            <>
              <div className="chart-title">{advice.chart.title}</div>
              <RangeGrid raise={advice.chart.raise} call={advice.chart.call} bluff={advice.chart.bluff ?? (spot.kind === 'vs-open' || spot.kind === 'vs-3bet' ? bluffsIn(advice.chart.raise) : undefined)} highlight={h} />
            </>
          ) : (
            <div className="chart-hidden muted">The chart for this spot appears after you answer.</div>
          )}
        </div>
      </div>
    </div>
  );
}

const CHARTS: { group: string; items: { label: string; raise: string; call?: string; note?: string }[] }[] = [
  {
    group: 'Open-raise (folded to you)',
    items: [
      { label: 'UTG · 9 seats', raise: RFI.b7 },
      { label: 'UTG · 6 seats', raise: RFI.b5 },
      { label: 'Hijack', raise: RFI.b4 },
      { label: 'Cutoff', raise: RFI.b3 },
      { label: 'Button', raise: RFI.b2 },
      { label: 'Small blind', raise: RFI.sb },
      { label: 'Heads-up button', raise: RFI.hu },
    ],
  },
  {
    group: 'Facing a raise',
    items: [
      { label: 'vs early raise', raise: VS_OPEN.early.raise, call: VS_OPEN.early.call },
      { label: 'vs late raise', raise: VS_OPEN.late.raise, call: VS_OPEN.late.call },
      { label: 'Big blind vs early', raise: VS_OPEN.bbEarly.raise, call: VS_OPEN.bbEarly.call },
      { label: 'Big blind vs late', raise: VS_OPEN.bbLate.raise, call: VS_OPEN.bbLate.call },
    ],
  },
  {
    group: 'Other spots',
    items: [
      { label: 'You opened, facing a 3-bet', raise: VS_3BET.raise, call: VS_3BET.call },
      { label: 'Big blind vs limpers', raise: BB_VS_LIMP, note: 'Everything else checks.' },
    ],
  },
];

function Charts() {
  const [sel, setSel] = useState(CHARTS[0].items[4]);
  return (
    <div className="charts">
      <div className="chart-list">
        {CHARTS.map((g) => (
          <div key={g.group}>
            <div className="chart-group">{g.group}</div>
            {g.items.map((it) => (
              <button key={it.label} className={`chart-item ${sel === it ? 'on' : ''}`} onClick={() => setSel(it)}>
                {it.label}
              </button>
            ))}
          </div>
        ))}
        <p className="muted small">
          Striped cells are bluff re-raises: small suited aces block the opponent's best hands and can still make straights or the nut flush. Mixing them with folds is fine.
        </p>
        <p className="muted small">
          Simplified charts for 100 big blinds, written for learning, not solver output. With 15 big blinds or less the coach switches to shove-or-fold.
        </p>
      </div>
      <div className="chart-view">
        <div className="chart-title">{sel.label}</div>
        <RangeGrid raise={range(sel.raise)} call={sel.call ? range(sel.call) : new Set()} bluff={sel.call ? bluffsIn(range(sel.raise)) : undefined} legend={sel.note ? <span className="muted">{sel.note}</span> : undefined} />
        <p className="muted small">Top-right triangle: suited hands. Bottom-left: offsuit. Diagonal: pairs.</p>
      </div>
    </div>
  );
}
