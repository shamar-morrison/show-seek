/**
 * Groups a long show's plays into parts of at most `max` plays, for the file imports (TV Time,
 * Simkl, Showly). Cuts fall at season boundaries where possible and never between two plays of
 * one episode: each part is merged on its own, so an episode split across parts would find its
 * earlier plays "already there" and lose the rest (docs/file-import-episode-rewatches-plan.md).
 */
export function groupPlaysForParts<P extends { episode: number; season: number }>(
  plays: readonly P[],
  max: number
): P[][] {
  const sorted = [...plays].sort((a, b) => a.season - b.season || a.episode - b.episode);

  // Runs of one episode's plays.
  const runs: P[][] = [];
  for (const play of sorted) {
    const run = runs[runs.length - 1];
    if (run && run[0].season === play.season && run[0].episode === play.episode) {
      run.push(play);
    } else {
      runs.push([play]);
    }
  }

  const seasonSizes = new Map<number, number>();
  for (const play of sorted) {
    seasonSizes.set(play.season, (seasonSizes.get(play.season) ?? 0) + 1);
  }

  const groups: P[][] = [];
  let group: P[] = [];
  const cut = () => {
    if (group.length > 0) groups.push(group);
    group = [];
  };
  for (const run of runs) {
    const crossesSeason = group.length > 0 && group[group.length - 1].season !== run[0].season;
    if (
      group.length + run.length > max ||
      (crossesSeason && group.length + (seasonSizes.get(run[0].season) ?? 0) > max)
    ) {
      cut();
    }
    // One episode with more plays than a part holds (not seen in real data) is cut at `max`.
    for (let start = 0; start < run.length; start += max) {
      if (start > 0) cut();
      group.push(...run.slice(start, start + max));
    }
  }
  cut();
  return groups;
}
