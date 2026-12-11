import { decide, PERSONALITIES, thinkTime, type Personality } from '../bots/bot';
import { secureRandomInt, shuffle } from '../engine/deck';
import { advanceStreet, applyAction, startHand } from '../engine/hand';
import type { HandSeat, HandState, PlayerAction } from '../engine/types';
import { viewFor, type TableView } from '../engine/view';
import { gradeDecision } from '../coach/review';
import { saveMistakesFrom } from '../coach/mistakes';
import type { Grade } from '../coach/preflop';
import { addHand, buildRecord, EMPTY_STATS, type HandRecord, type Stats } from './history';
import { DEFAULT_PREFS, loadJSON, saveJSON, sngBlinds, type GameSettings, type Preferences } from './settings';

/**
 * LocalTable is the "host": it owns the full hand state (deck included) and
 * hands the UI only the hero's TableView. A future multiplayer server would
 * play the same role, sending each client its own view over a socket.
 */

export const HERO_ID = 'hero';

const BOT_NAMES = ['Vera', 'Marco', 'Dex', 'Juno', 'Otis', 'Priya', 'Sal', 'Wren', 'Kofi', 'Ines', 'Rhett', 'Mei'];

export interface TablePlayer {
  id: string;
  name: string;
  seat: number;
  stack: number;
  isHuman: boolean;
  personality: Personality | null;
  busted: boolean;
  /** Sit-and-go finishing place once busted. */
  finish: number | null;
}

export type TableStatus = 'playing' | 'hand-over' | 'need-rebuy' | 'sng-over';

export interface Snapshot {
  settings: GameSettings;
  prefs: Preferences;
  players: TablePlayer[];
  view: TableView | null;
  status: TableStatus;
  level: number;
  blinds: { sb: number; bb: number };
  handsUntilLevel: number;
  /** Bot currently "thinking", for the UI timer ring. */
  thinkingId: string | null;
  history: HandRecord[];
  stats: Stats;
  lastRecord: HandRecord | null;
  /** Set when a sit-and-go ends for you. */
  sngResult: { place: number; of: number } | null;
  /** Ms until the next hand auto-deals, or null. */
  autoDealAt: number | null;
  /** Coach grades for your decisions in the current hand. */
  grades: Grade[];
}

interface SavedSession {
  settings: GameSettings;
  players: TablePlayer[];
  buttonSeat: number;
  handNumber: number;
  tournamentHands: number;
  /** The hand in progress, so a refresh or closed tab picks it up again. */
  hand?: HandState | null;
  startStacks?: Record<string, number>;
  grades?: Grade[];
}

const KEYS = { stats: 'poker.stats.v1', history: 'poker.history.v1', prefs: 'poker.prefs.v1', session: 'poker.session.v1' };
const HISTORY_LIMIT = 150;

function loadHistory(): HandRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.history);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function hasSavedSession(): boolean {
  try {
    return !!localStorage.getItem(KEYS.session);
  } catch {
    return false;
  }
}

export class LocalTable {
  private settings: GameSettings;
  private prefs: Preferences;
  private players: TablePlayer[] = [];
  private hand: HandState | null = null;
  private startStacks: Record<string, number> = {};
  private buttonSeat = -1;
  private handNumber = 0;
  private tournamentHands = 0;
  private status: TableStatus = 'hand-over';
  private thinkingId: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private autoDealAt: number | null = null;
  private history: HandRecord[];
  private stats: Stats;
  private lastRecord: HandRecord | null = null;
  private sngResult: Snapshot['sngResult'] = null;
  private listeners = new Set<(s: Snapshot) => void>();
  private snapshot!: Snapshot;
  private grades: Grade[] = [];
  /** Decisions waiting to be graded (grading runs just after the action so the table stays snappy). */
  private pending: { view: TableView; action: PlayerAction }[] = [];

