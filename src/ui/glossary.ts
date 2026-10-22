/** Plain-English definitions for every poker term the table shows. Keys are matched case-insensitively. */
export interface GlossaryEntry {
  term: string;
  short: string;
  more?: string;
}

const entries: GlossaryEntry[] = [
  { term: 'BTN', short: 'Button (dealer). The best seat: you act last on every street after the flop.', more: 'The white "D" disc marks it. It moves one seat to the left after every hand, so everyone takes a turn.' },
  { term: 'BTN/SB', short: 'Heads-up (two players): the button also posts the small blind.', more: 'With two players the button acts first before the flop and last after it.' },
  { term: 'SB', short: 'Small blind. The seat left of the button. Puts in half the big blind before the cards are dealt.', more: 'Blinds are forced bets that make sure there is always something to win. The small blind acts first on every street after the flop, which is a disadvantage.' },
  { term: 'BB', short: 'Big blind. Two seats left of the button. Puts in one full "big blind" before the cards are dealt.', more: 'The big blind acts last before the flop. If nobody raises, the big blind gets the "option" to check or raise. Bet sizes are often measured in big blinds (e.g. "100 BB stack").' },
  { term: 'UTG', short: 'Under the gun. First to act before the flop (left of the big blind).', more: 'Acting first is hard because everyone behind you can still raise, so players usually play their tightest range here.' },
  { term: 'UTG+1', short: 'The seat directly after under the gun. Still early position.' },
  { term: 'MP', short: 'Middle position. Seats between early position and the hijack.' },
  { term: 'LJ', short: 'Lojack. Three seats right of the button.', more: 'Positions are named counting back from the button: CO (1 right), HJ (2 right), LJ (3 right).' },
  { term: 'HJ', short: 'Hijack. Two seats right of the button. A late-ish position.' },
  { term: 'CO', short: 'Cutoff. The seat right of the button. Second-best position.', more: 'Called the cutoff because raising here can "cut off" the button from stealing the blinds.' },
  { term: 'Straddle', short: 'An optional blind of 2x the big blind posted by the player under the gun before the deal.', more: 'The straddler acts last before the flop. This table does not use straddles yet; it is a home-game and live-casino custom.' },
  { term: 'Ante', short: 'A small forced bet everyone (or just the big blind) puts in before the deal. Common in later tournament levels.' },
  { term: 'Blinds', short: 'Forced bets posted by the small blind and big blind before cards are dealt.' },
  { term: 'Position', short: 'Where you sit relative to the button. Acting later means you see what others did first, which is a big advantage.' },
  { term: 'Preflop', short: 'The first betting round, after everyone gets two hole cards and before any community cards.' },
  { term: 'Flop', short: 'The first three community cards, dealt face up together. Followed by a betting round.' },
  { term: 'Turn', short: 'The fourth community card. Followed by a betting round.' },
  { term: 'River', short: 'The fifth and final community card. Followed by the last betting round, then the showdown.' },
  { term: 'Board', short: 'The community cards in the middle that everyone shares.' },
  { term: 'Hole cards', short: 'Your two private cards. You make the best five-card hand from these plus the five board cards.' },
  { term: 'Burn', short: 'The dealer discards the top card face down before each street. It keeps anyone from glimpsing the next card.' },
  { term: 'Check', short: 'Pass the action without betting. Only allowed if nobody has bet yet this round.' },
  { term: 'Call', short: 'Match the current bet.' },
  { term: 'Bet', short: 'Put chips in when nobody has bet yet this round. The minimum bet is one big blind.' },
  { term: 'Raise', short: 'Increase the current bet. In no-limit, a raise must be at least as big as the previous bet or raise.', more: 'Example: blinds 5/10, someone raises to 30 (a raise of 20). The next raise must be to at least 50.' },
  { term: 'Min-raise', short: 'The smallest legal raise: the current bet plus the size of the last bet or raise.' },
  { term: 'Re-raise', short: 'A raise after someone else already raised. A "3-bet" is the first re-raise before the flop (the big blind counts as bet 1).' },
  { term: 'Fold', short: 'Give up your hand and any chips you have already put in.' },
  { term: 'All-in', short: 'Bet every chip you have. You can only win from each opponent as much as you put in; the rest forms a side pot.', more: 'An all-in that is smaller than a full raise does not let players who already acted re-raise.' },
  { term: 'Pot', short: 'All the chips bet so far in this hand.' },
  { term: 'Main pot', short: 'The pot everyone still in the hand can win.' },
  { term: 'Side pot', short: 'Extra chips bet after a player went all-in. Only players who put chips into it can win it.' },
  { term: 'Uncalled bet', short: 'If nobody matches part of a bet, those chips go straight back to the bettor.' },
  { term: 'Showdown', short: 'After the last betting round, remaining players reveal hands and the best five-card hand wins.', more: 'The last player to bet or raise on the river shows first. If everyone checked, the first player left of the button shows first. Players who cannot win may muck (hide) their cards.' },
  { term: 'Muck', short: 'Throw your cards away face down without showing them.' },
  { term: 'Split pot', short: 'Tied hands split the pot evenly. A leftover odd chip goes to the tied winner closest to the left of the button.' },
  { term: 'Kicker', short: 'A side card that breaks ties between hands of the same type. AK beats AQ on an A-7-4-2-9 board because of the king kicker.' },
  { term: 'No-Limit', short: 'You may bet any amount up to everything in front of you, at any time.' },
  { term: 'Stack', short: 'The chips a player has in front of them.' },
  { term: 'Pot odds', short: 'The price of a call versus the pot. Calling 50 into a pot of 150 means risking 50 to win 200: you need to win 25% of the time.' },
  { term: 'Equity', short: 'Your share of the pot if all the cards were dealt out right now. 60% equity means you win about 60% of the time.', more: 'The hint and the coach estimate it against each opponent’s likely range (what their seat, style and bets suggest). The smaller "vs random" number assumes they could hold any two cards, which overrates your hand when someone bets big.' },
  { term: 'VPIP', short: 'Voluntarily put money in pot: how often you call or raise before the flop (blinds don\'t count). Solid players are around 20-28% at 6 seats.' },
  { term: 'PFR', short: 'Preflop raise: how often you raise before the flop. Close to VPIP means aggressive; far below means you call a lot.' },
  { term: 'Cash game', short: 'Chips represent fixed value, blinds never change and you can rebuy when you run out.' },
  { term: 'Sit-and-go', short: 'A small single-table tournament. Everyone starts equal, blinds rise on a schedule, and you play until one player has all the chips.' },
  { term: 'Range', short: 'All the hands a player could have in a spot, based on how they played. Thinking in ranges instead of one guess is the core poker skill.' },
];

const byKey = new Map(entries.map((e) => [e.term.toLowerCase(), e]));

export function lookup(term: string): GlossaryEntry | undefined {
  return byKey.get(term.toLowerCase());
}

export const GLOSSARY = entries;
