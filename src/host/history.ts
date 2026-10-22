import type { Card } from '../engine/cards';
import type { HandEvent, HandState, PotResult } from '../engine/types';
import { positionLabels } from '../engine/view';
import type { GameMode } from './settings';
import type { Grade } from '../coach/preflop';

export interface HandRecordPlayer {
  id: string;
  name: string;
  position: string;
  startStack: number;
  endStack: number;
  /** Cards visible to you in this record (null = never shown). */
  hole: (Card | null)[];
  isHero: boolean;
  /** True when these cards were only revealed by the training option. */
  revealedByTraining: boolean;
  /** Table-visible play style of a bot. */
  style?: string;
}

export interface HandRecord {
  key: string;
  handNumber: number;
  time: number;
  mode: GameMode;
  smallBlind: number;
  bigBlind: number;
  players: HandRecordPlayer[];
  board: Card[];
  events: HandEvent[];
  results: PotResult[];
  heroNet: number;
  heroVPIP: boolean;
  heroPFR: boolean;
  heroSawShowdown: boolean;
  heroWon: boolean;
  heroPotWon: number;
  /** Coach grades for each of your decisions, in order. */
  decisions?: Grade[];
}

export function buildRecord(s: HandState, heroId: string, startStacks: Record<string, number>, mode: GameMode, revealAll: boolean, styles: Record<string, string | undefined> = {}, decisions: Grade[] = []): HandRecord {
  const labels = positionLabels(s.players.length, s.buttonIdx);
  const flopAt = s.events.findIndex((e) => e.t === 'street');
  const pre = flopAt < 0 ? s.events : s.events.slice(0, flopAt);
  const heroPre = pre.filter((e) => e.t === 'action' && e.id === heroId);
  const heroVPIP = heroPre.some((e) => e.t === 'action' && (e.type === 'call' || e.type === 'raise' || e.type === 'bet'));
  const heroPFR = heroPre.some((e) => e.t === 'action' && (e.type === 'raise' || e.type === 'bet'));
  const hero = s.players.find((p) => p.id === heroId);
  const heroPotWon = (s.results ?? []).reduce((a, r) => a + (r.shares[heroId] ?? 0), 0);
  return {
    key: `${Date.now()}-${s.handNumber}`,
    handNumber: s.handNumber,
    time: Date.now(),
    mode,
    smallBlind: s.config.smallBlind,
    bigBlind: s.config.bigBlind,
    players: s.players.map((p, i) => {
      const visible = p.id === heroId || p.shown;
      return {
        id: p.id, name: p.name, position: labels[i], startStack: startStacks[p.id], endStack: p.stack,
        hole: p.hole.map((c) => (visible || revealAll ? c : null)),
        isHero: p.id === heroId,
        revealedByTraining: !visible && revealAll,
        style: styles[p.id],
      };
    }),
    board: s.board.slice(),
    events: s.events.slice(),
    results: s.results ?? [],
    heroNet: hero ? hero.stack - startStacks[heroId] : 0,
    heroVPIP,
    heroPFR,
    heroSawShowdown: !!hero && !hero.folded && s.events.some((e) => e.t === 'show' || e.t === 'muck'),
    heroWon: heroPotWon > 0,
    heroPotWon,
    decisions,
  };
}

export interface Stats {
  handsPlayed: number;
  vpipHands: number;
  pfrHands: number;
  handsWon: number;
  showdowns: number;
  showdownsWon: number;
  /** Net chips across cash games (rebuys count as money in). */
  cashNet: number;
  biggestPot: number;
  rebuys: number;
  sngPlayed: number;
  sngWins: number;
  sngBestFinish: number | null;
}

export const EMPTY_STATS: Stats = {
  handsPlayed: 0, vpipHands: 0, pfrHands: 0, handsWon: 0, showdowns: 0, showdownsWon: 0,
  cashNet: 0, biggestPot: 0, rebuys: 0, sngPlayed: 0, sngWins: 0, sngBestFinish: null,
};

export function addHand(stats: Stats, r: HandRecord): Stats {
  return {
    ...stats,
    handsPlayed: stats.handsPlayed + 1,
    vpipHands: stats.vpipHands + (r.heroVPIP ? 1 : 0),
    pfrHands: stats.pfrHands + (r.heroPFR ? 1 : 0),
    handsWon: stats.handsWon + (r.heroWon ? 1 : 0),
    showdowns: stats.showdowns + (r.heroSawShowdown ? 1 : 0),
    showdownsWon: stats.showdownsWon + (r.heroSawShowdown && r.heroWon ? 1 : 0),
    cashNet: stats.cashNet + (r.mode === 'cash' ? r.heroNet : 0),
    biggestPot: Math.max(stats.biggestPot, r.heroPotWon),
  };
}
