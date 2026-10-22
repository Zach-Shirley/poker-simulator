import { describe, expect, it } from 'vitest';
import { breakdown } from '../src/ui/Chips';

describe('chip breakdown', () => {
  it('uses the fewest chips and adds up exactly', () => {
    expect(breakdown(10)).toEqual([{ v: 5, n: 2 }]);
    expect(breakdown(35)).toEqual([{ v: 25, n: 1 }, { v: 5, n: 2 }]);
    expect(breakdown(1337)).toEqual([{ v: 1000, n: 1 }, { v: 100, n: 3 }, { v: 25, n: 1 }, { v: 5, n: 2 }, { v: 1, n: 2 }]);
    for (let a = 0; a < 5000; a += 7) expect(breakdown(a).reduce((t, p) => t + p.v * p.n, 0)).toBe(a);
  });
});
