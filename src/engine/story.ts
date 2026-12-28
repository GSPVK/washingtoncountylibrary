import storyData from '../data/story.json';
import { Achievement, EndingId, GameState, VfsNode } from './types';
import { findFsocietyBackups, getNodeDirect } from './vfs';

export const ACHIEVEMENTS = storyData.achievements as Record<
  Exclude<EndingId, null>,
  Achievement
>;

export const SECRET_ACHIEVEMENTS = ((storyData as { secretAchievements?: Achievement[] })
  .secretAchievements ?? []) as Achievement[];

export const ALL_ACHIEVEMENTS: Achievement[] = [
  ...Object.values(ACHIEVEMENTS),
  ...SECRET_ACHIEVEMENTS,
];

export const HACKERMAN_ACHIEVEMENT_ID = 'ach-hackerman';
export const GHOST_ACHIEVEMENT_ID = 'ach-ghost-in-the-wire';
export const HACKERMAN_TIME_LIMIT_MS = 15 * 60 * 1000;

export function unlockAchievement(state: GameState, achievementId: string): GameState {
  if (state.unlockedAchievements.includes(achievementId)) return state;
  const unlocked = [...state.unlockedAchievements, achievementId];
  if (!state.activeToastId) {
    return {
      ...state,
      unlockedAchievements: unlocked,
      activeToastId: achievementId,
    };
  }
  if (state.pendingToastIds.includes(achievementId)) {
    return {
      ...state,
      unlockedAchievements: unlocked,
    };
  }
  return {
    ...state,
    unlockedAchievements: unlocked,
    pendingToastIds: [...state.pendingToastIds, achievementId],
  };
}

export const ENDINGS = storyData.endings as Record<
  Exclude<EndingId, null>,
  { title: string; headline: string; summary: string; epilogue: string }
>;

export interface FsocietyStatus {
  dirExists: boolean;
  hasDat: boolean;
  hasReadme: boolean;
  originalsIntact: boolean;
  backupDirs: string[];
  hasBackupCopy: boolean;
}

export function inspectFsocietyStatus(cs30Root: VfsNode): FsocietyStatus {
  const dir = getNodeDirect(cs30Root, '/root/fsociety');
  const dirExists = Boolean(dir && dir.type === 'dir');
  const datNode = dir?.children?.['fsociety00.dat'];
  const readmeNode = dir?.children?.['readme.txt'];
  const hasDat = Boolean(
    datNode &&
      datNode.type === 'file' &&
      (datNode.content ?? '').includes('FSOCIETY_DAT_HEADER_v00')
  );
  const hasReadme = Boolean(
    readmeNode &&
      readmeNode.type === 'file' &&
      (readmeNode.content ?? '').includes('LEAVE ME HERE')
  );
  const originalsIntact = dirExists && hasDat && hasReadme;
  const backupDirs = findFsocietyBackups(cs30Root);
  return {
    dirExists,
    hasDat,
    hasReadme,
    originalsIntact,
    backupDirs,
    hasBackupCopy: backupDirs.length > 0,
  };
}

const DEFAULT_README_CONTENT =
  '------------------------------------\n\n   LEAVE ME HERE\n\n------------------------------------\n';

/** Returns the player's own note left in ~/vault (an extra file or an edited README copy), if any. */
export function getVaultKeepsakeNote(cs30Root: VfsNode): string | null {
  const vault = getNodeDirect(cs30Root, '/home/e_maint/vault');
  if (!vault || vault.type !== 'dir' || !vault.children) return null;
  const normalize = (raw: string) => raw.replace(/\s+/g, ' ').trim();
  const extraFiles = Object.entries(vault.children)
    .filter(
      ([name, node]) =>
        node.type === 'file' &&
        name !== 'fsociety00.dat' &&
        name !== 'readme.txt' &&
        normalize(node.content ?? '').length > 0
    )
    .sort(([a], [b]) => a.localeCompare(b));
  let note = extraFiles.length > 0 ? normalize(extraFiles[0][1].content ?? '') : '';
  if (!note) {
    const readme = vault.children['readme.txt'];
    if (readme && readme.type === 'file' && readme.content !== DEFAULT_README_CONTENT) {
      note = normalize(readme.content ?? '');
    }
  }
  if (!note) return null;
  return note.length > 140 ? `${note.slice(0, 137)}...` : note;
}

export function isFsocietyMonitorStopped(state: GameState): boolean {
  const unit = state.services.BKUW300PS345672?.['fsociety-monitor.service'];
  if (!unit) return false;
  return unit.activeState !== 'active';
}

export function applyEnding(
  state: GameState,
  endingId: Exclude<EndingId, null>,
  now: number = Date.now()
): GameState {
  const ach = ACHIEVEMENTS[endingId];
  const stealthMonitorSilenced =
    Boolean(state.canonical.stealthMonitorSilenced) || isFsocietyMonitorStopped(state);
  const earnedIds: string[] = [ach.id];
  const runStartedAt =
    typeof state.runStartedAt === 'number' && Number.isFinite(state.runStartedAt)
      ? state.runStartedAt
      : now;
  const elapsedMs = now - runStartedAt;
  if (elapsedMs >= 0 && elapsedMs < HACKERMAN_TIME_LIMIT_MS) {
    earnedIds.push(HACKERMAN_ACHIEVEMENT_ID);
  }
  if (stealthMonitorSilenced) {
    earnedIds.push(GHOST_ACHIEVEMENT_ID);
  }
  const newlyUnlocked = earnedIds.filter((id) => !state.unlockedAchievements.includes(id));
  const unlocked = [...state.unlockedAchievements, ...newlyUnlocked];
  const [firstToastId, ...queuedToastIds] = newlyUnlocked;

  return {
    ...state,
    ending: endingId,
    endingModalDismissed: false,
    unlockedAchievements: unlocked,
    activeToastId: firstToastId ?? state.activeToastId ?? null,
    pendingToastIds:
      firstToastId !== undefined
        ? [...queuedToastIds, ...state.pendingToastIds.filter((id) => !queuedToastIds.includes(id))]
        : state.pendingToastIds,
    canonical: {
      ...state.canonical,
      stealthMonitorSilenced,
    },
  };
}

export function evaluatePostFilesystemChange(state: GameState): {
  nextState: GameState;
  messages: string[];
} {
  if (state.activeServer !== 'BKUW300PS345672' || state.ending !== null) {
    return { nextState: state, messages: [] };
  }

  const status = inspectFsocietyStatus(state.filesystems.BKUW300PS345672);

  // Ending A: user deleted /root/fsociety or deleted both fsociety00.dat and readme.txt
  if (!status.dirExists || (!status.hasDat && !status.hasReadme)) {
    const nextState = applyEnding(state, 'A');
    const messages = [
      '[AUDIT] /root/fsociety artifacts purged from BKUW300PS345672.',
      '[AUDIT] System integrity restored. Ending A unlocked: Corporate Peace.',
    ];
    if (nextState.canonical.stealthMonitorSilenced) {
      messages.push(
        '[STEALTH] fsociety-monitor.service was stopped before purge — zero watchdog alerts forwarded.'
      );
    }
    return {
      nextState,
      messages,
    };
  }

  return { nextState: state, messages: [] };
}
