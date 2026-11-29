/**
 * The order a list screen was showing when it opened Reorder, so a list never ordered by hand
 * starts from what the user just saw. Kept out of the route because a long list's keys would
 * make a very long URL.
 */
const baselines = new Map<string, string[]>();

export function setReorderBaseline(listId: string, itemKeys: string[]): void {
  baselines.set(listId, itemKeys);
}

export function getReorderBaseline(listId: string): string[] | undefined {
  return baselines.get(listId);
}
