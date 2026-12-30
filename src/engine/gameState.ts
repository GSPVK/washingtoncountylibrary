import filesystemsData from '../data/filesystems.json';
import serversData from '../data/servers.json';
import servicesData from '../data/services.json';
import { GameState, ServerId, SystemdServiceState, VfsNode } from './types';
import { cloneVfs, getNodeDirect } from './vfs';

export const STORAGE_KEY = 'leave_me_here_arg_state_v1';
export const ACHIEVEMENT_ARCHIVE_KEY = 'leave_me_here_arg_achievements_v1';
const STATE_VERSION = 1;

/**
 * Built-in files/directories added after the initial release. Older saves keep their own VFS
 * snapshot, so these additive nodes are restored on load without touching player-made changes.
 */
const ADDITIVE_VFS_PATHS: Record<ServerId, string[][]> = {
  'LIB-WEB-01': [
    ['home', 'gspvk'],
    ['home', 'gspvk', 'wtf.txt'],
    ['home', 'gspvk', 'whatisit.txt'],
    ['home', 'gspvk', 'music.txt'],
    ['home', 'gspvk', 'videos.txt'],
    ['var', 'log', 'wcpl-sync.log'],
  ],
  BKUW300PS345672: [['home', 'e_maint', '.bash_history']],
};

const LEGACY_CS30_PASSWORD = 'ecorp#2009!cs30';
const CURRENT_CS30_PASSWORD = 'ecorp#2015!cs30';

const LEGACY_README_CONTENT = '------------------\n   LEAVE ME HERE\n------------------\n';
const CURRENT_README_CONTENT =
  '------------------------------------\n\n   LEAVE ME HERE\n\n------------------------------------\n';

const LEGACY_GSPVK_NOTE_MARKER = "gspvk's quiet corner of LIB-WEB-01.";
const LEGACY_GSPVK_WHATISIT_CONTENT =
  'matrix\nfsociety\nhello\niddqd\nredwheelbarrow\nwhiterose\nlove\n';
const LEGACY_GSPVK_WHATISIT_CONTENT_V2 =
  'matrix\nfsociety (also works in the search bar)\nhello\niddqd\nredwheelbarrow\nwhiterose\nlove\nautism\nsnow\nlights\n';
const LEGACY_GSPVK_WHATISIT_CONTENT_V3 =
  'matrix\nfsociety (also works in the search bar)\nhello\niddqd\nredwheelbarrow\nwhiterose\nlove\nautism\nsnow\nlights\n67\nsus\nwalter\nhastalavistababy\nprincest\n2027\nbakamitai\nzelda\nmrrobot\nну что, спать?\nзаписки нет\n';
const LEGACY_GSPVK_WHATISIT_CONTENT_V4 =
  'matrix\nfsociety (also works in the search bar)\nhello\niddqd\nredwheelbarrow\nwhiterose\nlove\nautism\nsnow\nlights\ntinsel [main|current|other|red|green|blue|cyan|purple|silver|gold|#hex|off]\n67\nsus\nwalter\nhastalavistababy\nprincest\n2027\nbakamitai\nzelda\nmrrobot\nну что, спать?\nзаписки нет\n';
const LEGACY_ADMIN_NOTES_SQLITE =
  'Admin console serves on /admin/.\nCatalog SQLite snapshot synced nightly to E-CORP node CS30.\n';
const CURRENT_ADMIN_NOTES_POSTGRES =
  'Admin console serves on /admin/.\nCatalog PostgreSQL dump synced nightly to E-CORP node CS30.\n';