  constructor(settings: GameSettings, opts: { resume?: boolean } = {}) {
    this.settings = settings;
    this.prefs = loadJSON(KEYS.prefs, DEFAULT_PREFS);
    this.history = loadHistory();
    this.stats = loadJSON(KEYS.stats, EMPTY_STATS);
    const saved = opts.resume ? loadJSON<SavedSession | null>(KEYS.session, null) : null;
    if (saved && saved.players?.length) {
      this.settings = saved.settings;
      this.players = saved.players;
      this.buttonSeat = saved.buttonSeat;
      this.handNumber = saved.handNumber;
      this.tournamentHands = saved.tournamentHands;
      if (saved.hand && saved.hand.phase !== undefined && saved.startStacks) {
        this.hand = saved.hand;
        this.startStacks = saved.startStacks;
        this.grades = saved.grades ?? [];
        this.status = 'playing';
      } else if (this.settings.mode === 'cash' && this.players[0].stack === 0) this.status = 'need-rebuy';
    } else {
      this.seatPlayers();
      if (this.settings.mode === 'sng') this.stats = { ...this.stats, sngPlayed: this.stats.sngPlayed + 1 };
    }
    this.publish();
  }

  private seatPlayers() {
    const s = this.settings;
    const names = shuffle(BOT_NAMES);
    const styles = shuffle(PERSONALITIES);
    this.players = Array.from({ length: s.seats }, (_, seat) => ({
      id: seat === 0 ? HERO_ID : `bot${seat}`,
      name: seat === 0 ? s.playerName || 'You' : names[seat - 1],
      seat,
      stack: s.startingStack,
      isHuman: seat === 0,
      personality: seat === 0 ? null : styles[(seat - 1) % styles.length],
      busted: false,
      finish: null,
    }));
    this.buttonSeat = secureRandomInt(s.seats);
    // startNextHand moves the button forward once, so step it back.
    this.buttonSeat = (this.buttonSeat - 1 + s.seats) % s.seats;
  }

  subscribe(fn: (s: Snapshot) => void): () => void {
    this.listeners.add(fn);
    fn(this.snapshot);
    return () => this.listeners.delete(fn);
  }

  getSnapshot = () => this.snapshot;

  setPrefs(p: Partial<Preferences>) {
    this.prefs = { ...this.prefs, ...p };
    saveJSON(KEYS.prefs, this.prefs);
    // Other switches must not un-pause a hand being reviewed.
    if (this.status === 'hand-over' && ('autoDeal' in p || 'speed' in p)) this.scheduleAutoDeal();
    this.publish();
  }

  private level() {
    return this.settings.mode === 'sng' ? Math.floor(this.tournamentHands / this.settings.handsPerLevel) : 0;
  }

  private blinds() {
    return this.settings.mode === 'sng'
      ? sngBlinds(this.level(), this.settings.smallBlind, this.settings.bigBlind)
      : { sb: this.settings.smallBlind, bb: this.settings.bigBlind };
  }

  private delay(ms: number) {
    return ms * this.prefs.speed;
  }

  private clearTimer() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  destroy() {
    this.clearTimer();
    this.listeners.clear();
  }

  private publish() {
    const lvl = this.level();
    this.snapshot = {
      settings: this.settings,
      prefs: this.prefs,
      players: this.players.map((p) => ({ ...p })),
      view: this.hand ? viewFor(this.hand, HERO_ID) : null,
      status: this.status,
      level: lvl,
      blinds: this.blinds(),
      handsUntilLevel: this.settings.mode === 'sng' ? this.settings.handsPerLevel - (this.tournamentHands % this.settings.handsPerLevel) : 0,
      thinkingId: this.thinkingId,
      history: this.history,
      stats: this.stats,
      lastRecord: this.lastRecord,
      sngResult: this.sngResult,
      autoDealAt: this.autoDealAt,
      grades: this.grades,
    };
    for (const fn of this.listeners) fn(this.snapshot);
  }

