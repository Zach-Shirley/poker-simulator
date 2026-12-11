# Poker Simulator

No-Limit Texas Hold'em in the browser against bots, with a built-in coach that grades your decisions. It's a single-player practice table that uses play chips only: no real money, no accounts and no server.

**Play:** https://poker-simulator-alpha.vercel.app

**Status:** Playable and in active use (October 2026). The full game, coach, preflop trainer and hand replayer are done. The direction from here is a proper poker-learning app: lessons, postflop scenarios, smarter range-aware bots. Built for desktop browsers, and it fits phones too.

![The table at showdown, with the coach note and equity hint](docs/table.jpg)

![The preflop trainer grading a call, with the 13×13 range chart](docs/trainer.jpg)

## Features

- **Cash game**: fixed blinds, 2 to 9 seats, rebuy when you bust.
- **Sit-and-go**: everyone starts equal, blinds rise every few hands, last player standing wins.
- **Bots** with six play styles (tight-aggressive, loose-aggressive, tight-passive, calling station, balanced, maniac) and three difficulty levels.
- **Every poker term has a "?"** (positions like BTN/SB/BB/UTG/HJ/CO, actions, pots, showdown and more) that opens a short plain-English definition. A full glossary sits in the side panel.
- **Showdowns highlight the winning five cards** and name the hand ("Full House, Kings full of Sevens").
- **Coach** that grades every decision you make (live, or only in the hand review):
  - Preflop against standard-style starting-hand charts for your seat and the action in front of you.
  - After the flop by your equity against each opponent's *likely range*, estimated from their seat, their visible play style and every bet, call and check they made, compared with the pot odds you were getting. It shows the range breakdown (two pair or better / one pair / draws / nothing) and why.
- **Preflop trainer**: rapid-fire spots (open, facing a raise, facing a 3-bet, limpers) for 6 seats, 9 seats or heads-up, graded instantly with the 13×13 range chart, plus a chart browser.
- **Hand replayer**: step through any past hand on the table (forward, back, autoplay, or click any line of the action log), with the coach's grade shown at each of your decisions. An optional quiz mode pauses before each of your decisions, asks what you'd do, then shows what you did and the coach's verdict.
- **Eye toggles** in the top bar (also in Settings) show or hide bot play styles, live coach notes and the equity hint. Hide them to practise reading players and spots without help; a hidden coach still grades every decision for your review.
- **Mistake review**: every decision the coach flags is saved in your browser. From the home screen, **Review mistakes** replays each one up to the decision, asks for the right play, then shows the coach's explanation. Answer a spot correctly twice and it counts as learned.
- **Leak report** in Stats (VPIP, PFR, aggression, showdown rates, river calls, most common coach mistakes) and **history export** to a JSON file.
- **Hand history** for the last 150 hands, **stats** (VPIP, PFR, showdown win rate, cash net and more), an optional **equity hint** (the same range-based number the coach uses, plus equity against random hands for comparison), chip stacks for every player and every bet, a home screen with bots playing behind the menu, a training option that reveals bot cards in history, a four-color deck, crimson or green felt, sounds and speed settings. All of it is saved in your browser.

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

## Running it locally

```bash
npm install
npm run dev     # http://127.0.0.1:5380
npm test        # vitest
npm run build
```

Deployment: Vercel builds and deploys every push to `main` (Vite preset, output in `dist`). For a manual deploy, run `vercel --prod` from the project folder.

## Verification

Automated: 99 vitest tests, all passing. They cover:

- **Deck**: uniformity (chi-square over card positions) and no duplicates.
- **Evaluator**: every hand category, kicker edge cases, and agreement with a brute-force reference over 30,000 random hands.
- **Rules**: betting order for 6-handed, 4-handed and heads-up play, min-raises, short all-ins that do and don't reopen betting, side pots, uncalled bets, split pots with odd chips, short blinds, antes and showdown order.
- **Simulation**: 10,000 hands of random legal play checking chip conservation and card uniqueness, plus 1,500 bot-vs-bot hands that must make only legal moves.
- **Replay**: 2,000 random hands rebuilt step by step. Chips add up at every step, final stacks match, opponents' hidden cards never appear, and every one of your decisions gets a step.
- **Chips**: every amount splits into the fewest casino chips and adds up exactly.
- **Equity**: the hint and the coach share one seeded calculation, so the same spot always gives the same number.
- **Coach**: range notation, chart consistency (tighter positions are subsets of looser ones), spot detection, preflop grading, range narrowing, equity against ranges, and drill generation.
- **Host**: resuming a half-played hand after a refresh, button movement, sit-and-go completion with unique finishing places, and heads-up.

