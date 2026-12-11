import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Card as CardT } from '../engine/cards';
import { describeHand, evaluate } from '../engine/evaluator';
import { estimateEquity } from '../bots/equity';
import { potForCall } from '../engine/view';
import { usePhone } from './usePhone';
import { rangeEquity, RANGE_ITERATIONS } from '../coach/review';
import { HERO_ID, LocalTable, hasSavedSession, type Snapshot } from '../host/table';
import { DEFAULT_PREFS, DEFAULT_SETTINGS, loadJSON, saveJSON, type GameSettings, type Preferences } from '../host/settings';
import { ActionBar } from './ActionBar';
import { NumberField } from './NumberField';
import { CoachStrip, ReviewModal } from './Coach';
import { Trainer } from './Trainer';
import { MistakeReview } from './MistakeReview';
import { DemoTable } from './DemoTable';
import { backfillFromHistory, loadMistakes } from '../coach/mistakes';
import { Replayer } from './Replayer';
import type { HandRecord } from '../host/history';
import { SidePanel } from './SidePanel';
import { Table, ordinal } from './Table';
import { GlossaryProvider, HelpQ, Term } from './Term';
import { chips } from './format';
import { setSoundEnabled, sfx } from './sound';

const SETTINGS_KEY = 'poker.settings.v1';

export function App() {
  const [table, setTable] = useState<LocalTable | null>(null);
  const [trainer, setTrainer] = useState(false);
  const [mistakes, setMistakes] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadJSON(SETTINGS_KEY, DEFAULT_SETTINGS));
  const [canResume, setCanResume] = useState(hasSavedSession);

  const start = (resume: boolean) => {
    table?.destroy();
    if (!resume) LocalTable.clearSession();
    saveJSON(SETTINGS_KEY, settings);
    const t = new LocalTable(settings, { resume });
    setTable(t);
    t.begin();
  };

  return (
    <GlossaryProvider>
      {table ? (
        <Game
          table={table}
          onQuit={() => {
            table.destroy();
            setTable(null);
            setCanResume(hasSavedSession());
          }}
          onRestart={() => start(false)}
        />
      ) : (
        <Setup settings={settings} onChange={setSettings} canResume={canResume} onStart={start} onTrainer={() => setTrainer(true)} onMistakes={() => setMistakes(true)} />
      )}
      {mistakes && !table && <MistakeReview prefs={loadJSON('poker.prefs.v1', DEFAULT_PREFS)} onClose={() => setMistakes(false)} />}
      {trainer && !table && <Trainer onClose={() => setTrainer(false)} fourColor={loadJSON('poker.prefs.v1', { fourColor: false }).fourColor} />}
    </GlossaryProvider>
  );
}