/** Renames legacy README.TXT nodes to readme.txt (and upgrades the default note text) recursively. */
export function migrateReadmeNodes(node: VfsNode): void {
  if (node.type !== 'dir' || !node.children) return;
  const children = node.children;
  if (children['README.TXT'] && !children['readme.txt']) {
    const legacy = children['README.TXT'];
    if (legacy.type === 'file') {
      children['readme.txt'] = {
        ...legacy,
        name: 'readme.txt',
        content:
          legacy.content === LEGACY_README_CONTENT ? CURRENT_README_CONTENT : legacy.content,
      };
    } else {
      children['readme.txt'] = { ...legacy, name: 'readme.txt' };
    }
    delete children['README.TXT'];
  } else if (
    children['readme.txt']?.type === 'file' &&
    children['readme.txt'].content === LEGACY_README_CONTENT
  ) {
    children['readme.txt'] = {
      ...children['readme.txt'],
      content: CURRENT_README_CONTENT,
    };
  }
  for (const child of Object.values(children)) {
    if (child.type === 'dir') {
      migrateReadmeNodes(child);
    }
  }
}
const LEGACY_GSPVK_MUSIC_CONTENT_UNNUMBERED =
  'https://youtu.be/OFIbd-Cwiao?si=6xGyGoT7aqFh8YEq\n\nhttps://youtu.be/0MKomCQ_KSA?si=qAEDU4hke1MAe-wz\n\nhttps://youtu.be/xhYMA9ebUzs?si=yUx0cOra4MlskCU5\n\nhttps://www.youtube.com/watch?v=eQtk1dbnZHo\n';
const LEGACY_GSPVK_MUSIC_CONTENT_NUMBERED =
  '[1] https://youtu.be/OFIbd-Cwiao?si=6xGyGoT7aqFh8YEq\n\n[2] https://youtu.be/0MKomCQ_KSA?si=qAEDU4hke1MAe-wz\n\n[3] https://youtu.be/xhYMA9ebUzs?si=yUx0cOra4MlskCU5\n\n[4] https://www.youtube.com/watch?v=eQtk1dbnZHo\n';
const LEGACY_GSPVK_VIDEOS_CONTENT_UNNUMBERED =
  'https://youtu.be/1IlHE4XCdOA?si=VtLbHC0pvfvf1x1A\n\nhttps://youtu.be/TOwJ3z0Mhs8?si=ZEUiJxtcAISZP1Ep\n\nhttps://youtu.be/UVE4StUbSzs?si=wwdLPA0_nPIUzQ7e\n\nhttps://youtu.be/trK8ZP_4lo4?si=AB0E4oFn2Wm6NOq_\n\nhttps://youtu.be/WZzrXQ6-7GM?si=3wJbrxWkkW7hitBb\n\nhttps://youtu.be/VlTIbCgpIKE?si=3E537vRA-spSal9F&t=129\n';
const LEGACY_GSPVK_VIDEOS_CONTENT_NUMBERED =
  '[1] https://youtu.be/1IlHE4XCdOA?si=VtLbHC0pvfvf1x1A\n\n[2] https://youtu.be/TOwJ3z0Mhs8?si=ZEUiJxtcAISZP1Ep\n\n[3] https://youtu.be/UVE4StUbSzs?si=wwdLPA0_nPIUzQ7e\n\n[4] https://youtu.be/trK8ZP_4lo4?si=AB0E4oFn2Wm6NOq_\n\n[5] https://youtu.be/WZzrXQ6-7GM?si=3wJbrxWkkW7hitBb\n\n[6] https://youtu.be/VlTIbCgpIKE?si=3E537vRA-spSal9F&t=129\n';
const LEGACY_GSPVK_MUSIC_CONTENT_OLD_BANNER =
  '===================================\n—————HAPPY NEW YEAR!!!—————\n===================================\n\n[1] https://youtu.be/OFIbd-Cwiao?si=6xGyGoT7aqFh8YEq\n\n[2] https://youtu.be/0MKomCQ_KSA?si=qAEDU4hke1MAe-wz\n\n[3] https://youtu.be/xhYMA9ebUzs?si=yUx0cOra4MlskCU5\n\n[4] https://www.youtube.com/watch?v=eQtk1dbnZHo\n\n===================================\n';
const LEGACY_GSPVK_VIDEOS_CONTENT_OLD_BANNER =
  '===================================\n—————HAPPY NEW YEAR!!!—————\n===================================\n\n[1] https://youtu.be/1IlHE4XCdOA?si=VtLbHC0pvfvf1x1A\n\n[2] https://youtu.be/TOwJ3z0Mhs8?si=ZEUiJxtcAISZP1Ep\n\n[3] https://youtu.be/UVE4StUbSzs?si=wwdLPA0_nPIUzQ7e\n\n[4] https://youtu.be/trK8ZP_4lo4?si=AB0E4oFn2Wm6NOq_\n\n[5] https://youtu.be/WZzrXQ6-7GM?si=3wJbrxWkkW7hitBb\n\n[6] https://youtu.be/VlTIbCgpIKE?si=3E537vRA-spSal9F&t=129\n\n===================================\n';
