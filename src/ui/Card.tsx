import { RANK_CHARS, SUIT_NAMES, SUIT_SYMBOLS, rankOf, suitOf, type Card as CardT } from '../engine/cards';

const rankLabel = (r: number) => (r === 10 ? '10' : RANK_CHARS[r - 2]);

export function Card({
  card, size = 'md', dim = false, glow = false, delay = 0, fourColor = false, className = '',
}: {
  card: CardT | null;
  size?: 'sm' | 'md' | 'lg';
  dim?: boolean;
  glow?: boolean;
  /** Deal-in animation delay, ms. */
  delay?: number;
  fourColor?: boolean;
  className?: string;
}) {
  const style = { animationDelay: `${delay}ms` };
  if (card === null) return <div className={`card back ${size} ${className}`} style={style} aria-label="face-down card" />;
  const r = rankOf(card);
  const s = suitOf(card);
  const color = fourColor ? `suit4-${s}` : s === 1 || s === 2 ? 'red' : 'black';
  return (
    <div
      className={`card face ${size} ${color} ${dim ? 'dim' : ''} ${glow ? 'glow' : ''} ${className}`}
      style={style}
      aria-label={`${rankLabel(r)} of ${SUIT_NAMES[s]}`}
    >
      <span className="c-rank">{rankLabel(r)}</span>
      <span className="c-suit">{SUIT_SYMBOLS[s]}</span>
      <span className="c-pip">{SUIT_SYMBOLS[s]}</span>
    </div>
  );
}

export function cardText(c: CardT): string {
  return rankLabel(rankOf(c)) + SUIT_SYMBOLS[suitOf(c)];
}
