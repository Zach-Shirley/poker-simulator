import { useMemo } from 'react';
import type { Card as CardT } from '../engine/cards';
import { evaluate, describeHand } from '../engine/evaluator';
import type { PlayerView } from '../engine/view';
import type { Snapshot, TablePlayer } from '../host/table';
import { HERO_ID } from '../host/table';
import { Card } from './Card';
import { ChipStack } from './Chips';
import { Term } from './Term';
import { usePhone } from './usePhone';
import { chips, seatLabels } from './format';

interface SeatGeom {
  x: number;
  y: number;
  bx: number;
  by: number;
}

/** Seats around an ellipse, you at the bottom, then clockwise (to your left). */
function geometry(n: number, phone: boolean): SeatGeom[] {
  // Phones pull the seats in from the edges; the upright table gives them room vertically instead.
  const [rx, ry, bxr, byr] = phone ? [37, 45, 19, 24] : [46, 43, 29, 25];
  return Array.from({ length: n }, (_, i) => {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / n;
    const x = 50 + rx * Math.cos(a);
    const y = 50 + ry * (phone ? Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.75 : Math.sin(a));
    // Bets sit between the seat and the center.
    const bx = 50 + bxr * Math.cos(a);
    const by = 50 + byr * Math.sin(a);
    return { x, y, bx, by };
  });
}

interface Props {
  snap: Snapshot;
}

