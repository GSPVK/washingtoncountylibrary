import filesystemsData from '../data/filesystems.json';
import storyData from '../data/story.json';
import { Achievement, EndingId, GameState, VfsNode } from './types';
import { findFsocietyBackups, getNodeDirect } from './vfs';

const STOCK_CS30_FILE_PATHS: Set<string> = (() => {
  const paths = new Set<string>();
  const root = (filesystemsData as { filesystems?: Record<string, VfsNode> }).filesystems
    ?.BKUW300PS345672;
  const walk = (node: VfsNode | undefined, currentPath: string) => {
    if (!node) return;
    if (node.type === 'file') {
      paths.add(currentPath);
      return;
    }
    if (!node.children) return;
    for (const [name, child] of Object.entries(node.children)) {
      walk(child, currentPath === '/' ? `/${name}` : `${currentPath}/${name}`);
    }
  };
  walk(root, '/');
  return paths;
})();

const UNSAFE_NOTE_PARENT_DIRS = new Set([
  '/',
  '/bin',
  '/boot',
  '/dev',
  '/etc',
  '/home',
  '/lib',
  '/opt',
  '/proc',
  '/root',
  '/sbin',
  '/sys',
  '/usr',
  '/var',
  '/var/log',
]);

export interface VaultKeepsakeNoteInfo {
  note: string;
  path: string;
}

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

function getParentDir(absPath: string): string | null {
  if (absPath === '/' || !absPath.includes('/')) return null;
  const idx = absPath.lastIndexOf('/');
  return idx === 0 ? '/' : absPath.slice(0, idx);
}

function findExtraNoteInDir(
  cs30Root: VfsNode,
  dirPath: string
): VaultKeepsakeNoteInfo | null {
  const dir = getNodeDirect(cs30Root, dirPath);
  if (!dir || dir.type !== 'dir' || !dir.children) return null;
  const normalize = (raw: string) => raw.replace(/\s+/g, ' ').trim();
  const extraFiles = Object.entries(dir.children)
    .filter(([name, node]) => {
      if (node.type !== 'file') return false;
      if (name === 'fsociety00.dat' || name === 'readme.txt' || name.startsWith('.')) {
        return false;
      }
      const fullPath = dirPath === '/' ? `/${name}` : `${dirPath}/${name}`;
      if (STOCK_CS30_FILE_PATHS.has(fullPath)) return false;
      return normalize(node.content ?? '').length > 0;
    })
    .sort(([a], [b]) => a.localeCompare(b));
  if (extraFiles.length === 0) return null;
  const [name, node] = extraFiles[0];
  const raw = normalize(node.content ?? '');
  const note = raw.length > 140 ? `${raw.slice(0, 137)}...` : raw;
  const path = dirPath === '/' ? `/${name}` : `${dirPath}/${name}`;
  return { note, path };
}

/** Returns the player's own note left alongside any verified fsociety backup copy (or in ~/vault). */
export function getVaultKeepsakeNoteInfo(cs30Root: VfsNode): VaultKeepsakeNoteInfo | null {
  const backupDirs = findFsocietyBackups(cs30Root);
  if (backupDirs.length === 0) return null;

  const sortedDirs = [...backupDirs].sort((a, b) => {
    const aInVault = a === '/home/e_maint/vault' || a.startsWith('/home/e_maint/vault/');
    const bInVault = b === '/home/e_maint/vault' || b.startsWith('/home/e_maint/vault/');
    if (aInVault !== bInVault) return aInVault ? -1 : 1;
    return a.localeCompare(b);
  });

  const normalize = (raw: string) => raw.replace(/\s+/g, ' ').trim();

  // 1) Extra note file placed directly inside a backup directory
  for (const dirPath of sortedDirs) {
    const extra = findExtraNoteInDir(cs30Root, dirPath);
    if (extra) return extra;
  }

  // 2) Edited readme.txt copy inside a backup directory
  for (const dirPath of sortedDirs) {
    const dir = getNodeDirect(cs30Root, dirPath);
    const readme = dir?.children?.['readme.txt'];
    if (readme && readme.type === 'file' && readme.content !== DEFAULT_README_CONTENT) {
      const raw = normalize(readme.content ?? '');
      if (raw) {
        const note = raw.length > 140 ? `${raw.slice(0, 137)}...` : raw;
        const path = dirPath === '/' ? '/readme.txt' : `${dirPath}/readme.txt`;
        return { note, path };
      }
    }
  }

  // 3) Extra note file placed in the parent directory of a `cp -r /root/fsociety <dir>/` backup
  const checkedParents = new Set<string>();
  for (const dirPath of sortedDirs) {
    const parent = getParentDir(dirPath);
    if (!parent || checkedParents.has(parent) || UNSAFE_NOTE_PARENT_DIRS.has(parent)) continue;
    checkedParents.add(parent);
    const extra = findExtraNoteInDir(cs30Root, parent);
    if (extra) return extra;
  }

  // 4) Fallback: ~/vault (mentioned in Elliot's hint) even if the backup itself lives elsewhere
  return findExtraNoteInDir(cs30Root, '/home/e_maint/vault');
}

/** Returns the player's own note text left with a backup copy (an extra file or an edited README copy), if any. */
export function getVaultKeepsakeNote(cs30Root: VfsNode): string | null {
  return getVaultKeepsakeNoteInfo(cs30Root)?.note ?? null;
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
  const keepPreviousToast =
    firstToastId !== undefined &&
    state.activeToastId &&
    state.activeToastId !== firstToastId &&
    !queuedToastIds.includes(state.activeToastId);
  const nextPendingToasts =
    firstToastId !== undefined
      ? [
          ...queuedToastIds,
          ...(keepPreviousToast && state.activeToastId ? [state.activeToastId] : []),
          ...state.pendingToastIds.filter(
            (id) => id !== firstToastId && !queuedToastIds.includes(id)
          ),
        ]
      : state.pendingToastIds;

  return {
    ...state,
    ending: endingId,
    endingModalDismissed: false,
    unlockedAchievements: unlocked,
    activeToastId: firstToastId ?? state.activeToastId ?? null,
    pendingToastIds: nextPendingToasts,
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