const LEGACY_GSPVK_VIDEOS_CONTENT_BANNER_V2 =
  '===================================\n—————————HAPPY NEW YEAR!!!—————————\n===================================\n\n[1] https://youtu.be/1IlHE4XCdOA?si=VtLbHC0pvfvf1x1A\n\n[2] https://youtu.be/TOwJ3z0Mhs8?si=ZEUiJxtcAISZP1Ep\n\n[3] https://youtu.be/UVE4StUbSzs?si=wwdLPA0_nPIUzQ7e\n\n[4] https://youtu.be/trK8ZP_4lo4?si=AB0E4oFn2Wm6NOq_\n\n[5] https://youtu.be/WZzrXQ6-7GM?si=3wJbrxWkkW7hitBb\n\n[6] https://youtu.be/VlTIbCgpIKE?si=3E537vRA-spSal9F&t=129\n\n===================================\n';

/** Adds newly shipped default service units to older saves without overwriting existing ones. */
export function mergeDefaultServices(
  loaded: Record<string, SystemdServiceState> | undefined,
  defaults: Record<string, SystemdServiceState>
): Record<string, SystemdServiceState> {
  if (!loaded) return defaults;
  return { ...defaults, ...loaded };
}

/** Older CS30 saves carried 2009 metadata; the node itself is a 2015 E-CORP machine. */
function upgradeLegacyCs30Dates(node: VfsNode): void {
  if (typeof node.modifiedAt === 'string' && node.modifiedAt.startsWith('2009-11-17')) {
    node.modifiedAt = node.modifiedAt.replace('2009-11-17', '2015-11-17');
  }
  if (node.children) {
    for (const child of Object.values(node.children)) {
      upgradeLegacyCs30Dates(child);
    }
  }
}

export function restoreAdditiveVfsNodes(
  targetRoot: VfsNode,
  defaultsRoot: VfsNode,
  paths: string[][]
): VfsNode {
  for (const segments of paths) {
    if (segments.length === 0) continue;
    let target: VfsNode = targetRoot;
    let defaults: VfsNode = defaultsRoot;
    let parentExists = true;
    for (let i = 0; i < segments.length - 1; i++) {
      const nextTarget = target.children?.[segments[i]];
      const nextDefault = defaults.children?.[segments[i]];
      if (!nextTarget || nextTarget.type !== 'dir' || !nextDefault) {
        parentExists = false;
        break;
      }
      target = nextTarget;
      defaults = nextDefault;
    }
    if (!parentExists) continue;
    const leafName = segments[segments.length - 1];
    const defaultLeaf = defaults.children?.[leafName];
    if (!defaultLeaf) continue;
    if (!target.children) target.children = {};
    if (!target.children[leafName]) {
      target.children[leafName] = JSON.parse(JSON.stringify(defaultLeaf)) as VfsNode;
    }
  }
  return targetRoot;
}

/** achievement id -> ISO timestamp; kept separately from the resettable game state */
export type AchievementArchive = Record<string, string>;

export function loadAchievementArchive(): AchievementArchive {
  if (typeof window === 'undefined' || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(ACHIEVEMENT_ARCHIVE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const archive: AchievementArchive = {};
    for (const [id, timestamp] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof timestamp === 'string') {
        archive[id] = timestamp;
      }
    }
    return archive;
  } catch {
    return {};
  }
}

export function saveAchievementArchive(archive: AchievementArchive): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(ACHIEVEMENT_ARCHIVE_KEY, JSON.stringify(archive));
  } catch {
    // Ignore storage quota errors
  }
}

export function mergeAchievementsIntoArchive(
  archive: AchievementArchive,
  achievementIds: string[],
  unlockedAt: string = new Date().toISOString()
): { archive: AchievementArchive; changed: boolean } {
  const next: AchievementArchive = { ...archive };
  let changed = false;
  for (const id of achievementIds) {
    if (id && !next[id]) {
      next[id] = unlockedAt;
      changed = true;
    }
  }
  return { archive: next, changed };
}

function cloneServices(
  raw: Record<ServerId, Record<string, SystemdServiceState>>
): Record<ServerId, Record<string, SystemdServiceState>> {
  return JSON.parse(JSON.stringify(raw)) as Record<
    ServerId,
    Record<string, SystemdServiceState>
  >;
}

