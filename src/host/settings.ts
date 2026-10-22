import type { Difficulty } from '../bots/bot';

export type GameMode = 'cash' | 'sng';

export interface GameSettings {
  mode: GameMode;
  seats: number; // 2..9 including you
  playerName: string;
  difficulty: Difficulty;
  startingStack: number;
  smallBlind: number;
  bigBlind: number;
  /** Sit-and-go: hands per blind level. */
  handsPerLevel: number;
}

export interface Preferences {
  felt: 'crimson' | 'green';
  fourColor: boolean;
  sound: boolean;
  /** 0.5 = fast, 1 = normal, 1.6 = slow. Multiplies animation and bot delays. */
  speed: number;
  autoDeal: boolean;
  /** Show your losing hands at showdown instead of mucking them. */
  showLosers: boolean;
  /** Hand-strength hint (equity vs random hands, pot odds). */
  hints: boolean;
  /** Training: after each hand, reveal every bot's cards in hand history. */
  revealAfterHand: boolean;
  /** Coach: grade each decision live, only in the hand review, or not at all. */
  coach: 'live' | 'review' | 'off';
  /** Show each bot's play style (e.g. "Calling station") under its name. */
  showStyles: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  mode: 'cash',
  seats: 6,
  playerName: 'You',
  difficulty: 'medium',
  startingStack: 1000,
  smallBlind: 5,
  bigBlind: 10,
  handsPerLevel: 10,
};

export const DEFAULT_PREFS: Preferences = {
  felt: 'crimson',
  fourColor: false,
  sound: true,
  speed: 1,
  autoDeal: true,
  showLosers: false,
  hints: false,
  revealAfterHand: false,
  coach: 'live',
  showStyles: true,
};

/** Sit-and-go blind schedule, as multiples of the starting blinds. */
export const SNG_LEVELS = [1, 2, 3, 5, 10, 15, 20, 30, 40, 60, 80, 120, 160, 200, 300];

export function sngBlinds(level: number, smallBlind: number, bigBlind: number): { sb: number; bb: number } {
  const m = SNG_LEVELS[Math.min(level, SNG_LEVELS.length - 1)];
  return { sb: Math.max(1, Math.round(smallBlind * m)), bb: bigBlind * m };
}

export function loadJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...fallback, ...JSON.parse(raw) } : fallback;
  } catch {
    return fallback;
  }
}

export function saveJSON(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: settings just won't persist */
  }
}
