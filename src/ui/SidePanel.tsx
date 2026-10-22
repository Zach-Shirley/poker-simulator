import { useEffect, useRef, useState } from 'react';
import type { HandRecord, Stats } from '../host/history';
import type { Snapshot } from '../host/table';
import { HERO_ID } from '../host/table';
import { Card } from './Card';
import { HandReview, LeakReport } from './Coach';
import { GLOSSARY } from './glossary';
import { Term } from './Term';
import { chips, describeEvents } from './format';

type Tab = 'log' | 'history' | 'stats' | 'glossary';

export function SidePanel({ snap, onReview, onReplay }: { snap: Snapshot; onReview: () => void; onReplay: (r: HandRecord) => void }) {
  const [tab, setTab] = useState<Tab>('log');
  return (
    <aside className="side">
      <nav className="tabs">
        {(['log', 'history', 'stats', 'glossary'] as Tab[]).map((t) => (
          <button
            key={t}
            className={tab === t ? 'on' : ''}
            onClick={() => {
              setTab(t);
              if (t === 'history') onReview();
            }}
          >
            {t === 'log' ? 'This hand' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>
      <div className="side-body">
        {tab === 'log' && <HandLog snap={snap} />}
        {tab === 'history' && <History history={snap.history} fourColor={snap.prefs.fourColor} onReplay={onReplay} />}
        {tab === 'stats' && <StatsView stats={snap.stats} history={snap.history} />}
        {tab === 'glossary' && <GlossaryList />}
      </div>
    </aside>
  );
}

function HandLog({ snap }: { snap: Snapshot }) {
  const ref = useRef<HTMLDivElement>(null);
  const view = snap.view;
  const lines = view ? describeEvents(view.events, (id) => (id === HERO_ID ? 'You' : view.players.find((p) => p.id === id)?.name ?? id)) : [];
  useEffect(() => {
    ref.current?.scrollTo({ top: ref.current.scrollHeight, behavior: 'smooth' });
  }, [lines.length]);
  if (!view) return <p className="muted">The action log appears once a hand is dealt.</p>;
  return (
    <div className="log" ref={ref}>
      <div className="log-head">
        Hand #{view.handNumber} · blinds {chips(view.config.smallBlind)}/{chips(view.config.bigBlind)}
      </div>
      {lines.map((l, i) => (
        <div key={i} className={`log-line ${l.kind} ${l.id === HERO_ID ? 'me' : ''}`}>
          {l.text}
        </div>
      ))}
    </div>
  );
}

function History({ history, fourColor, onReplay }: { history: HandRecord[]; fourColor: boolean; onReplay: (r: HandRecord) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!history.length) return <p className="muted">Finished hands show up here (last 150 are kept in this browser).</p>;
  return (
    <div className="history">
      {history.map((h) => {
        const hero = h.players.find((p) => p.isHero);
        const isOpen = open === h.key;
        return (
          <div key={h.key} className={`h-item ${isOpen ? 'open' : ''}`}>
            <button className="h-row" onClick={() => setOpen(isOpen ? null : h.key)}>
              <span className="h-num">#{h.handNumber}</span>
              <span className="h-cards">
                {hero?.hole.map((c, i) => <Card key={i} card={c} size="sm" fourColor={fourColor} />)}
              </span>
              <span className="h-pos">{hero?.position}</span>
              <span className={`h-net ${h.heroNet > 0 ? 'pos' : h.heroNet < 0 ? 'neg' : ''}`}>
                {h.heroNet > 0 ? '+' : ''}
                {chips(h.heroNet)}
              </span>
            </button>
            {isOpen && <HandDetail h={h} fourColor={fourColor} onReplay={() => onReplay(h)} />}
          </div>
        );
      })}
    </div>
  );
}

function HandDetail({ h, fourColor, onReplay }: { h: HandRecord; fourColor: boolean; onReplay: () => void }) {
  const name = (id: string) => (id === HERO_ID ? 'You' : h.players.find((p) => p.id === id)?.name ?? id);
  const lines = describeEvents(h.events, name);
  return (
    <div className="h-detail">
      <div className="h-meta">
        {new Date(h.time).toLocaleString()} · {h.mode === 'cash' ? 'Cash' : 'Sit-and-go'} · {chips(h.smallBlind)}/{chips(h.bigBlind)}
        <button className="btn ghost h-replay" onClick={onReplay}>▶ Replay</button>
      </div>
      <div className="h-board">
        Board:{' '}
        {h.board.length ? h.board.map((c) => <Card key={c} card={c} size="sm" fourColor={fourColor} />) : <span className="muted">none</span>}
      </div>
      <table className="h-players">
        <tbody>
          {h.players.map((p) => (
            <tr key={p.id} className={p.isHero ? 'me' : ''}>
              <td>{p.position}</td>
              <td>{p.isHero ? 'You' : p.name}</td>
              <td className="h-cards">
                {p.hole.map((c, i) => <Card key={i} card={c} size="sm" fourColor={fourColor} />)}
                {p.revealedByTraining && <span className="train-tag" title="Not shown at the table; revealed by the training option">peek</span>}
              </td>
              <td className="num">{chips(p.startStack)}</td>
              <td className={`num ${p.endStack > p.startStack ? 'pos' : p.endStack < p.startStack ? 'neg' : ''}`}>
                {p.endStack - p.startStack > 0 ? '+' : ''}
                {chips(p.endStack - p.startStack)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {(h.decisions?.length ?? 0) > 0 && (
        <div className="h-review">
          <div className="h-sub">Coach review</div>
          <HandReview record={h} />
        </div>
      )}
      <div className="log small">
        {lines.map((l, i) => (
          <div key={i} className={`log-line ${l.kind}`}>
            {l.text}
          </div>
        ))}
      </div>
    </div>
  );
}

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

function exportHistory(stats: Stats, history: HandRecord[]) {
  const data = JSON.stringify({ app: 'poker-simulator', version: 1, exportedAt: new Date().toISOString(), stats, history }, null, 1);
  const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `poker-history-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function StatsView({ stats: s, history }: { stats: Stats; history: HandRecord[] }) {
  const rows: [React.ReactNode, string][] = [
    ['Hands played', chips(s.handsPlayed)],
    ['Hands won', `${chips(s.handsWon)} (${pct(s.handsWon, s.handsPlayed)})`],
    [<Term k="VPIP">VPIP</Term>, pct(s.vpipHands, s.handsPlayed)],
    [<Term k="PFR">PFR</Term>, pct(s.pfrHands, s.handsPlayed)],
    [<Term k="Showdown">Showdowns</Term>, `${chips(s.showdowns)} · won ${pct(s.showdownsWon, s.showdowns)}`],
    ['Biggest pot won', chips(s.biggestPot)],
    ['Cash net', `${s.cashNet > 0 ? '+' : ''}${chips(s.cashNet)}`],
    ['Rebuys', chips(s.rebuys)],
    ['Sit-and-gos', `${chips(s.sngPlayed)} played · ${chips(s.sngWins)} won`],
    ['Best finish', s.sngBestFinish ? `#${s.sngBestFinish}` : '—'],
  ];
  return (
    <div className="stats">
      {rows.map(([k, v], i) => (
        <div key={i} className="stat-row">
          <span>{k}</span>
          <b>{v}</b>
        </div>
      ))}
      <p className="muted small">Stats count hands you were dealt into and stay in this browser.</p>
      <button className="btn ghost export" onClick={() => exportHistory(s, history)} disabled={!history.length}>
        Export hand history (.json)
      </button>
      <LeakReport history={history} />
    </div>
  );
}

function GlossaryList() {
  return (
    <div className="glossary">
      {GLOSSARY.map((g) => (
        <div key={g.term} className="g-item">
          <b>{g.term}</b>
          <p>{g.short}</p>
          {g.more && <p className="muted">{g.more}</p>}
        </div>
      ))}
    </div>
  );
}
