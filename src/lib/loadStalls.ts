import type { Stall } from '../types';

/**
 * Step 1 has no database yet. Development shows labelled examples; a production
 * build has no stalls at all, and the examples are left out of the bundle.
 */
export async function loadStalls(): Promise<Stall[]> {
  if (import.meta.env.DEV) {
    const { exampleStalls } = await import('../dev/exampleStalls');
    return exampleStalls();
  }
  return [];
}
