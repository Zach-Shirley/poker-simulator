import type { Card } from '../engine/cards';
import type { HandEvent, Street } from '../engine/types';
import type { PlayerView, TableView } from '../engine/view';
import type { HandRecord } from '../host/history';
import type { Grade } from './preflop';

/**
 * Rebuild a finished hand step by step from its record, as a series of
 * TableViews the normal table can draw. Each step ends on one event: an
 * action, a new street, or a showdown result.
 */

export interface ReplayStep {
  /** Index of the last event included in this step. */
  eventIndex: number;
  view: TableView;
  /** Your decision made at this step, with the coach's grade if there was one. */
  heroDecision?: { grade?: Grade; text: string };
  /** The next step is one of your decisions (used by quiz mode). */
  nextIsHero: boolean;
}

export interface Replay {
  /** Players in seat order with you first, so you sit at the bottom. */
  order: HandRecord['players'];
  steps: ReplayStep[];
}

export function buildReplay(r: HandRecord, heroId: string, revealAll: boolean): Replay {
  const heroIdx = Math.max(0, r.players.findIndex((p) => p.isHero));
  const order = [...r.players.slice(heroIdx), ...r.players.slice(0, heroIdx)];
  const buttonId = (r.players.find((p) => p.position === 'BTN' || p.position === 'BTN/SB') ?? r.players[0]).id;

  // Match your action events to the coach's grades, in order (same street).
  const grades = (r.decisions ?? []).slice();
  const gradeFor = new Map<number, Grade>();
  {
    let street: Street = 'preflop';
    let g = 0;
    r.events.forEach((e, i) => {
      if (e.t === 'street') street = e.street;
      if (e.t === 'action' && e.id === heroId && g < grades.length) {
        while (g < grades.length && grades[g].street !== street) g++;
        if (g < grades.length) gradeFor.set(i, grades[g++]);
      }
    });
  }

  const stack: Record<string, number> = {};
  const committed: Record<string, number> = {};
  const total: Record<string, number> = {};
  const folded = new Set<string>();
  const allIn = new Set<string>();
  const shown = new Set<string>();
  const mucked = new Set<string>();
  for (const p of r.players) {
    stack[p.id] = p.startStack;
    committed[p.id] = 0;
    total[p.id] = 0;
  }
  const board: Card[] = [];
  let street: Street = 'preflop';
  let currentBet = 0;
  const steps: ReplayStep[] = [];
  const lastPost = r.events.reduce((a, e, i) => (e.t === 'post' ? i : a), -1);
  const isStepEnd = (i: number) => i >= lastPost && r.events[i].t !== 'post';

  const snapshot = (i: number, complete: boolean): TableView => {
    const next = r.events[i + 1];
    const players: PlayerView[] = r.players.map((p) => {
      const visible = p.isHero || revealAll || shown.has(p.id);
      return {
        id: p.id, name: p.isHero ? 'You' : p.name, seat: order.indexOf(p), stack: stack[p.id], committed: committed[p.id], total: total[p.id],
        folded: folded.has(p.id), allIn: allIn.has(p.id), shown: shown.has(p.id),
        mucked: mucked.has(p.id), position: p.position,
        hole: p.hole.map((c) => (visible ? c : null)),
      };
    });
    const pot = Object.values(total).reduce((a, b) => a + b, 0);
    return {
      viewerId: heroId,
      handNumber: r.handNumber,
      config: { smallBlind: r.smallBlind, bigBlind: r.bigBlind, ante: 0 },
      players,
      buttonId,
      board: board.slice(),
      street,
      phase: complete ? 'complete' : 'betting',
      toActId: !complete && next?.t === 'action' ? next.id : null,
      pot,
      collectedPot: pot - Object.values(committed).reduce((a, b) => a + b, 0),
      currentBet,
      runout: false,
      legal: null,
      events: r.events.slice(0, i + 1),
      results: complete ? r.results : null,
    };
  };

  r.events.forEach((e: HandEvent, i) => {
    switch (e.t) {
      case 'post':
        stack[e.id] -= e.amount;
        total[e.id] += e.amount;
        if (e.kind !== 'ante') committed[e.id] += e.amount;
        if (e.allIn) allIn.add(e.id);
        currentBet = Math.max(currentBet, committed[e.id]);
        break;
      case 'action':
        if (e.type === 'fold') folded.add(e.id);
        stack[e.id] -= e.added;
        total[e.id] += e.added;
        committed[e.id] += e.added;
        if (e.allIn) allIn.add(e.id);
        currentBet = Math.max(currentBet, committed[e.id]);
        break;
      case 'street':
        street = e.street;
        board.push(...e.cards);
        for (const id of Object.keys(committed)) committed[id] = 0;
        currentBet = 0;
        break;
      case 'refund':
        stack[e.id] += e.amount;
        total[e.id] -= e.amount;
        committed[e.id] = Math.max(0, committed[e.id] - e.amount);
        break;
      case 'show':
        shown.add(e.id);
        break;
      case 'muck':
        mucked.add(e.id);
        break;
      case 'award':
        stack[e.id] += e.amount;
        break;
    }
    const lastEvent = i === r.events.length - 1;
    // Bets are swept into the pot once results start.
    if (e.t === 'show' || e.t === 'muck' || e.t === 'award' || e.t === 'refund') for (const id of Object.keys(committed)) committed[id] = 0;
    if (!isStepEnd(i)) return;
    // Group the final awards into one step.
    if (e.t === 'award' && !lastEvent && r.events[i + 1].t === 'award') return;
    const heroAct = e.t === 'action' && e.id === heroId;
    const next = r.events[i + 1];
    steps.push({
      eventIndex: i,
      view: snapshot(i, lastEvent),
      heroDecision: heroAct ? { grade: gradeFor.get(i), text: actionText(e) } : undefined,
      nextIsHero: !!next && next.t === 'action' && next.id === heroId,
    });
  });
  // A hand that ended with blinds only (everyone folded preflop) still has a step.
  if (!steps.length) steps.push({ eventIndex: r.events.length - 1, view: snapshot(r.events.length - 1, true), nextIsHero: false });
  return { order, steps };
}

function actionText(e: Extract<HandEvent, { t: 'action' }>): string {
  if (e.type === 'fold') return 'You folded';
  if (e.type === 'check') return 'You checked';
  if (e.type === 'call') return `You called ${e.added}${e.allIn ? ' (all-in)' : ''}`;
  if (e.type === 'bet') return `You bet ${e.to}${e.allIn ? ' (all-in)' : ''}`;
  return `You raised to ${e.to}${e.allIn ? ' (all-in)' : ''}`;
}
