import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { lookup } from './glossary';

interface Open {
  term: string;
  x: number;
  y: number;
}

const Ctx = createContext<(o: Open | null) => void>(() => {});

/** Provides the single floating definition popover. */
export function GlossaryProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(null);
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(null);
    const t = setTimeout(() => window.addEventListener('mousedown', close));
    window.addEventListener('keydown', esc);
    return () => {
      clearTimeout(t);
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);
  const entry = open ? lookup(open.term) : undefined;
  // Keep the popover on screen.
  const left = open ? Math.min(Math.max(12, open.x - 150), window.innerWidth - 320) : 0;
  const below = open ? open.y < window.innerHeight * 0.6 : true;
  return (
    <Ctx.Provider value={setOpen}>
      {children}
      {open && entry && (
        <div
          ref={ref}
          className="term-pop"
          role="dialog"
          style={below ? { left, top: open.y + 14 } : { left, bottom: window.innerHeight - open.y + 14 }}
        >
          <div className="term-pop-title">{entry.term}</div>
          <p>{entry.short}</p>
          {entry.more && <p className="term-pop-more">{entry.more}</p>}
        </div>
      )}
    </Ctx.Provider>
  );
}

/** A poker term with a small "?" that opens its definition. */
export function Term({ k, children, className }: { k: string; children?: ReactNode; className?: string }) {
  const setOpen = useContext(Ctx);
  if (!lookup(k)) return <span className={className}>{children ?? k}</span>;
  return (
    <span className={`term ${className ?? ''}`}>
      {children ?? k}
      <button
        type="button"
        className="term-q"
        aria-label={`What does ${k} mean?`}
        onClick={(e) => {
          e.stopPropagation();
          const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
          setOpen({ term: k, x: r.left + r.width / 2, y: r.top + r.height / 2 });
        }}
      >
        ?
      </button>
    </span>
  );
}

/** Just the "?" button, for placing next to a control that can't contain it. */
export function HelpQ({ k }: { k: string }) {
  const setOpen = useContext(Ctx);
  if (!lookup(k)) return null;
  return (
    <button
      type="button"
      className="term-q standalone"
      aria-label={`What does ${k} mean?`}
      onClick={(e) => {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        setOpen({ term: k, x: r.left + r.width / 2, y: r.top + r.height / 2 });
      }}
    >
      ?
    </button>
  );
}