function Setup({ settings: s, onChange, canResume, onStart, onTrainer, onMistakes }: {
  settings: GameSettings; onChange: (s: GameSettings) => void; canResume: boolean; onStart: (resume: boolean) => void; onTrainer: () => void; onMistakes: () => void;
}) {
  const phone = usePhone();
  const mistakeCount = useMemo(() => { backfillFromHistory(); return loadMistakes().length; }, []);
  const set = <K extends keyof GameSettings>(k: K, v: GameSettings[K]) => onChange({ ...s, [k]: v });
  return (
    <div className="setup">
      {!phone && <DemoTable prefs={loadJSON('poker.prefs.v1', DEFAULT_PREFS)} />}
      <div className="setup-card">
        <h1>
          <span className="suit-mark">♠</span> Poker Simulator
        </h1>
        <p className="tag">
          <Term k="No-Limit">No-Limit</Term> Texas Hold'em against bots. Play chips only.
        </p>
        <div className="mode-pick">
          {(['cash', 'sng'] as const).map((m) => (
            <button key={m} className={`mode ${s.mode === m ? 'on' : ''}`} onClick={() => set('mode', m)}>
              <b>{m === 'cash' ? 'Cash game' : 'Sit-and-go'}</b>
              <span>{m === 'cash' ? 'Fixed blinds, rebuy any time you bust.' : 'Blinds rise every few hands. Last one standing wins.'}</span>
            </button>
          ))}
        </div>
        <div className="form-grid">
          <label>
            Your name
            <input value={s.playerName} maxLength={14} onChange={(e) => set('playerName', e.target.value)} />
          </label>
          <label>
            Seats (incl. you)
            <select value={s.seats} onChange={(e) => set('seats', Number(e.target.value))}>
              {[2, 3, 4, 5, 6, 7, 8, 9].map((n) => <option key={n} value={n}>{n}{n === 2 ? ' (heads-up)' : n === 6 ? ' (6-max)' : n === 9 ? ' (full ring)' : ''}</option>)}
            </select>
          </label>
          <label>
            Bot difficulty
            <select value={s.difficulty} onChange={(e) => set('difficulty', e.target.value as GameSettings['difficulty'])}>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </label>
          <label>
            Starting stack
            <NumberField min={20} step={100} value={s.startingStack} onCommit={(n) => set('startingStack', n)} />
          </label>
          <label>
            <span>Blinds {s.mode === 'sng' ? '(starting)' : ''}</span>
            <span className="blinds-in">
              <NumberField min={1} value={s.smallBlind} onCommit={(sb) => onChange({ ...s, smallBlind: sb, bigBlind: sb * 2 })} />
              <span>/</span>
              <NumberField min={Math.max(2, s.smallBlind)} value={s.bigBlind} onCommit={(n) => set('bigBlind', n)} />
            </span>
          </label>
          {s.mode === 'sng' && (
            <label>
              Hands per blind level
              <NumberField min={3} max={50} value={s.handsPerLevel} onCommit={(n) => set('handsPerLevel', n)} />
            </label>
          )}
        </div>
        <p className="muted small">
          {chips(s.startingStack)} chips = {Math.round(s.startingStack / s.bigBlind)} <Term k="BB">big blinds</Term>.
        </p>
        <div className="setup-actions">
          <button className="btn ghost" onClick={onTrainer}>Preflop trainer</button>
          <button className={`btn ghost ${mistakeCount ? 'warn' : ''}`} onClick={onMistakes}>Review mistakes{mistakeCount ? ` (${mistakeCount})` : ''}</button>
          <span style={{ flex: 1 }} />
          {canResume && <button className="btn ghost" onClick={() => onStart(true)}>Resume table</button>}
          <button className="btn primary" onClick={() => onStart(false)}>Deal me in</button>
        </div>
      </div>
    </div>
  );
}