export function createInitialTerminalLines() {
  const motd = serversData.servers['LIB-WEB-01'].motd;
  return motd.map((text, idx) => ({
    id: `init-${idx}`,
    kind: 'system' as const,
    text,
  }));
}

export function createInitialGameState(
  initialRoute: 'library' | 'admin' = 'library'
): GameState {
  const rawFs = filesystemsData.filesystems as Record<ServerId, VfsNode>;
  const rawServices = servicesData.services as Record<
    ServerId,
    Record<string, SystemdServiceState>
  >;
  return {
    version: STATE_VERSION,
    route: initialRoute,
    librarySection: 'home',
    adminAuthenticated: false,
    adminUser: null,
    consoleOpen: false,
    activeServer: 'LIB-WEB-01',
    activeUser: 'library-admin',
    userStackByServer: {
      'LIB-WEB-01': [],
      BKUW300PS345672: [],
    },
    sshReturnByServer: {},
    sudoAuthenticatedServers: {},
    cwdByServer: {
      'LIB-WEB-01': '/home/library-admin',
      BKUW300PS345672: '/home/e_maint',
    },
    filesystems: {
      'LIB-WEB-01': cloneVfs(rawFs['LIB-WEB-01']),
      BKUW300PS345672: cloneVfs(rawFs.BKUW300PS345672),
    },
    services: cloneServices(rawServices),
    commandHistory: [],
    terminalLines: createInitialTerminalLines(),
    discoveredClues: [],
    canonical: {
      usedDirCommand: false,
      visitedFsocietyDir: false,
      readReadme: false,
      inspectedDat: false,
      bonusUnlocked: false,
      stealthMonitorSilenced: false,
    },
    easterEggs: {
      searchedKeys: [],
      viewedKeys: [],
      konamiUnlocked: false,
      visitedItDept: false,
      visitedGuestbook: false,
      found404Anomaly: false,
      siteVisitsAfterCs30: 0,
    },
    transitionPhase: 'idle',
    matrixActive: false,
    snowActive: false,
    garlandActive: false,
    tinselActive: false,
    tinselColor: 'current',
    robotArtInvocationCount: 0,
    ending: null,
    endingModalDismissed: false,
    runStartedAt: null,
    unlockedAchievements: [],
    activeToastId: null,
    pendingToastIds: [],
    pendingPrompt: null,
    checkedOutBooks: ['bk-104'],
    branchAnnouncement:
      'Public catalog servers have been migrated to E-CORP Enterprise Solutions hosting (LIB-WEB-01).',
  };
}

/** Starts the run timer on the first VNC console opening; later openings keep the original start time. */
export function markVncConsoleOpened(state: GameState, now: number = Date.now()): GameState {
  if (typeof state.runStartedAt === 'number') return state;
  return { ...state, runStartedAt: now };
}

function dedupeCommandHistory(history: unknown): string[] {
  if (!Array.isArray(history)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i];
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    result.unshift(trimmed);
  }
  return result;
}

