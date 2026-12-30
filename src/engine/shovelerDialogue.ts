export type ShovelerSide = 'left' | 'right';

export const SHOVELER_BUBBLE_DURATION_MS = 4000;
export const SHOVELER_FIRST_HINT_MIN_CLICKS = 5;
export const SHOVELER_HELPED_PAUSE_SECONDS = 1.8;

export const COMMON_SHOVELER_LINES: readonly string[] = [
  'Garfield said it builds character...',
  'Where is that cat? Probably eating lasagna.',
  'At least the library has Garfield books on sale...',
  'My back is not built for municipal winters.',
];

export const LEFT_SHOVELER_FIRST_HINT = 'I should just go inside and read...';
export const RIGHT_SHOVELER_SECOND_HINT =
  'Someone scratched "fsociety" into the search desk. Weird book title.';

export const SHOVELER_THANKS_FIRST =
  'Whoa, you cleared the whole walk? Thanks, neighbor!';
export const SHOVELER_THANKS_SECOND =
  "Oh, you didn't forget about me either! Thanks!";

export const SHOVELER_TINSEL_CLEAN_LINES: readonly string[] = [
  'Seriously? Who keeps ripping the tinsel down?',
  'First the snow, now the decorations. Great.',
  'That tinsel comes out of the library budget, you know.',
  'Do I look like the holiday janitor to you?',
];

export const SHOVELER_TINSEL_STRIP_LINES: readonly string[] = [
  'Oh great, the whole strip. I am NOT re-taping that.',
  'That took me forty minutes with masking tape!',
  'Hope you are proud of yourself. The library looks bald now.',
];

export const SHOVELER_TINSEL_REMOVED_LINES: readonly string[] = [
  "Yeah, tear it all down. I'm not feeling the holidays either.",
  'Sure, wreck the whole place. Holidays are overrated anyway.',
  'Great job. Not a shred of cheer left out here.',
];

export const SHOVELER_TINSEL_SNATCH_LINES: readonly string[] = [
  'What..',
  'Oh, come on.',
  'Seriously? I was right there.',
  'Hey! Put that back down.',
];

export const SHOVELER_TINSEL_RELIEVED_LINES: readonly string[] = [
  'Ha!',
  'Ha! Not my problem anymore.',
  'Better you than me, pal.',
];

export const SHOVELER_TINSEL_DUMPED_ON_ME_LINES: readonly string[] = [
  "Great, stuck with the other guy's mess again.",
  'Why am I always doing his job?',
  'Of course it gets dumped on my side.',
  "Again with someone else's tinsel...",
];

export const SHOVELER_TINSEL_BUSY_SNOW_LINES: readonly string[] = [
  'Hang on, let me finish the snow first.',
  'One thing at a time — snow first, tinsel later.',
  'Yeah, yeah, I see it. Gotta clear this snow first.',
  "Wait your turn, tinsel. I'm mid-shovel here.",
];

export const SHOVELER_TINSEL_BETRAYED_LINES: readonly string[] = [
  'I thought we were friends...',
  'Wait... you brought it BACK to me?!',
  'Seriously? I thought I was off the hook.',
  "Oh, so we're playing this game now.",
];

export const SHOVELER_TINSEL_JUSTICE_LINES: readonly string[] = [
  'Justice!',
  'Karma is real, pal.',
  'Right back where it belongs.',
  'Haha! Feels fair to me.',
];

export const SHOVELER_RAGE_QUIT_TOSS_LIMIT = 10;
export const SHOVELER_RAGE_QUIT_WINDOW_MS = 60_000;
export const SHOVELER_RAGE_QUIT_COOLDOWN_SECONDS = 15;

export function getShovelerThankYouLine(helpedBefore: number): string {
  return helpedBefore >= 1 ? SHOVELER_THANKS_SECOND : SHOVELER_THANKS_FIRST;
}

export function getShovelerTinselCleanLine(
  cleanedCount: number,
  kind: 'piece' | 'strip' | 'removed' = 'piece'
): string {
  const pool =
    kind === 'removed'
      ? SHOVELER_TINSEL_REMOVED_LINES
      : kind === 'strip'
        ? SHOVELER_TINSEL_STRIP_LINES
        : SHOVELER_TINSEL_CLEAN_LINES;
  const len = pool.length;
  const idx = ((Math.floor(cleanedCount) % len) + len) % len;
  return pool[idx];
}

export function getShovelerTinselSnatchLine(count: number): string {
  const len = SHOVELER_TINSEL_SNATCH_LINES.length;
  const idx = ((Math.floor(count) % len) + len) % len;
  return SHOVELER_TINSEL_SNATCH_LINES[idx];
}

export function getShovelerTinselRelievedLine(count: number): string {
  const len = SHOVELER_TINSEL_RELIEVED_LINES.length;
  const idx = ((Math.floor(count) % len) + len) % len;
  return SHOVELER_TINSEL_RELIEVED_LINES[idx];
}

export function getShovelerTinselDumpedOnMeLine(count: number): string {
  const len = SHOVELER_TINSEL_DUMPED_ON_ME_LINES.length;
  const idx = ((Math.floor(count) % len) + len) % len;
  return SHOVELER_TINSEL_DUMPED_ON_ME_LINES[idx];
}

export function getShovelerTinselBusySnowLine(count: number): string {
  const len = SHOVELER_TINSEL_BUSY_SNOW_LINES.length;
  const idx = ((Math.floor(count) % len) + len) % len;
  return SHOVELER_TINSEL_BUSY_SNOW_LINES[idx];
}