function Game({ table, onQuit, onRestart }: { table: LocalTable; onQuit: () => void; onRestart: () => void }) {
  const snap = useSyncExternalStore((cb) => table.subscribe(cb), table.getSnapshot);
  const [showSettings, setShowSettings] = useState(false);
  const [showTrainer, setShowTrainer] = useState(false);
  const [review, setReview] = useState(false);
  const [replay, setReplay] = useState<HandRecord | null>(null);
  const openReplay = (r: HandRecord) => { table.holdAutoDeal(); setReview(false); setReplay(r); };
  useSounds(snap);
  useEffect(() => setSoundEnabled(snap.prefs.sound), [snap.prefs.sound]);

  // N / Enter deals the next hand when it's over.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.trainer-back, .modal-back')) return;
      if (e.repeat) return;
      if (snap.status === 'hand-over' && (e.key === 'n' || e.key === 'N' || (e.key === 'Enter' && !(e.target instanceof HTMLInputElement)))) table.nextHand();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [snap.status, table]);

  const view = snap.view;
  const heroTurn = !!view?.legal;
  const { settings: st } = snap;

  return (
    <div className={`game felt-${snap.prefs.felt}`}>
      <header className="topbar">
        <div className="brand"><span className="suit-mark">♠</span> Poker Simulator</div>
        <div className="tb-info">
          <span>{st.mode === 'cash' ? 'Cash game' : 'Sit-and-go'}</span>
          <span>Blinds <b>{chips(snap.blinds.sb)}/{chips(snap.blinds.bb)}</b></span>
          {st.mode === 'sng' && <span>Level {snap.level + 1} · next in {snap.handsUntilLevel}</span>}
          {view && <span>Hand #{view.handNumber}</span>}
          <span className="diff">Bots: {st.difficulty}</span>
        </div>
        <div className="tb-actions">
          <div className="eye-group">
            <EyeToggle label="Styles" title="Show or hide bot play styles" on={snap.prefs.showStyles} onClick={() => table.setPrefs({ showStyles: !snap.prefs.showStyles })} />
            <EyeToggle
              label="Coach"
              title="Show or hide live coach notes (hidden still grades for your review)"
              on={snap.prefs.coach === 'live'}
              onClick={() => table.setPrefs({ coach: snap.prefs.coach === 'live' ? 'review' : 'live' })}
            />
            <EyeToggle label="Equity" title="Show or hide the equity hint" on={snap.prefs.hints} onClick={() => table.setPrefs({ hints: !snap.prefs.hints })} />
          </div>
          <button className="icon-btn" onClick={() => { table.holdAutoDeal(); setShowTrainer(true); }}>Trainer</button>
          <button className="icon-btn" onClick={() => setShowSettings(true)}>Settings</button>
          <button className="icon-btn" onClick={onQuit}>Leave<span className="wide-only"> table</span></button>
        </div>
      </header>

      <main className="main">
        <section className="play">
          <Table snap={snap} />
          <div className="controls">
            {snap.prefs.coach === 'live' && <CoachStrip grades={snap.grades} />}
            <div className="control-row">
              {snap.prefs.hints && view && <HintPanel snap={snap} />}
              {heroTurn ? (
                <ActionBar view={view!} onAct={(a) => table.act(a)} />
              ) : (
                <StatusBar snap={snap} table={table} onRestart={onRestart} onReview={() => { table.holdAutoDeal(); setReview(true); }} onReplay={() => snap.lastRecord && openReplay(snap.lastRecord)} />
              )}
            </div>
          </div>
        </section>
        <SidePanel snap={snap} onReview={() => table.holdAutoDeal()} onReplay={openReplay} />
      </main>

      {review && snap.lastRecord && <ReviewModal record={snap.lastRecord} onClose={() => setReview(false)} onReplay={() => openReplay(snap.lastRecord!)} />}
      {replay && <Replayer record={replay} prefs={snap.prefs} onClose={() => setReplay(null)} />}
      {showTrainer && <Trainer onClose={() => setShowTrainer(false)} fourColor={snap.prefs.fourColor} />}
      {showSettings && <SettingsModal prefs={snap.prefs} onChange={(p) => table.setPrefs(p)} onClose={() => setShowSettings(false)} />}
    </div>
  );
}

function EyeToggle({ label, title, on, onClick }: { label: string; title: string; on: boolean; onClick: () => void }) {
  return (
    <button className={`icon-btn eye-btn ${on ? 'on' : 'off'}`} title={title} aria-pressed={on} onClick={onClick}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" />
        <circle cx="12" cy="12" r="3" />
        {!on && <path d="M3 3l18 18" />}
      </svg>
      <span>{label}</span>
    </button>
  );
}

function StatusBar({ snap, table, onRestart, onReview, onReplay }: { snap: Snapshot; table: LocalTable; onRestart: () => void; onReview: () => void; onReplay: () => void }) {
  const [, force] = useState(0);
  useEffect(() => {
    if (!snap.autoDealAt) return;
    const t = setInterval(() => force((x) => x + 1), 250);
    return () => clearInterval(t);
  }, [snap.autoDealAt]);
  const view = snap.view;
  const heroIn = view?.players.find((p) => p.id === HERO_ID);
  const decisions = snap.lastRecord?.decisions ?? [];
  const mistakes = decisions.filter((d) => d.verdict === 'mistake' || d.verdict === 'minor').length;
  const reviewBtn = (
    <>
      {snap.lastRecord && <button className="btn ghost" onClick={onReplay}>Replay</button>}
      {snap.prefs.coach !== 'off' && decisions.length > 0 && (
        <button className={`btn ghost ${mistakes ? 'warn' : ''}`} onClick={onReview}>
          Review hand{mistakes ? ` · ${mistakes} to fix` : ' · all good'}
        </button>
      )}
    </>
  );

  if (snap.status === 'need-rebuy') {
    return (
      <div className="status-bar alert">
        <span>You're out of chips.</span>
        {reviewBtn}
        <button className="btn primary" onClick={() => table.rebuy()}>Rebuy {chips(snap.settings.startingStack)}</button>
      </div>
    );
  }
  if (snap.status === 'sng-over' && snap.sngResult) {
    const { place, of } = snap.sngResult;
    return (
      <div className={`status-bar ${place === 1 ? 'win' : 'alert'}`}>
        <span>{place === 1 ? `You won the sit-and-go! 1st of ${of}.` : `You finished ${ordinal(place)} of ${of}.`}</span>
        {reviewBtn}
        <button className="btn primary" onClick={onRestart}>New sit-and-go</button>
      </div>
    );
  }
  if (snap.status === 'hand-over') {
    const secs = snap.autoDealAt ? Math.max(0, Math.ceil((snap.autoDealAt - Date.now()) / 1000)) : null;
    return (
      <div className="status-bar">
        <span className="muted">{secs !== null ? `Next hand in ${secs}s` : 'Hand over'}</span>
        {reviewBtn}
        {snap.autoDealAt && <button className="btn ghost" onClick={() => table.holdAutoDeal()}>Pause</button>}
        <button className="btn primary" onClick={() => table.nextHand()}>Deal next hand <kbd>N</kbd></button>
      </div>
    );
  }
  const actor = view?.players.find((p) => p.id === view.toActId);
  return (
    <div className="status-bar">
      <span className="muted">
        {heroIn?.folded ? 'You folded. ' : ''}
        {view?.runout ? 'All-in: running the board out…' : actor ? `${actor.name} is thinking…` : 'Dealing…'}
      </span>
    </div>
  );
}

