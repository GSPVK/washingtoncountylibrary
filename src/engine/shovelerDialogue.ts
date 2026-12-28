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

export function getShovelerThankYouLine(helpedBefore: number): string {
  return helpedBefore >= 1 ? SHOVELER_THANKS_SECOND : SHOVELER_THANKS_FIRST;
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
