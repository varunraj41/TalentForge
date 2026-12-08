/**
 * A small deterministic PRNG. Assessment options are shuffled with it, seeded
 * on (trainee, assessment, attempt, question), so a reload shows the same
 * order; the simulated validation client uses it so a request key always
 * produces the same outcome.
 */
export interface SeededRng {
  next(): number
  int(maxExclusive: number): number
}

export function createSeededRng(seed: string): SeededRng {
  let h = 2166136261 >>> 0
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  let state = h || 0x9e3779b9
  const next = () => {
    state ^= state << 13
    state >>>= 0
    state ^= state >>> 17
    state ^= state << 5
    state >>>= 0
    return state / 0x100000000
  }
  return { next, int: (maxExclusive) => Math.floor(next() * maxExclusive) }
}

export function shuffleSeeded<T>(items: readonly T[], rng: SeededRng): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}
