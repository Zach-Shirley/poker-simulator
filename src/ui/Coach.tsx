import { useState, type ReactNode } from 'react';
import { classAt, rangePercent, type HandClass } from '../coach/hands';
import { computeLeaks } from '../coach/leaks';
import type { Grade } from '../coach/preflop';
import type { HandRecord } from '../host/history';
import { Term } from './Term';

const VERDICT_LABEL = { good: 'Good', ok: 'Okay', minor: 'Small leak', mistake: 'Mistake' } as const;
const STREET_LABEL = { preflop: 'Preflop', flop: 'Flop', turn: 'Turn', river: 'River' } as const;
const pct = (x: number) => `${Math.round(x * 100)}%`;

export function GradeCard({ g, compact = false }: { g: Grade; compact?: boolean }) {
  const [open, setOpen] = useState(!compact);
  const hasMore = g.equity !== undefined || g.rangeNote || g.breakdown;
  return (
    <div className={`grade v-${g.verdict} ${open ? 'open' : ''}`}>
      <div className="grade-head">
        <span className="grade-pill">{VERDICT_LABEL[g.verdict]}</span>
        <span className="grade-where">
          {STREET_LABEL[g.street]} · you {g.action}
        </span>
        <span className="grade-title">{g.title !== 'Good' ? g.title : ''}</span>
        {compact && (
          <button className={`link-btn ${hasMore ? '' : 'phone-only'}`} onClick={() => setOpen((o) => !o)}>
            {open ? 'less' : 'why?'}
          </button>
        )}
      </div>
      <p className="grade-detail">{g.detail}</p>
      {open && hasMore && (
        <div className="grade-more">
          {g.equity !== undefined && (
            <div className="eq-bar" title="Your equity vs what you needed">
              <div className="eq-fill" style={{ width: pct(g.equity) }} />
              {g.need !== undefined && <div className="eq-need" style={{ left: pct(g.need) }} />}
              <span className="eq-text">
                <Term k="Equity">Equity</Term> {pct(g.equity)}
                {g.need !== undefined && <> · needed {pct(g.need)}</>}
              </span>
            </div>
          )}
          {g.breakdown && (
            <div className="breakdown">
              <span className="muted small">
                {g.vs ? `${g.vs}'s` : 'Their'} likely <Term k="Range">range</Term> now:
              </span>
              {g.breakdown.map((b) => (
                <span key={b.label} className="bd-item">
                  <span className="bd-bar"><span style={{ width: pct(b.pct) }} /></span>
                  {b.label} {pct(b.pct)}
                </span>
              ))}
            </div>
          )}
          {g.rangeNote && <p className="muted small">{g.rangeNote}</p>}
        </div>
      )}
    </div>
  );
}

/** Latest coach note during play. */
export function CoachStrip({ grades }: { grades: Grade[] }) {
  const g = grades[grades.length - 1];
  if (!g) {
    return (
      <div className="coach-strip">
        <span className="coach-label">Coach</span>
        <span className="muted small">Make a decision and I'll grade it here.</span>
      </div>
    );
  }
  return (
    <div className="coach-strip">
      <span className="coach-label">Coach</span>
      <GradeCard key={grades.length} g={g} compact />
    </div>
  );
}

export function ReviewModal({ record, onClose, onReplay }: { record: HandRecord; onClose: () => void; onReplay?: () => void }) {
  return (
    <div className="modal-back" onMouseDown={onClose}>
      <div className="modal wide" onMouseDown={(e) => e.stopPropagation()}>
        <h2>Hand #{record.handNumber} review</h2>
        <HandReview record={record} />
        <div className="modal-foot">
          <span className="muted small">Grades use only what you could see: your cards, the board, bets and each player's visible style.</span>
          {onReplay && <button className="btn ghost" onClick={onReplay}>Replay hand</button>}
          <button className="btn primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

export function HandReview({ record }: { record: HandRecord }) {
  const ds = record.decisions ?? [];
  if (!ds.length) return <p className="muted">No graded decisions in this hand.</p>;
  return (
    <div className="review-list">
      {ds.map((g, i) => (
        <GradeCard key={i} g={g} compact={false} />
      ))}
    </div>
  );
}

export function LeakReport({ history }: { history: HandRecord[] }) {
  const { metrics, mistakes, graded, goodShare } = computeLeaks(history);
  const fmt = (v: number | null, f: 'pct' | 'num') => (v === null ? '—' : f === 'pct' ? pct(v) : v.toFixed(1));
  return (
    <div className="leaks">
      <h3>Leak report</h3>
      <p className="muted small">From your last {history.length} hands. Targets are typical for a solid 6-seat cash game player.</p>
      {graded > 0 && (
        <div className="leak-score">
          Coach-approved decisions: <b>{pct(goodShare ?? 0)}</b> of {graded}
        </div>
      )}
      {metrics.map((m) => (
        <div key={m.key} className={`leak s-${m.status}`}>
          <div className="leak-row">
            <span>{m.term ? <Term k={m.term}>{m.label}</Term> : m.label}</span>
            <b>{fmt(m.value, m.format)}</b>
          </div>
          <div className="leak-sub">
            <span className="muted small">target {fmt(m.target[0], m.format)}–{m.target[1] >= 1 && m.format === 'pct' ? '100%' : fmt(m.target[1], m.format)}</span>
            <span className="leak-tip">{m.tip}</span>
          </div>
        </div>
      ))}
      {mistakes.length > 0 && (
        <>
          <h4>Most common mistakes</h4>
          {mistakes.map((m) => (
            <div key={m.title} className="stat-row">
              <span>{m.title}</span>
              <b>{m.count}×</b>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

/** The 13×13 starting-hand chart. */
export function RangeGrid({ raise, call, bluff, highlight, legend }: { raise: Set<HandClass>; call: Set<HandClass>; bluff?: Set<HandClass>; highlight?: HandClass; legend?: ReactNode }) {
  return (
    <div className="range-wrap">
      <div className="range-grid">
        {Array.from({ length: 169 }, (_, i) => {
          const h = classAt(Math.floor(i / 13), i % 13);
          const cls = bluff?.has(h) ? 'r-bluff' : raise.has(h) ? 'r-raise' : call.has(h) ? 'r-call' : 'r-fold';
          return (
            <div key={h} className={`rg-cell ${cls} ${h === highlight ? 'hl' : ''}`}>
              {h}
            </div>
          );
        })}
      </div>
      <div className="range-legend">
        <span><i className="sw r-raise" /> Raise {pct(rangePercent(raise))}</span>
        {bluff && bluff.size > 0 && <span><i className="sw r-bluff" /> Bluff raise (or fold)</span>}
        {call.size > 0 && <span><i className="sw r-call" /> Call {pct(rangePercent(call))}</span>}
        <span><i className="sw r-fold" /> Fold</span>
        {legend}
      </div>
    </div>
  );
}
