import { useEffect, useMemo, useRef, useState } from 'react';
import type { PlayerAction } from '../engine/types';
import type { TableView } from '../engine/view';
import { HelpQ, Term } from './Term';
import { chips } from './format';

interface Props {
  view: TableView;
  onAct: (a: PlayerAction) => void;
}

export function ActionBar({ view, onAct }: Props) {
  const la = view.legal!;
  const bb = view.config.bigBlind;
  const [amount, setAmount] = useState(la.minRaiseTo);
  const inputRef = useRef<HTMLInputElement>(null);

  // Reset the raise amount each time it becomes our turn.
  const turnKey = `${view.handNumber}-${view.street}-${view.events.length}`;
  useEffect(() => setAmount(la.minRaiseTo), [turnKey, la.minRaiseTo]);

  const clamp = (x: number) => Math.max(la.minRaiseTo, Math.min(la.maxRaiseTo, Math.round(x)));
  // Slider, presets and arrow keys land on tidy numbers: steps of 5, or 10 from 100 up
  // (never smaller than the small blind). The minimum and all-in stay reachable exactly.
  const snap = (x: number) => {
    if (x >= la.maxRaiseTo) return la.maxRaiseTo;
    if (x <= la.minRaiseTo) return la.minRaiseTo;
    const step = Math.max(x >= 100 ? 10 : 5, view.config.smallBlind);
    return clamp(Math.round(x / step) * step);
  };
  const presets = useMemo(() => {
    // Pot-sized raise: call first, then raise the size of the pot after the call.
    const potAfterCall = view.pot + la.callAmount;
    const make = (f: number) => snap(view.currentBet + f * potAfterCall);
    return [
      { label: '½ Pot', key: '1', to: make(0.5) },
      { label: '⅔ Pot', key: '2', to: make(2 / 3) },
      { label: 'Pot', key: '3', to: make(1) },
      { label: 'All-in', key: 'A', to: la.maxRaiseTo },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.pot, la.callAmount, view.currentBet, la.minRaiseTo, la.maxRaiseTo]);

  const raise = (to: number) => onAct({ type: la.raiseKind, to: clamp(to) });
  const callOrCheck = () => onAct(la.canCheck ? { type: 'check' } : { type: 'call' });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'number' && e.key !== 'Enter') return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'f' && la.canFold) onAct({ type: 'fold' });
      else if (k === 'c' || k === 'k' || k === ' ') { e.preventDefault(); callOrCheck(); }
      else if ((k === 'r' || k === 'b' || k === 'enter') && la.canRaise) raise(amount);
      else if (k === 'a' && la.canRaise) raise(la.maxRaiseTo);
      else if (k === 'a' && !la.canRaise && la.canCall) onAct({ type: 'call' });
      else if (['1', '2', '3'].includes(k) && la.canRaise) setAmount(presets[Number(k) - 1].to);
      else if (k === 'arrowup' && la.canRaise) { e.preventDefault(); setAmount((x) => snap(x + bb)); }
      else if (k === 'arrowdown' && la.canRaise) { e.preventDefault(); setAmount((x) => snap(x - bb)); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const callAllIn = la.canCall && la.callAmount >= la.stack;
  const raiseAllIn = amount >= la.maxRaiseTo;
  const raiseWord = la.raiseKind === 'bet' ? 'Bet' : 'Raise to';
  const toCallPct = la.canCall ? Math.round((la.callAmount / (view.pot + la.callAmount)) * 100) : 0;

  return (
    <div className="action-bar">
      <div className="ab-info">
        {la.canCall ? (
          <span>
            {chips(la.callAmount)} to call · <Term k="Pot odds">pot odds</Term> {toCallPct}%
          </span>
        ) : (
          <span>No bet to you</span>
        )}
      </div>
      <div className="ab-buttons">
        {la.canFold && (
          <span className="btn-wrap">
            <button className="btn fold" onClick={() => onAct({ type: 'fold' })}>
              Fold <kbd>F</kbd>
            </button>
            <HelpQ k="Fold" />
          </span>
        )}
        <span className="btn-wrap">
          <button className="btn call" onClick={callOrCheck}>
            {la.canCheck ? <>Check <kbd>C</kbd></> : <>{callAllIn ? 'Call all-in' : 'Call'} {chips(la.callAmount)} <kbd>C</kbd></>}
          </button>
          <HelpQ k={la.canCheck ? 'Check' : callAllIn ? 'All-in' : 'Call'} />
        </span>
        {la.canRaise && (
          <span className="btn-wrap">
            <button className="btn raise" onClick={() => raise(amount)}>
              {raiseAllIn ? 'All-in' : raiseWord} {chips(amount)} <kbd>R</kbd>
            </button>
            <HelpQ k={raiseAllIn ? 'All-in' : la.raiseKind === 'bet' ? 'Bet' : 'Raise'} />
          </span>
        )}
      </div>
      {la.canRaise && (
        <div className="ab-sizing">
          <div className="presets">
            {presets.map((p) => (
              <button key={p.label} className={`chip-btn ${amount === p.to ? 'on' : ''}`} onClick={() => setAmount(p.to)} title={`Key ${p.key}`}>
                {p.label}
              </button>
            ))}
          </div>
          <input
            type="range"
            min={la.minRaiseTo}
            max={la.maxRaiseTo}
            step={1}
            value={amount}
            onChange={(e) => setAmount(snap(Number(e.target.value)))}
            aria-label="Raise amount"
          />
          <input
            ref={inputRef}
            type="number"
            className="amt"
            min={la.minRaiseTo}
            max={la.maxRaiseTo}
            value={amount}
            onChange={(e) => setAmount(Number(e.target.value) || la.minRaiseTo)}
            onBlur={() => setAmount((x) => clamp(x))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                raise(amount);
              }
            }}
          />
          <div className="minmax">
            <Term k="Min-raise">min</Term> {chips(la.minRaiseTo)} · max {chips(la.maxRaiseTo)}
          </div>
        </div>
      )}
    </div>
  );
}