export function getShovelerTinselBetrayedLine(count: number): string {
  const len = SHOVELER_TINSEL_BETRAYED_LINES.length;
  const idx = ((Math.floor(count) % len) + len) % len;
  return SHOVELER_TINSEL_BETRAYED_LINES[idx];
}

export function getShovelerTinselJusticeLine(count: number): string {
  const len = SHOVELER_TINSEL_JUSTICE_LINES.length;
  const idx = ((Math.floor(count) % len) + len) % len;
  return SHOVELER_TINSEL_JUSTICE_LINES[idx];
}

export function recordTinselToss(
  timestamps: readonly number[],
  nowMs: number,
  windowMs = SHOVELER_RAGE_QUIT_WINDOW_MS,
  limit = SHOVELER_RAGE_QUIT_TOSS_LIMIT
): { timestamps: number[]; triggered: boolean } {
  const cutoff = nowMs - windowMs;
  const recent = timestamps.filter((t) => t > cutoff);
  recent.push(nowMs);
  if (recent.length >= limit) {
    return { timestamps: [], triggered: true };
  }
  return { timestamps: recent, triggered: false };
}

export function getTinselZone(x: number, viewportWidth: number): ShovelerSide {
  return x < viewportWidth / 2 ? 'left' : 'right';
}

export function clampTinselTargetX(
  side: ShovelerSide,
  x: number,
  viewportWidth: number
): number {
  const minEdge = 24;
  const maxEdge = Math.max(minEdge, viewportWidth - 24);
  const half = viewportWidth / 2;
  if (side === 'left') {
    const leftMax = Math.max(minEdge, half - 4);
    return Math.max(minEdge, Math.min(leftMax, x));
  }
  const rightMin = Math.min(maxEdge, half + 4);
  return Math.max(rightMin, Math.min(maxEdge, x));
}

export function shouldPauseShovelerTimer(input: {
  leftHasTinselJob: boolean;
  rightHasTinselJob: boolean;
  leftReturningFromTinsel: boolean;
  rightReturningFromTinsel: boolean;
  pendingJobsCount: number;
  rageQuitCooldownActive?: boolean;
}): boolean {
  return (
    Boolean(input.rageQuitCooldownActive) ||
    input.leftHasTinselJob ||
    input.rightHasTinselJob ||
    input.leftReturningFromTinsel ||
    input.rightReturningFromTinsel ||
    input.pendingJobsCount > 0
  );
}

export function pickNextZoneTinselJobIndex(
  pending: ReadonlyArray<{ x: number }>,
  side: ShovelerSide,
  currentX: number,
  viewportWidth: number
): number {
  let bestIdx = -1;
  let bestDist = Infinity;
  for (let i = 0; i < pending.length; i++) {
    const job = pending[i];
    if (getTinselZone(job.x, viewportWidth) !== side) continue;
    const clampedX = clampTinselTargetX(side, job.x, viewportWidth);
    const dist = Math.abs(clampedX - currentX);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function isTinselBetween(
  currentX: number,
  currentTargetX: number,
  candidateX: number,
  minMarginPx = 12
): boolean {
  const minX = Math.min(currentX, currentTargetX) + minMarginPx;
  const maxX = Math.max(currentX, currentTargetX) - minMarginPx;
  return candidateX > minX && candidateX < maxX;
}

export interface ShovelerDialogueState {
  clickCount: number;
  firstHintShown: boolean;
  secondHintShown: boolean;
  lastCommonIndex: number;
}

export interface ShovelerDialogueResult {
  nextState: ShovelerDialogueState;
  text: string;
  kind: 'common' | 'first-hint' | 'second-hint';
}

export function createShovelerDialogueState(): ShovelerDialogueState {
  return {
    clickCount: 0,
    firstHintShown: false,
    secondHintShown: false,
    lastCommonIndex: -1,
  };
}

export function nextShovelerLine(
  prev: ShovelerDialogueState,
  side: ShovelerSide,
  rng: () => number = Math.random
): ShovelerDialogueResult {
  const clickCount = prev.clickCount + 1;

  if (
    side === 'left' &&
    clickCount >= SHOVELER_FIRST_HINT_MIN_CLICKS &&
    !prev.firstHintShown
  ) {
    return {
      text: LEFT_SHOVELER_FIRST_HINT,
      kind: 'first-hint',
      nextState: {
        ...prev,
        clickCount,
        firstHintShown: true,
      },
    };
  }

  if (side === 'right' && prev.firstHintShown && !prev.secondHintShown) {
    return {
      text: RIGHT_SHOVELER_SECOND_HINT,
      kind: 'second-hint',
      nextState: {
        ...prev,
        clickCount,
        secondHintShown: true,
      },
    };
  }

  const total = COMMON_SHOVELER_LINES.length;
  let idx = Math.floor(rng() * total);
  if (!Number.isFinite(idx) || idx < 0) idx = 0;
  if (idx >= total) idx = total - 1;

  if (total > 1 && idx === prev.lastCommonIndex) {
    idx = (idx + 1) % total;
  }

  return {
    text: COMMON_SHOVELER_LINES[idx],
    kind: 'common',
    nextState: {
      ...prev,
      clickCount,
      lastCommonIndex: idx,
    },
  };
}

/**
 * Mobile browsers frequently emit height-only resize events when hiding/showing
 * the URL bar on scroll; only reset the snowbank cycle on meaningful width changes.
 */
export function shouldResetSnowCycleOnResize(prevWidth: number, nextWidth: number): boolean {
  return Math.abs(nextWidth - prevWidth) > 2;
}