  /** Start playing: pick up a saved hand where it stopped, or deal a new one. */
  begin() {
    if (this.status === 'playing') this.schedule(this.delay(600));
    else this.nextHand();
  }

  /** Deal the next hand. */
  nextHand() {
    if (this.status === 'playing' || this.status === 'need-rebuy' || this.status === 'sng-over') return;
    this.clearTimer();
    this.autoDealAt = null;
    const active = this.players.filter((p) => !p.busted && p.stack > 0);
    if (active.length < 2) return;
    // Move the button to the next seat with chips.
    const n = this.players.length;
    let b = this.buttonSeat;
    for (let k = 0; k < n; k++) {
      b = (b + 1) % n;
      if (!this.players[b].busted && this.players[b].stack > 0) break;
    }
    this.buttonSeat = b;
    const dealt: HandSeat[] = active.map((p) => ({ id: p.id, name: p.name, seat: p.seat, stack: p.stack, showLosers: p.isHuman ? this.prefs.showLosers : false }));
    const buttonIdx = dealt.findIndex((p) => p.seat === b);
    const { sb, bb } = this.blinds();
    this.handNumber++;
    this.startStacks = Object.fromEntries(dealt.map((p) => [p.id, p.stack]));
    this.hand = startHand({ smallBlind: sb, bigBlind: bb, ante: 0 }, dealt, buttonIdx, { handNumber: this.handNumber });
    this.status = 'playing';
    this.lastRecord = null;
    this.grades = [];
    this.pending = [];
    this.saveSession();
    this.publish();
    this.schedule(this.delay(600));
  }

  /** Your action. Throws (and changes nothing) if illegal. */
  act(action: PlayerAction) {
    if (!this.hand || this.status !== 'playing') return;
    const toAct = this.hand.toAct === null ? null : this.hand.players[this.hand.toAct];
    if (!toAct || toAct.id !== HERO_ID) return;
    const before = viewFor(this.hand, HERO_ID);
    this.hand = applyAction(this.hand, action);
    this.pending.push({ view: before, action });
    this.saveSession();
    this.publish();
    this.schedule(this.delay(350));
    if (this.prefs.coach !== 'off') setTimeout(() => this.flushGrades(true), 0);
  }

  private styles(): Record<string, string | undefined> {
    return Object.fromEntries(this.players.map((p) => [p.id, p.personality?.style]));
  }

  /** Grade any decisions still waiting. */
  private flushGrades(publish: boolean) {
    if (!this.pending.length) return;
    const styles = this.styles();
    for (const { view, action } of this.pending.splice(0)) {
      try {
        this.grades = [...this.grades, gradeDecision(view, HERO_ID, action, styles)];
      } catch {
        /* never let the coach break the game */
      }
    }
    if (publish) {
      this.saveSession();
      this.publish();
    }
  }

  private schedule(ms: number) {
    this.clearTimer();
    this.timer = setTimeout(() => this.step(), ms);
  }

  /** Advance whatever comes next: a bot decision, a new street, or the end of the hand. */
  private step() {
    const s = this.hand;
    if (!s || this.status !== 'playing') return;
    if (s.phase === 'complete') return this.finishHand();
    if (s.phase === 'between-streets') {
      this.hand = advanceStreet(s);
      this.saveSession();
      this.publish();
      const pause = this.hand.runout ? 1300 : 750;
      return this.schedule(this.delay(this.hand.phase === 'complete' ? 900 : pause));
    }
    const actor = s.players[s.toAct!];
    if (actor.id === HERO_ID) return; // wait for the UI
    if (this.thinkingId !== actor.id) {
      this.thinkingId = actor.id;
      this.publish();
      return this.schedule(this.delay(thinkTime()));
    }
    const bot = this.players.find((p) => p.id === actor.id)!;
    const action = decide({ view: viewFor(s, actor.id), personality: bot.personality ?? PERSONALITIES[4], difficulty: this.settings.difficulty });
    this.thinkingId = null;
    this.hand = applyAction(s, action);
    this.saveSession();
    this.publish();
    this.schedule(this.delay(300));
  }