const RANK_WORD = '23456789TJQKA';
function classLabel(hole: CardT[]): string {
  const r = hole.map((c) => (c >> 2) + 2).sort((a, b) => b - a);
  const ch = (x: number) => (x === 10 ? '10' : RANK_WORD[x - 2]);
  if (r[0] === r[1]) return `Pocket ${ch(r[0])}s`;
  return `${ch(r[0])}-${ch(r[1])} ${(hole[0] & 3) === (hole[1] & 3) ? 'suited' : 'offsuit'}`;
}

function HintPanel({ snap }: { snap: Snapshot }) {
  const view = snap.view!;
  const me = view.players.find((p) => p.id === HERO_ID);
  const hole = me && !me.folded && me.hole.every((c) => c !== null) ? (me.hole as CardT[]) : null;
  const opponents = view.players.filter((p) => p.id !== HERO_ID && !p.folded).length;
  // Exact on your turn; while others act, only refresh when a card lands or someone folds.
  const key = hole ? `${view.handNumber}|${hole.join()}|${view.board.join()}|${view.legal ? view.events.length : `w${opponents}`}` : '';
  // Same calculation, iterations and random seed as the coach, so the numbers always match.
  const eq = useMemo(() => {
    if (!hole || opponents === 0) return null;
    const styles = Object.fromEntries(snap.players.map((p) => [p.id, p.personality?.style]));
    return {
      range: rangeEquity(view, HERO_ID, styles).equity,
      random: estimateEquity(hole, view.board, opponents, RANGE_ITERATIONS).equity,
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!hole || !eq) return null;
  const made = view.board.length >= 3 ? describeHand(evaluate([...hole, ...view.board])).split(' (')[0] : null;
  const la = view.legal;
  const need = la?.canCall ? la.callAmount / (potForCall(view, HERO_ID) + la.callAmount) : null;
  const pct = Math.round(eq.range * 100);
  // A "fair share" line: with N opponents an average hand wins 1/(N+1) of the time.
  const fair = 1 / (opponents + 1);
  return (
    // Once the hand is decided the odds mean nothing; keep only the hand name.
    <div className={`hint ${view.phase === 'complete' ? 'over' : ''}`}>
      <div className="hint-top">
        <span className="hint-made">{made ?? classLabel(hole)}</span>
        <b className={eq.range >= fair ? 'good' : 'bad'}>{pct}%</b>
      </div>
      <div className="hint-meter" title="Your equity vs their likely ranges; the gold line is what a call needs">
        <div className="hint-fill" style={{ width: `${pct}%` }} />
        <div className="hint-fair" style={{ left: `${fair * 100}%` }} />
        {need !== null && <div className="hint-need" style={{ left: `${need * 100}%` }} />}
      </div>
      <div className="hint-sub">
        <Term k="Equity">Equity</Term> vs likely <Term k="Range">ranges</Term> · {Math.round(eq.random * 100)}% vs random
        {need !== null && (
          <span className={eq.range >= need ? 'good' : 'bad'}>
            {' '}· call needs {Math.round(need * 100)}% <HelpQ k="Pot odds" />
          </span>
        )}
      </div>
    </div>
  );
}

function SettingsModal({ prefs, onChange, onClose }: { prefs: Preferences; onChange: (p: Partial<Preferences>) => void; onClose: () => void }) {
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const toggle = (k: keyof Preferences, label: React.ReactNode, help?: string) => (
    <label className="toggle">
      <input type="checkbox" checked={prefs[k] as boolean} onChange={(e) => onChange({ [k]: e.target.checked })} />
      <span>{label}{help && <small>{help}</small>}</span>
    </label>
  );
  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Settings</h2>
        <div className="set-row">
          <span>Table felt</span>
          <div className="seg">
            {(['crimson', 'green'] as const).map((f) => (
              <button key={f} className={prefs.felt === f ? 'on' : ''} onClick={() => onChange({ felt: f })}>{f === 'crimson' ? 'Crimson' : 'Classic green'}</button>
            ))}
          </div>
        </div>
        <div className="set-row">
          <span>Speed</span>
          <div className="seg">
            {([[1.6, 'Slow'], [1, 'Normal'], [0.55, 'Fast'], [0.25, 'Turbo']] as const).map(([v, l]) => (
              <button key={l} className={prefs.speed === v ? 'on' : ''} onClick={() => onChange({ speed: v })}>{l}</button>
            ))}
          </div>
        </div>
        <div className="set-row">
          <span>Coach<small className="set-help">Grades your decisions against preflop charts and opponents' likely ranges.</small></span>
          <div className="seg">
            {([['live', 'Live'], ['review', 'Review only'], ['off', 'Off']] as const).map(([v, l]) => (
              <button key={v} className={prefs.coach === v ? 'on' : ''} onClick={() => onChange({ coach: v })}>{l}</button>
            ))}
          </div>
        </div>
        {toggle('showStyles', 'Show bot play styles', 'Labels like "Calling station" under each bot. Hide them to practise reading players from how they play.')}
        {toggle('sound', 'Sound effects')}
        {toggle('autoDeal', 'Auto-deal the next hand')}
        {toggle('fourColor', 'Four-color deck', 'Clubs green, diamonds blue: flushes are easier to spot.')}
        {toggle('hints', <>Hand-strength hint (<Term k="Equity">equity</Term>)</>, 'Shows your made hand, your equity against opponents’ likely ranges (the same number the coach uses), equity against random hands, and the price of a call.')}
        {toggle('showLosers', <>Show my losing hands at <Term k="Showdown">showdown</Term></>, 'Off: you muck automatically when beaten.')}
        {toggle('revealAfterHand', 'Training: reveal bot cards in hand history', 'Not realistic, but useful for learning what opponents had. Applies to future hands.')}
        <div className="modal-foot">
          <button
            className="btn ghost danger"
            onClick={() => {
              if (confirm('Reset all stats and hand history?')) {
                LocalTable.resetStats();
                location.reload();
              }
            }}
          >
            Reset stats &amp; history
          </button>
          <button className="btn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

/** Play sounds for new events. */
function useSounds(snap: Snapshot) {
  const seen = useRef({ hand: -1, n: 0, turn: false });
  useEffect(() => {
    const v = snap.view;
    if (!v || !snap.prefs.sound) return;
    const s = seen.current;
    if (s.hand !== v.handNumber) {
      s.hand = v.handNumber;
      s.n = 0;
      sfx.card();
    }
    const fresh = v.events.slice(s.n);
    s.n = v.events.length;
    let i = 0;
    for (const e of fresh) {
      const play = () => {
        if (e.t === 'street') sfx.card();
        else if (e.t === 'action') {
          if (e.type === 'check') sfx.check();
          else if (e.type === 'fold') sfx.fold();
          else sfx.chips();
        } else if (e.t === 'award' && e.id === HERO_ID) sfx.win();
      };
      setTimeout(play, i++ * 90);
    }
    const myTurn = !!v.legal;
    if (myTurn && !s.turn) sfx.turn();
    s.turn = myTurn;
  }, [snap]);
}
