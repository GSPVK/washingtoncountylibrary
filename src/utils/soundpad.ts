export interface SoundpadPickResult {
  url: string;
  played: string[];
  cycleComplete: boolean;
}

/**
 * First round: play every sound in the folder exactly once in random order.
 * Once all tracks have been played once, switch to unrestricted random picking.
 */
export function pickSoundpadUrl(
  urls: readonly string[],
  played: readonly string[],
  rng: () => number = Math.random
): SoundpadPickResult | null {
  if (urls.length === 0) return null;

  const playedSet = new Set(played);
  const unplayed = urls.filter((url) => !playedSet.has(url));

  if (unplayed.length > 0) {
    const idx = Math.max(
      0,
      Math.min(unplayed.length - 1, Math.floor(rng() * unplayed.length))
    );
    const url = unplayed[idx];
    const nextPlayed = [...played, url];
    return {
      url,
      played: nextPlayed,
      cycleComplete: nextPlayed.length >= urls.length,
    };
  }

  const idx = Math.max(
    0,
    Math.min(urls.length - 1, Math.floor(rng() * urls.length))
  );
  return {
    url: urls[idx],
    played: [...played],
    cycleComplete: true,
  };
}