export function loadGameState(
  initialRoute: 'library' | 'admin' = 'library'
): GameState {
  const fallback = createInitialGameState(initialRoute);
  if (typeof window === 'undefined' || !window.localStorage) {
    return fallback;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<GameState>;
    if (!parsed || parsed.version !== STATE_VERSION || !parsed.filesystems) {
      return fallback;
    }

    // Ensure transition phase recovers smoothly to ecorp_active if interrupted mid-transition
    let transitionPhase = parsed.transitionPhase ?? 'idle';
    if (
      parsed.activeServer === 'BKUW300PS345672' &&
      transitionPhase !== 'ecorp_active'
    ) {
      transitionPhase = 'ecorp_active';
    }

    const mergedEasterEggs = {
      ...fallback.easterEggs,
      ...(parsed.easterEggs ?? {}),
      searchedKeys: Array.isArray(parsed.easterEggs?.searchedKeys)
        ? parsed.easterEggs!.searchedKeys
        : [],
      viewedKeys: Array.isArray(parsed.easterEggs?.viewedKeys)
        ? parsed.easterEggs!.viewedKeys
        : [],
    };

    const hasReachedCs30 =
      parsed.activeServer === 'BKUW300PS345672' ||
      (Array.isArray(parsed.discoveredClues) &&
        parsed.discoveredClues.includes('ecorp-ssh-connected'));

    if (initialRoute === 'library' && hasReachedCs30) {
      mergedEasterEggs.siteVisitsAfterCs30 += 1;
    }

    const loadedFilesystems: Record<ServerId, VfsNode> = {
      'LIB-WEB-01': restoreAdditiveVfsNodes(
        parsed.filesystems['LIB-WEB-01'] ?? fallback.filesystems['LIB-WEB-01'],
        fallback.filesystems['LIB-WEB-01'],
        ADDITIVE_VFS_PATHS['LIB-WEB-01']
      ),
      BKUW300PS345672: restoreAdditiveVfsNodes(
        parsed.filesystems.BKUW300PS345672 ?? fallback.filesystems.BKUW300PS345672,
        fallback.filesystems.BKUW300PS345672,
        ADDITIVE_VFS_PATHS.BKUW300PS345672
      ),
    };

    // Rename legacy README.TXT (including vault copies) to readme.txt and upgrade the default note.
    migrateReadmeNodes(loadedFilesystems.BKUW300PS345672);
    // Bring old CS30 saves (metadata, default services) up to the 2015 E-CORP machine.
    upgradeLegacyCs30Dates(loadedFilesystems.BKUW300PS345672);

    // Upgrade the legacy 2009 relay password in saved LIB-WEB-01 clue files.
    for (const legacyPasswordPath of [
      '/opt/library/ecorp_relay.cred',
      '/var/log/wcpl-sync.log',
    ]) {
      const clueNode = getNodeDirect(loadedFilesystems['LIB-WEB-01'], legacyPasswordPath);
      if (
        clueNode?.type === 'file' &&
        typeof clueNode.content === 'string' &&
        clueNode.content.includes(LEGACY_CS30_PASSWORD)
      ) {
        clueNode.content = clueNode.content
          .split(LEGACY_CS30_PASSWORD)
          .join(CURRENT_CS30_PASSWORD);
      }
    }
    // Upgrade legacy 2009 incident logs, notes.txt (SQLite -> PostgreSQL), and LIB-WEB-01 service dates on existing saves.
    const adminNotesNode = getNodeDirect(loadedFilesystems['LIB-WEB-01'], '/srv/www/admin/notes.txt');
    if (adminNotesNode?.type === 'file' && adminNotesNode.content === LEGACY_ADMIN_NOTES_SQLITE) {
      adminNotesNode.content = CURRENT_ADMIN_NOTES_POSTGRES;
    }
    for (const incidentPath of [
      '/',
      '/home',
      '/etc',
      '/etc/hosts',
      '/etc/systemd',
      '/etc/systemd/system',
      '/etc/systemd/system/library-backup.service',
      '/var/log/auth.log',
      '/var/log/wcpl-sync.log',
      '/var/log/syslog',
      '/var/log/postgresql',
      '/var/log/postgresql/postgresql-8.3-main.log',
      '/opt/library',
      '/opt/library/backup.conf',
      '/opt/library/ecorp_relay.cred',
      '/home/library-admin/README_MAINT.txt',
      '/home/library-admin/.bash_history',
      '/home/gspvk',
      '/home/gspvk/wtf.txt',
      '/home/gspvk/whatisit.txt',
      '/home/gspvk/music.txt',
      '/home/gspvk/videos.txt',
    ]) {
      const node = getNodeDirect(loadedFilesystems['LIB-WEB-01'], incidentPath);
      if (!node) continue;
      if (typeof node.modifiedAt === 'string' && node.modifiedAt.startsWith('2009-11-17')) {
        node.modifiedAt = node.modifiedAt.replace('2009-11-17', '2015-11-17');
      }
      if (
        incidentPath === '/var/log/wcpl-sync.log' &&
        node.type === 'file' &&
        typeof node.content === 'string'
      ) {
        if (node.content.includes('[02:14:19] WARNING: anomalous root directory activity')) {
          node.content = node.content.replace(
            '[02:14:19] WARNING: anomalous root directory activity',
            '[02:16:12] WARNING: anomalous root directory activity'
          );
          if (node.modifiedAt === '2015-11-17 02:14') {
            node.modifiedAt = '2015-11-17 02:16';
          }
        }
      }
      if (
        incidentPath === '/var/log/syslog' &&
        node.type === 'file' &&
        typeof node.content === 'string'
      ) {
        node.content = node.content.replace(
          'Nov 17 02:15:02 LIB-WEB-01 wcpl-sync[1880]: WARNING:',
          'Nov 17 02:16:12 LIB-WEB-01 wcpl-sync[1880]: WARNING:'
        );
      }
      if (
        incidentPath === '/var/log/auth.log' &&
        node.type === 'file' &&
        typeof node.content === 'string'
      ) {
        node.content = node.content
          .replace('from 10.30.14.30 port 49210', 'from 10.30.0.1 port 49210')
          .replace('from 10.30.14.30: 11:', 'from 10.30.0.1: 11:');
        if (node.modifiedAt === '2015-11-17 02:14') {
          node.modifiedAt = '2015-11-17 02:19';
        }
      }
      if (
        incidentPath === '/var/log/postgresql/postgresql-8.3-main.log' &&
        node.type === 'file' &&
        typeof node.content === 'string'
      ) {
        node.content = node.content
          .split('2009-11-17')
          .join('2015-11-17')
          .split('2009-11-16')
          .join('2015-11-16')
          .split(' UTC ')
          .join(' EST ');
      }
      if (
        incidentPath === '/home/library-admin/README_MAINT.txt' &&
        node.type === 'file' &&
        typeof node.content === 'string' &&
        node.content.includes('Date: 2009-11-17')
      ) {
        node.content = node.content.replace('Date: 2009-11-17', 'Date: 2015-11-17');
      }
    }

    const loadedServices: Record<ServerId, Record<string, SystemdServiceState>> = {
      'LIB-WEB-01': mergeDefaultServices(
        parsed.services?.['LIB-WEB-01'],
        fallback.services['LIB-WEB-01']
      ),
      BKUW300PS345672: mergeDefaultServices(
        parsed.services?.BKUW300PS345672,
        fallback.services.BKUW300PS345672
      ),
    };
    for (const svc of Object.values(loadedServices['LIB-WEB-01'])) {
      if (typeof svc.startedAt === 'string' && svc.startedAt.startsWith('2009-11-17')) {
        svc.startedAt = svc.startedAt.replace('2009-11-17', '2015-11-17');
      }
      if (svc.name === 'ssh.service') {
        for (const log of svc.logs ?? []) {
          log.message = log.message
            .replace('from 10.30.14.30 port 49210', 'from 10.30.0.1 port 49210')
            .replace('from 10.30.14.30: 11:', 'from 10.30.0.1: 11:');
        }
      }
      if (svc.name === 'library-backup.service') {
        for (const log of svc.logs ?? []) {
          if (
            log.timestamp === 'Nov 17 02:15:02' &&
            log.message.startsWith('WARNING: anomalous root directory activity')
          ) {
            log.timestamp = 'Nov 17 02:16:12';
          }
        }
      }
    }
    for (const svc of Object.values(loadedServices.BKUW300PS345672)) {
      if (typeof svc.startedAt === 'string' && svc.startedAt.startsWith('2009-11-17')) {
        svc.startedAt = svc.startedAt.replace('2009-11-17', '2015-11-17');
      }
      if (typeof svc.startedAt === 'string' && svc.startedAt.endsWith(' UTC')) {
        svc.startedAt = `${svc.startedAt.slice(0, -4)} EST`;
      }
      if (svc.name === 'sshd.service' && svc.execStart === '/usr/sbin/sshd -D -o PermitRootLogin=no') {
        svc.execStart = '/usr/sbin/sshd -D';
      }
      if (svc.name === 'fsociety-monitor.service' && svc.startedAt === '2015-11-17 02:16:08 EST') {
        svc.startedAt = '2015-11-17 02:16:06 EST';
      }
      for (const log of svc.logs ?? []) {
        if (log.message === 'eth0: link up 1000Mb/s Full Duplex (10.30.14.30/24)') {
          log.message = 'eth0: link up 10Gb/s Full Duplex (10.30.14.30/24)';
        }
      }
    }

    // Migrate the short-lived default gspvk/welcome.txt placeholder to wtf.txt in older saves.
    const gspvkHome = loadedFilesystems['LIB-WEB-01'].children?.home?.children?.gspvk;
    const legacyWelcome = gspvkHome?.children?.['welcome.txt'];
    if (
      gspvkHome?.children &&
      legacyWelcome?.type === 'file' &&
      (legacyWelcome.content ?? '').includes(LEGACY_GSPVK_NOTE_MARKER)
    ) {
      delete gspvkHome.children['welcome.txt'];
    }

    // Upgrade older default gspvk list files (whatisit.txt, music.txt, videos.txt)
    // to the current default content; player-edited files are left untouched.
    const defaultGspvk = fallback.filesystems['LIB-WEB-01'].children?.home?.children?.gspvk;
    if (gspvkHome?.children && defaultGspvk?.children) {
      const legacyLists: Array<[string, string[]]> = [
        [
          'whatisit.txt',
          [
            LEGACY_GSPVK_WHATISIT_CONTENT,
            LEGACY_GSPVK_WHATISIT_CONTENT_V2,
            LEGACY_GSPVK_WHATISIT_CONTENT_V3,
            LEGACY_GSPVK_WHATISIT_CONTENT_V4,
          ],
        ],
        [
          'music.txt',
          [
            LEGACY_GSPVK_MUSIC_CONTENT_UNNUMBERED,
            LEGACY_GSPVK_MUSIC_CONTENT_NUMBERED,
            LEGACY_GSPVK_MUSIC_CONTENT_OLD_BANNER,
          ],
        ],
        [
          'videos.txt',
          [
            LEGACY_GSPVK_VIDEOS_CONTENT_UNNUMBERED,
            LEGACY_GSPVK_VIDEOS_CONTENT_NUMBERED,
            LEGACY_GSPVK_VIDEOS_CONTENT_OLD_BANNER,
            LEGACY_GSPVK_VIDEOS_CONTENT_BANNER_V2,
          ],
        ],
      ];
      for (const [fileName, legacyContents] of legacyLists) {
        const existing = gspvkHome.children[fileName];
        const defaultFile = defaultGspvk.children[fileName];
        if (
          existing?.type === 'file' &&
          defaultFile &&
          legacyContents.includes(existing.content ?? '')
        ) {
          gspvkHome.children[fileName] = JSON.parse(JSON.stringify(defaultFile)) as VfsNode;
        }
      }
    }

    return {
      ...fallback,
      ...parsed,
      // Honor explicit URL route entry (/admin/ vs /) so returning to the library shows dynamic CS30 reactions
      route: initialRoute,
      consoleOpen:
        initialRoute === 'library' ? false : Boolean(parsed.consoleOpen),
      transitionPhase,
      pendingPrompt: null,
      activeToastId: null,
      pendingToastIds: [],
      endingModalDismissed: Boolean(parsed.endingModalDismissed),
      runStartedAt:
        typeof parsed.runStartedAt === 'number' && Number.isFinite(parsed.runStartedAt)
          ? parsed.runStartedAt
          : initialRoute === 'admin' && Boolean(parsed.consoleOpen)
            ? Date.now()
            : null,
      filesystems: loadedFilesystems,
      services: loadedServices,
      commandHistory: dedupeCommandHistory(parsed.commandHistory),
      cwdByServer: {
        ...fallback.cwdByServer,
        ...(parsed.cwdByServer ?? {}),
      },
      userStackByServer: {
        'LIB-WEB-01': Array.isArray(parsed.userStackByServer?.['LIB-WEB-01'])
          ? parsed.userStackByServer['LIB-WEB-01']
          : [],
        BKUW300PS345672: Array.isArray(parsed.userStackByServer?.BKUW300PS345672)
          ? parsed.userStackByServer.BKUW300PS345672
          : [],
      },
      sshReturnByServer:
        parsed.sshReturnByServer && typeof parsed.sshReturnByServer === 'object'
          ? parsed.sshReturnByServer
          : {},
      canonical: {
        ...fallback.canonical,
        ...(parsed.canonical ?? {}),
      },
      tinselActive: Boolean(parsed.tinselActive),
      tinselColor:
        typeof parsed.tinselColor === 'string' && parsed.tinselColor.trim()
          ? parsed.tinselColor
          : 'current',
      easterEggs: mergedEasterEggs,
    };
  } catch {
    return fallback;
  }
}

export function saveGameState(state: GameState): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const toPersist: GameState = {
      ...state,
      // Never persist half-typed password prompt across page reload
      pendingPrompt: null,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersist));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetGameState(
  initialRoute: 'library' | 'admin' = 'library'
): GameState {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
  return createInitialGameState(initialRoute);
}