The rules engine is the most heavily tested part, because a poker game is only worth playing if the rules are exactly right.

Checked by hand in the browser:
- Full hands in cash and sit-and-go modes.
- Showdown display with the best five cards highlighted.
- The glossary pop-ups and keyboard shortcuts.
- Raise-slider rounding, settings, hand history, the leak report, the trainer and chart browser, and coach notes and hand reviews.
- The live Vercel build.

Zach played two sessions before the coach existed, and has used the trainer since.

Not tested:
- Phones and touch screens.
- Browsers other than Chromium.
- Sound on real speakers.
- Long sessions of more than a few hundred hands.
- Whether the coach's postflop grades match strong human judgement across many spots. Only a small number were checked by eye.

## Known limitations

- Everything runs in your browser. Someone opening developer tools could read the deck in memory. That's fine for a single-player trainer, and it would move to a server for real multiplayer.
- Bots are solid heuristics, not solvers. Their equity is estimated against random hands, so they don't model ranges, and strong players will find leaks.
- Equity numbers are Monte Carlo estimates (3,000 samples, about ±1 point) against *modelled* ranges, so they're only as good as the range model.
- The coach is a teaching model, not a solver. Preflop charts are simplified 100-big-blind charts, and short stacks (15 BB or less) use simple shove-or-fold ranges. Opponent ranges come from rules of thumb, so postflop grades are good guidance with real uncertainty, especially in multi-way pots.
- The bots don't play from the same charts the coach teaches, so the coach's range estimates are a typical player's, adjusted for each bot's style.
- No straddles, and no antes in the built-in modes; the engine supports antes.
- A table in progress is saved after every action, hand included; there's one saved table at a time.
- Phone layout is checked in an emulated 375px browser, not on a real phone. Nine-seat tables are tight on small screens.

## Story

Zach wanted a plain, rules-correct poker game he could play on his computer, with a real 52-card deck, standard chips and the full rulebook. He had mostly played informally with family, so he also asked for every term to be explained in place.

After his first session he shared his stats: 89% of hands played, 11% raised, and 0 of 11 showdowns won. That's the classic beginner "calling station" pattern. His goal shifted from just playing to getting genuinely good at poker. That's why the project grew a coach, a preflop trainer and a leak report built around exactly those leaks. He played a second session soon after and finished well up.

## AI assistance and Zach's role

Built with heavy AI assistance. Claude (Anthropic's coding agent) wrote the code, tests, charts and this README, and ran the browser checks.

Zach directed the project:
- Chose the scope and defaults (No-Limit Hold'em, 6 seats against bots, cash and sit-and-go, the dark crimson look).
- Asked for the "?" term definitions, the best-five-card showdown display, and an engine that could later become multiplayer.
- Set the coaching direction after reviewing his own stats.
- Asked for raise amounts rounded to tidy numbers.
- Caught that the A5s re-raise looked wrong in the charts, which led to bluff hands being marked and explained.
- Playtests and decides what comes next.

## Attribution

- **Font:** [Inter](https://fonts.google.com/specimen/Inter), loaded from Google Fonts under the SIL Open Font License.
- **Sounds:** synthesized in the browser with the Web Audio API. There are no audio files.
- **Other assets:** none. Cards and chips are drawn with CSS.
- **Rules references:** standard No-Limit Hold'em rules, including the Poker TDA re-opening rule for short all-ins. Preflop charts are simplified versions of common published opening ranges, written for teaching.

## License

No license. All rights reserved; source is public to read.