  private finishHand() {
    const s = this.hand!;
    this.thinkingId = null;
    for (const p of s.players) this.players.find((t) => t.id === p.id)!.stack = p.stack;
    if (this.prefs.coach !== 'off') this.flushGrades(false);
    const record = buildRecord(s, HERO_ID, this.startStacks, this.settings.mode, this.prefs.revealAfterHand, this.styles(), this.grades);
    if (s.players.some((p) => p.id === HERO_ID)) {
      this.stats = addHand(this.stats, record);
      this.history = [record, ...this.history].slice(0, HISTORY_LIMIT);
      saveMistakesFrom(record);
    }
    this.lastRecord = record;
    this.status = 'hand-over';

    if (this.settings.mode === 'cash') {
      for (const p of this.players) if (!p.isHuman && p.stack === 0) p.stack = this.settings.startingStack;
      if (this.players[0].stack === 0) this.status = 'need-rebuy';
    } else {
      this.tournamentHands++;
      const remaining = () => this.players.filter((p) => !p.busted).length;
      // Players who bust on the same hand: the one who started the hand with more chips places higher.
      const newlyBusted = this.players.filter((p) => !p.busted && p.stack === 0)
        .sort((a, b) => (this.startStacks[a.id] ?? 0) - (this.startStacks[b.id] ?? 0));
      for (const p of newlyBusted) {
        p.finish = remaining();
        p.busted = true;
      }
      const hero = this.players[0];
      if (hero.busted || remaining() === 1) {
        const place = hero.busted ? hero.finish! : 1;
        this.sngResult = { place, of: this.players.length };
        this.status = 'sng-over';
        this.stats = {
          ...this.stats,
          sngWins: this.stats.sngWins + (place === 1 ? 1 : 0),
          sngBestFinish: this.stats.sngBestFinish === null ? place : Math.min(this.stats.sngBestFinish, place),
        };
      }
    }
    saveJSON(KEYS.stats, this.stats);
    saveJSON(KEYS.history, this.history);
    this.saveSession();
    this.scheduleAutoDeal();
    this.publish();
  }

  private scheduleAutoDeal() {
    this.clearTimer();
    this.autoDealAt = null;
    if (this.status !== 'hand-over' || !this.prefs.autoDeal) return;
    const ms = this.delay(4200);
    this.autoDealAt = Date.now() + ms;
    this.timer = setTimeout(() => this.nextHand(), ms);
  }

  /** Pause auto-deal (e.g. while reviewing the hand). */
  holdAutoDeal() {
    if (this.status !== 'hand-over') return;
    this.clearTimer();
    this.autoDealAt = null;
    this.publish();
  }

  rebuy() {
    if (this.status !== 'need-rebuy') return;
    this.players[0].stack = this.settings.startingStack;
    this.stats = { ...this.stats, rebuys: this.stats.rebuys + 1 };
    saveJSON(KEYS.stats, this.stats);
    this.status = 'hand-over';
    this.saveSession();
    this.publish();
    this.nextHand();
  }

  private saveSession() {
    if (this.status === 'sng-over') {
      try { localStorage.removeItem(KEYS.session); } catch { /* ignore */ }
      return;
    }
    const data: SavedSession = {
      settings: this.settings, players: this.players, buttonSeat: this.buttonSeat,
      handNumber: this.handNumber, tournamentHands: this.tournamentHands,
      ...(this.status === 'playing' ? { hand: this.hand, startStacks: this.startStacks, grades: this.grades } : {}),
    };
    saveJSON(KEYS.session, data);
  }

  static clearSession() {
    try { localStorage.removeItem(KEYS.session); } catch { /* ignore */ }
  }

  static resetStats() {
    saveJSON(KEYS.stats, EMPTY_STATS);
    saveJSON(KEYS.history, []);
  }
}
