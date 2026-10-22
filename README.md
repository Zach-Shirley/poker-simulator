# Poker Simulator

No-Limit Texas Hold'em in the browser against bots, built as a single-player practice table. Play chips only: no real money, no accounts, no server.

**Play:** https://poker-simulator-alpha.vercel.app

- **Cash game**: fixed blinds, 2 to 9 seats, rebuy when you bust.
- **Sit-and-go**: everyone starts equal, blinds rise every few hands, last player standing wins.
- **Bots** with six play styles (tight-aggressive, loose-aggressive, tight-passive, calling station, balanced, maniac) and three difficulty levels.
- **Every poker term has a "?"** (positions like BTN/SB/BB/UTG/HJ/CO, actions, pots, showdown and more) that opens a short plain-English definition. A full glossary sits in the side panel.
- **Showdowns highlight the winning five cards** and name the hand ("Full House, Kings full of Sevens").
- **Coach** that grades every decision you make (live, or only in the hand review):
  - Preflop against standard-style starting-hand charts for your seat and the action in front of you.
  - After the flop by your equity against each opponent's *likely range*, estimated from their seat, their visible play style and every bet, call and check they made, compared with the pot odds you were getting. It shows the range breakdown (two pair or better / one pair / draws / nothing) and why.
- **Preflop trainer**: rapid-fire spots (open, facing a raise, facing a 3-bet, limpers) for 6 seats, 9 seats or heads-up, graded instantly with the 13×13 range chart, plus a chart browser.
- **Leak report** in Stats (VPIP, PFR, aggression, showdown rates, river calls, most common coach mistakes) and **history export** to a JSON file.
- **Hand history** for the last 150 hands, **stats** (VPIP, PFR, showdown win rate, cash net and more), an optional **equity hint**, a training option that reveals bot cards in history, a four-color deck, crimson or green felt, sounds and speed settings. All of it is saved in your browser.

## Controls

| Key | Action |
|---|---|
| F | Fold |
| C, K or Space | Check / call |
| R, B or Enter | Bet / raise the selected amount |
| A | All-in |
| 1 / 2 / 3 | Size to ½ pot / ⅔ pot / pot |
| ↑ / ↓ | Raise amount up or down by one big blind |
| N | Deal the next hand |

## Rules implemented

The engine (`src/engine/`) follows standard No-Limit Hold'em rules:

- **Deck**: one 52-card deck, shuffled with Fisher-Yates using `crypto.getRandomValues` and rejection sampling (no modulo bias). Cards are dealt one at a time from the left of the button, and a card is burned before the flop, turn and river.
- **Blinds and order**: small blind left of the button, big blind next. Preflop action starts left of the big blind, and the big blind gets its option. After the flop, action starts with the first active player left of the button. Heads-up, the button posts the small blind, acts first preflop and last after.
- **Raises**: the minimum bet is one big blind. A raise must be at least the last full bet or raise. An all-in raise smaller than a full raise does not reopen betting for players who already acted, unless several short all-ins add up to a full raise (the TDA "facing a full raise" rule). You can't raise when every opponent is all-in.
- **Short blinds**: players must still call the full big blind when the big blind is all-in for less.
- **Pots**: uncalled bets are returned. Main and side pots are built from each player's total contribution, and folded chips stay in the pot. Ties split evenly, and odd chips go to the first tied winner left of the button.
- **Showdown**: the last bettor or raiser on the river shows first. If the river was checked through, the first live player left of the button shows first. Later players show only if they win or tie part of a pot; otherwise they muck, unless you turn on "show my losing hands". In an all-in runout every hand is tabled.
- **Hand ranking**: a direct 7-card evaluator. Ace-low wheel straights count and there are no wraparound straights. Kickers are compared to the fifth card.
- **Button**: a simplified moving button that steps to the next seat with chips, like most online sites. The dead-button rule is not used.

## How it's built

- `src/engine/`: a pure rules engine. Every function returns a new state.
  - `viewFor(state, playerId)` produces exactly what one player may see: their own cards and any shown hands, with no deck and no burn cards.
  - Bots decide from that same view, so they can't peek.
  - It's also the seam a multiplayer version would use: a server would hold the state and send each client its view.
- `src/bots/`: Chen-formula preflop ranges adjusted by position and personality, then Monte Carlo equity against random hands after the flop, with pot odds, bet-size reads and difficulty-scaled noise.
- `src/host/table.ts`: the local "host". It owns the hand, runs bot turns on timers, moves the button, handles rebuys and the sit-and-go blind schedule, and records history and stats.
- `src/coach/`: the coach.
  - `preflop.ts` holds the charts and grading.
  - `villain.ts` holds the range model: hands ranked by a precomputed equity order, ranges narrowed street by street through bets, calls and checks.
  - `review.ts` grades postflop decisions with Monte Carlo equity against weighted ranges.
  - `drill.ts` builds trainer spots by actually playing the actions before you through the engine.
  - `leaks.ts` computes the leak report.
- `src/ui/`: React components. The UI only ever reads your `TableView`.

## Development

```bash
npm install
npm run dev     # http://127.0.0.1:5380
npm test        # vitest
npm run build
```

The test suite covers:

- **Deck**: uniformity (chi-square over card positions) and no duplicates.
- **Evaluator**: every hand category, kicker edge cases, and agreement with a brute-force reference over 30,000 random hands.
- **Rules**: betting order for 6-handed, 4-handed and heads-up play, min-raises, short all-ins that do and don't reopen betting, side pots, uncalled bets, split pots with odd chips, short blinds, antes and showdown order.
- **Simulation**: 10,000 hands of random legal play checking chip conservation and card uniqueness, plus 1,500 bot-vs-bot hands that must make only legal moves.
- **Coach**: range notation, chart consistency (tighter positions are subsets of looser ones), spot detection, preflop grading, range narrowing, equity against ranges, and drill generation.
- **Host**: button movement, sit-and-go completion with unique finishing places, and heads-up.

## Limits

- Everything runs in your browser. Someone opening developer tools could read the deck in memory. That's fine for a single-player trainer, and it would move to a server for real multiplayer.
- Bots are solid heuristics, not solvers. Their equity is estimated against random hands, so they don't model ranges, and strong players will find leaks.
- The equity hint is also against random hands. Treat it as a rough guide.
- The coach is a teaching model, not a solver. Preflop charts are simplified 100-big-blind charts, and short stacks (15 BB or less) use simple shove-or-fold ranges. Opponent ranges come from rules of thumb, so postflop grades are good guidance with real uncertainty, especially in multi-way pots.
- The bots don't play from the same charts the coach teaches, so the coach's range estimates are a typical player's, adjusted for each bot's style.
- No straddles, and no antes in the built-in modes; the engine supports antes.
- If you refresh mid-hand, that hand is lost and the table resumes from the last finished hand.
- Desktop is the target. The layout works on narrow screens but isn't tuned for phones.

## Credits

Directed by Zach Shirley. Designed and coded with heavy AI assistance (Claude), including the rules engine, bots, UI and tests. Verified with the automated test suite and by playing hands in the browser.
