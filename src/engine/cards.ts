// A card is an integer 0..51. rank = 2..14 (14 = ace), suit = 0..3.
export type Card = number;

export const SUITS = ['c', 'd', 'h', 's'] as const;
export const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'] as const;
export const SUIT_NAMES = ['clubs', 'diamonds', 'hearts', 'spades'] as const;
export const RANK_CHARS = '23456789TJQKA';

export const rankOf = (c: Card): number => (c >> 2) + 2;
export const suitOf = (c: Card): number => c & 3;
export const makeCard = (rank: number, suit: number): Card => ((rank - 2) << 2) | suit;

export function cardToString(c: Card): string {
  return RANK_CHARS[rankOf(c) - 2] + SUITS[suitOf(c)];
}

/** Parse "As", "Td", "9h" etc. Used by tests and hand history. */
export function parseCard(s: string): Card {
  const r = RANK_CHARS.indexOf(s[0].toUpperCase());
  const su = SUITS.indexOf(s[1].toLowerCase() as (typeof SUITS)[number]);
  if (r < 0 || su < 0 || s.length !== 2) throw new Error(`Bad card: ${s}`);
  return makeCard(r + 2, su);
}

export function parseCards(s: string): Card[] {
  return s.trim().split(/\s+/).filter(Boolean).map(parseCard);
}

const RANK_NAMES: Record<number, [string, string]> = {
  2: ['Two', 'Twos'], 3: ['Three', 'Threes'], 4: ['Four', 'Fours'], 5: ['Five', 'Fives'],
  6: ['Six', 'Sixes'], 7: ['Seven', 'Sevens'], 8: ['Eight', 'Eights'], 9: ['Nine', 'Nines'],
  10: ['Ten', 'Tens'], 11: ['Jack', 'Jacks'], 12: ['Queen', 'Queens'], 13: ['King', 'Kings'], 14: ['Ace', 'Aces'],
};
export const rankName = (r: number, plural = false): string => RANK_NAMES[r][plural ? 1 : 0];
