export interface Rng {
  next: () => number;
  int: (max: number) => number;
  pick: <T>(items: T[]) => T;
  shuffle: <T>(items: T[]) => T[];
  chance: (numerator: number, denominator: number) => boolean;
  state: () => number;
}

export function createRng(seed: number, state?: number): Rng {
  let t = (state ?? seed) >>> 0;

  const next = () => {
    t += 0x6D2B79F5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    int: (max: number) => (max <= 0 ? 0 : Math.floor(next() * max)),
    pick: <T,>(items: T[]) => items[Math.floor(next() * items.length)],
    shuffle: <T,>(items: T[]) => {
      const copy = [...items];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    },
    chance: (numerator: number, denominator: number) => next() < numerator / denominator,
    state: () => t >>> 0,
  };
}

export function randomSeed(): number {
  return (Math.floor(Math.random() * 0x100000000) >>> 0) || 1;
}