export function Table({ snap }: Props) {
  const { view, players: tablePlayers, prefs } = snap;
  const phone = usePhone();
  const geo = useMemo(() => geometry(snap.settings.seats, phone), [snap.settings.seats, phone]);
  const labels = view ? seatLabels(view.events) : {};
  const complete = view?.phase === 'complete';
  const results = complete ? view!.results ?? [] : [];

  // Winning five-card hands, so we can highlight them.
  const bestByPlayer = useMemo(() => {
    const m = new Map<string, { best: Set<CardT>; desc: string }>();
    if (!view || view.board.length < 5) return m;
    for (const p of view.players) {
      if (p.hole.some((c) => c === null) || p.folded) continue;
      if (p.id !== HERO_ID && !p.shown) continue;
      const v = evaluate([...(p.hole as CardT[]), ...view.board]);
      m.set(p.id, { best: new Set(v.best), desc: describeHand(v) });
    }
    return m;
  }, [view]);
  const heroMade = useMemo(() => {
    const me = view?.players.find((p) => p.id === HERO_ID);
    if (!view || !me || view.board.length < 3 || me.hole.some((c) => c === null)) return null;
    return describeHand(evaluate([...(me.hole as CardT[]), ...view.board])).split(' (')[0];
  }, [view]);
  const winnerIds = new Set(results.flatMap((r) => r.winners));
  const mainWinner = results[0]?.winners[0];
  const highlightBoard = complete && mainWinner && bestByPlayer.has(mainWinner) && results[0].description ? bestByPlayer.get(mainWinner)!.best : null;
  const winnings: Record<string, number> = {};
  for (const r of results) for (const [id, amt] of Object.entries(r.shares)) winnings[id] = (winnings[id] ?? 0) + amt;

  const pv = (tp: TablePlayer): PlayerView | undefined => view?.players.find((p) => p.id === tp.id);

  return (
    <div className={`table-wrap felt-${prefs.felt}`}>
      <div className="rail">
        <div className="felt">
          <div className="felt-logo">NO-LIMIT HOLD'EM</div>
          <div className="board">
            {Array.from({ length: 5 }, (_, i) => {
              const c = view?.board[i];
              return c === undefined ? (
                <div key={`slot${i}`} className="card-slot" />
              ) : (
                <Card
                  key={`${view!.handNumber}-${c}`}
                  card={c}
                  size="lg"
                  fourColor={prefs.fourColor}
                  className="flip-in"
                  delay={i < 3 && view!.board.length >= 3 && view!.street === 'flop' ? i * 120 : 0}
                  glow={!!highlightBoard?.has(c)}
                  dim={!!highlightBoard && !highlightBoard.has(c)}
                />
              );
            })}
          </div>
          {view && !complete && view.collectedPot > 0 && <ChipStack amount={view.collectedPot} size="md" label={false} className="pot-chips" key={`pot-${view.street}`} />}
          {view && (
            <div className="pot">
              Pot <b>{chips(complete ? results.reduce((a, r) => a + r.amount, 0) : view.pot)}</b>
              {!complete && view.collectedPot !== view.pot && view.collectedPot > 0 && (
                <span className="pot-sub"> (in middle {chips(view.collectedPot)})</span>
              )}
            </div>
          )}
          {complete && <WinnerBanner snap={snap} bestByPlayer={bestByPlayer} />}
        </div>
      </div>

      {tablePlayers.map((tp, i) => {
        const g = geo[i];
        const p = pv(tp);
        const inHand = !!p;
        const isHero = tp.id === HERO_ID;
        const toAct = view?.toActId === tp.id && !complete;
        const thinking = snap.thinkingId === tp.id;
        const best = bestByPlayer.get(tp.id);
        const won = complete && winnerIds.has(tp.id);
        const showHighlight = complete && best && (p?.shown || isHero) && results.some((r) => r.description);
        return (
          <div key={tp.id}>
            <div
              className={`seat ${isHero ? 'hero' : ''} ${p?.folded ? 'folded' : ''} ${toAct ? 'to-act' : ''} ${won ? 'won' : ''} ${tp.busted ? 'busted' : ''} ${!inHand && !tp.busted ? 'sitting-out' : ''}`}
              style={{ left: `${g.x}%`, top: `${g.y}%` }}
            >
              <div className="hole">
                {p && !(p.folded && !isHero) && p.hole.map((c, k) => (
                  <Card
                    key={`${view!.handNumber}-${k}`}
                    card={c}
                    size={isHero ? 'lg' : 'md'}
                    fourColor={prefs.fourColor}
                    className={!isHero && c !== null ? 'flip-in' : 'deal-in'}
                    delay={k * 160 + i * 40}
                    glow={!!showHighlight && c !== null && won && best!.best.has(c)}
                    dim={!!showHighlight && c !== null && !best!.best.has(c)}
                  />
                ))}
                {p?.mucked && <div className="muck-tag">Mucked</div>}
              </div>
              {!tp.busted && (p ? p.stack : tp.stack) > 0 && (
                <ChipStack amount={p ? p.stack : tp.stack} size="xs" label={false} className="seat-stack" key={`st-${p ? p.stack : tp.stack}`} />
              )}
              <div className={`plate ${thinking ? 'thinking' : ''}`}>
                <div className="plate-top">
                  <span className="pname">{tp.name}</span>
                  {p && (
                    <Term k={p.position} className="pos-badge">
                      {p.position}
                    </Term>
                  )}
                </div>
                <div className="pstack">
                  {tp.busted ? (tp.finish ? `Out · ${ordinal(tp.finish)}` : 'Out') : chips(p ? p.stack : tp.stack)}
                  {p?.allIn && !complete && <span className="allin-tag">ALL-IN</span>}
                </div>
                {!isHero && tp.personality && prefs.showStyles !== false && (
                  <div className="pstyle">{tp.personality.style}</div>
                )}
                {labels[tp.id] && !complete && <div className={`bubble b-${labels[tp.id].toLowerCase().replace(/\W/g, '')}`}>{labels[tp.id]}</div>}
                {won && <div className="win-amt">+{chips(winnings[tp.id] ?? 0)}</div>}
                {showHighlight && best && <div className="hand-name">{best.desc.split(' (')[0]}</div>}
                {isHero && !complete && heroMade && !p?.folded && <div className="hand-name live">{heroMade}</div>}
              </div>
              {view?.buttonId === tp.id && (
                <div className="dealer-btn" title="Dealer button">
                  D
                </div>
              )}
            </div>
            {p && p.committed > 0 && !complete && (
              // New chips slide out from the player's stack to their betting spot.
              <ChipStack
                amount={p.committed}
                className="bet bet-fly"
                style={{ left: `${g.bx}%`, top: `${g.by}%`, '--from-x': `${g.x}%`, '--from-y': `${g.y}%` } as React.CSSProperties}
                key={`${view!.street}-${p.committed}`}
              />
            )}
            {won && (winnings[tp.id] ?? 0) > 0 && (
              // The pot slides from the middle to each winner.
              <ChipStack
                amount={winnings[tp.id]}
                className="bet win-chips"
                style={{ left: `${g.bx}%`, top: `${g.by}%`, '--from-x': '50%', '--from-y': '50%' } as React.CSSProperties}
                key={`win-${view!.handNumber}`}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

function WinnerBanner({ snap, bestByPlayer }: { snap: Snapshot; bestByPlayer: Map<string, { best: Set<CardT>; desc: string }> }) {
  const view = snap.view!;
  const name = (id: string) => (id === HERO_ID ? 'You' : view.players.find((p) => p.id === id)?.name ?? id);
  const results = view.results ?? [];
  return (
    <div className="winner-banner">
      {results.map((r, k) => {
        const best = r.description ? bestByPlayer.get(r.winners[0]) : undefined;
        const split = r.winners.length > 1;
        return (
          <div key={k} className="wb-row">
            {results.length > 1 && (
              <span className="wb-pot">
                <Term k={k === 0 ? 'Main pot' : 'Side pot'}>{r.name}</Term>
              </span>
            )}
            <span className="wb-text">
              {split ? (
                <>
                  <Term k="Split pot">Split</Term>: {r.winners.map(name).join(' & ')} ({r.winners.map((id) => chips(r.shares[id])).join(' / ')})
                </>
              ) : (
                <>
                  <b>{name(r.winners[0])}</b> {r.winners[0] === HERO_ID ? 'win' : 'wins'} {chips(r.amount)}
                </>
              )}
              {r.description ? <> with <b>{r.description}</b></> : <span className="muted"> · everyone else folded</span>}
            </span>
            {best && (
              <span className="wb-cards">
                {[...best.best].map((c) => (
                  <Card key={c} card={c} size="sm" fourColor={snap.prefs.fourColor} />
                ))}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function ordinal(n: number) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
