import type { Card } from './cards';
import { collectedPot, legalActions, potTotal } from './hand';
import type { HandConfig, HandEvent, HandState, LegalActions, Phase, PotResult, Street } from './types';

/** Position names counted from the button. The seats after the blinds take the last k of this list. */
const LATE_POSITIONS = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO'];

/** Position label for each player index (clockwise array), e.g. BTN, SB, BB, UTG, HJ, CO. */
export function positionLabels(n: number, buttonIdx: number): string[] {
  const labels = new Array<string>(n);
  if (n === 2) {
    labels[buttonIdx] = 'BTN/SB';
    labels[(buttonIdx + 1) % 2] = 'BB';
    return labels;
  }
  labels[buttonIdx] = 'BTN';
  labels[(buttonIdx + 1) % n] = 'SB';
  labels[(buttonIdx + 2) % n] = 'BB';
  const k = n - 3;
  const rest = LATE_POSITIONS.slice(LATE_POSITIONS.length - k);
  if (rest.length) rest[0] = 'UTG';
  for (let j = 0; j < k; j++) labels[(buttonIdx + 3 + j) % n] = rest[j];
  return labels;
}

export interface PlayerView {
  id: string;
  name: string;
  seat: number;
  stack: number;
  committed: number;
  total: number;
  folded: boolean;
  allIn: boolean;
  /** null = face-down card this viewer may not see. */
  hole: (Card | null)[];
  shown: boolean;
  mucked: boolean;
  position: string;
}

/**
 * Everything one viewer is allowed to know. This is the boundary a future
 * multiplayer server would send over the network: no deck, no hidden cards.
 */
export interface TableView {
  viewerId: string | null;
  handNumber: number;
  config: HandConfig;
  players: PlayerView[];
  buttonId: string;
  board: Card[];
  street: Street;
  phase: Phase;
  toActId: string | null;
  pot: number;
  collectedPot: number;
  currentBet: number;
  runout: boolean;
  /** Present only when it is the viewer's turn. */
  legal: LegalActions | null;
  events: HandEvent[];
  results: PotResult[] | null;
}

/**
 * The pot a call would play for. Chips beyond what the caller can match go
 * back or into a side pot they can't win, so they don't count toward the price.
 */
export function potForCall(view: TableView, id: string): number {
  const me = view.players.find((p) => p.id === id)!;
  const cap = me.total + (view.legal?.callAmount ?? 0);
  return view.players.reduce((a, p) => a + Math.min(p.total, cap), 0);
}

export function viewFor(s: HandState, viewerId: string | null, revealAll = false): TableView {
  const labels = positionLabels(s.players.length, s.buttonIdx);
  const toActId = s.toAct === null ? null : s.players[s.toAct].id;
  return {
    viewerId,
    handNumber: s.handNumber,
    config: s.config,
    players: s.players.map((p, i) => ({
      id: p.id, name: p.name, seat: p.seat, stack: p.stack, committed: p.committed, total: p.total,
      folded: p.folded, allIn: p.allIn, shown: p.shown, mucked: p.mucked, position: labels[i],
      hole: p.hole.map((c) => (revealAll || p.id === viewerId || p.shown ? c : null)),
    })),
    buttonId: s.players[s.buttonIdx].id,
    board: s.board.slice(),
    street: s.street,
    phase: s.phase,
    toActId,
    pot: potTotal(s),
    collectedPot: collectedPot(s),
    currentBet: s.currentBet,
    runout: s.runout,
    legal: toActId !== null && toActId === viewerId ? legalActions(s) : null,
    // Show events never leak hole cards of mucked players.
    events: s.events.slice(),
    results: s.results,
  };
}
