import type { HandRecord } from '../host/history';
import type { Grade } from './preflop';

/**
 * Your coach-flagged mistakes, kept in this browser so you can drill them
 * later from the home screen. A mistake you answer correctly twice in review
 * counts as learned and is removed.
 */

export interface SavedMistake {
  id: string;
  record: HandRecord;
  /** Index into record.decisions. */
  decisionIndex: number;
  savedAt: number;
  /** Times answered correctly in review. */
  correct: number;
  attempts: number;
}

const KEY = 'poker.mistakes.v1';
const LIMIT = 120;
export const LEARNED_AFTER = 2;

export function loadMistakes(): SavedMistake[] {
  try {
    const raw = localStorage.getItem(KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function save(list: SavedMistake[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, LIMIT)));
  } catch {
    /* storage full or unavailable: mistakes just won't persist */
  }
}

/** Which grades are worth drilling. */
export const isDrillable = (g: Grade) => g.verdict === 'mistake' || g.verdict === 'minor';

/** Save every drillable decision from a finished hand. Returns how many were added. */
export function saveMistakesFrom(record: HandRecord): number {
  const ds = record.decisions ?? [];
  const list = loadMistakes();
  const have = new Set(list.map((m) => m.id));
  const fresh: SavedMistake[] = [];
  ds.forEach((g, i) => {
    const id = `${record.key}:${i}`;
    if (isDrillable(g) && !have.has(id)) fresh.push({ id, record, decisionIndex: i, savedAt: Date.now(), correct: 0, attempts: 0 });
  });
  if (fresh.length) save([...fresh, ...list]);
  return fresh.length;
}

/** Record a review answer. Returns true when the mistake is now learned (and removed). */
export function recordAnswer(id: string, correct: boolean): boolean {
  const list = loadMistakes();
  const m = list.find((x) => x.id === id);
  if (!m) return false;
  m.attempts++;
  if (correct) m.correct++;
  const learned = m.correct >= LEARNED_AFTER;
  save(learned ? list.filter((x) => x.id !== id) : list);
  return learned;
}

export function removeMistake(id: string) {
  save(loadMistakes().filter((x) => x.id !== id));
}

export function clearMistakes() {
  save([]);
}

/** Bucket an action the way the review buttons do. */
export type Choice = 'fold' | 'call' | 'raise';
export function choiceOf(a: Grade['better'] | string): Choice {
  if (a === 'fold') return 'fold';
  if (a === 'check' || a === 'call' || a === 'limp') return 'call';
  return 'raise';
}

/** First run: pull mistakes out of hand history saved before this feature existed. */
export function backfillFromHistory() {
  try {
    if (localStorage.getItem(KEY) !== null) return;
    const hist = JSON.parse(localStorage.getItem('poker.history.v1') ?? '[]') as HandRecord[];
    save([]);
    for (const r of hist.slice().reverse()) saveMistakesFrom(r);
  } catch {
    /* ignore */
  }
}
