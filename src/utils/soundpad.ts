/** Number of previous sound picks blocked so the same clip can repeat at most once per 30 inputs. */
export const SOUNDPAD_REPEAT_WINDOW = 29;

export function pickSoundpadUrl(
  urls: readonly string[],
  recent: readonly string[],
  rng: () => number = Math.random
): { url: string; recent: string[] } | null {
  if (urls.length === 0) return null;

  const windowSize = Math.min(
    SOUNDPAD_REPEAT_WINDOW,
    Math.max(0, urls.length - 1)
  );
  if (windowSize === 0) {
    const idx = Math.min(urls.length - 1, Math.floor(rng() * urls.length));
    return { url: urls[Math.max(0, idx)], recent: [] };
  }

  const history = recent.slice(-windowSize);
  const blocked = new Set(history);
  const candidates = urls.filter((url) => !blocked.has(url));
  const pool = candidates.length > 0 ? candidates : urls;
  const idx = Math.max(
    0,
    Math.min(pool.length - 1, Math.floor(rng() * pool.length))
  );
  const url = pool[idx];
  return { url, recent: [...history, url].slice(-windowSize) };
}
