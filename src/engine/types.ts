export type ServerId = 'LIB-WEB-01' | 'BKUW300PS345672';

export type NodeType = 'file' | 'dir';

export interface VfsNode {
  name: string;
  type: NodeType;
  owner: string;
  group: string;
  /** Unix mode e.g. 0755, 0644, 0600, 0000 */
  mode: number;
  modifiedAt: string;
  size?: number;
  content?: string;
  children?: Record<string, VfsNode>;
  hiddenUntilUnlocked?: boolean;
}

export interface ServerUser {
  username: string;
  password: string;
  uid: number;
  homeDir: string;
  canSudo: boolean;
  promptSymbol: '$' | '#';
}

export interface NetworkInterface {
  name: string;
  ip: string;
  cidr: number;
  mac: string;
  state: 'UP' | 'DOWN';
}

export interface RouteEntry {
  destination: string;
  gateway: string;
  iface: string;
  metric: number;
}

export interface ServerHardwareSpec {
  hostModel: string;
  kernelRelease: string;
  shell: string;
  terminal: string;
  cpu: string;
  cpuCores?: number;
  cpuThreads?: number;
  memoryTotalMiB: number;
  memoryUsedMiB: number;
  diskDevice: string;
  diskTotalGiB: number;
  diskUsedGiB: number;
  uptimeText: string;
  uptimeMinutes: number;
  loadAverage: string[];
  asciiArt: string[];
  accentColor: 'cyan' | 'red';
}

export interface ServerConfig {
  id: ServerId;
  hostname: string;
  alias?: string;
  os: string;
  kernel: string;
  arch: string;
  lastMaintenance: string;
  motd: string[];
  interfaces: NetworkInterface[];
  routes: RouteEntry[];
  tracerouteHops: Record<string, string[]>;
  users: Record<string, ServerUser>;
  allowLocalKeysFrom?: ServerId[];
  hardware?: ServerHardwareSpec;
}

export type ServiceActiveState = 'active' | 'inactive' | 'failed';
export type ServiceSubState = 'running' | 'dead' | 'exited' | 'failed';

export interface JournalEntry {
  timestamp: string;
  unit: string;
  pid: number | null;
  message: string;
}

export interface SystemdServiceState {
  name: string;
  description: string;
  loadState: 'loaded';
  activeState: ServiceActiveState;
  subState: ServiceSubState;
  enabled: boolean;
  type: 'simple' | 'forking' | 'oneshot' | 'notify';
  pid: number | null;
  execStart: string;
  memory: string;
  user: string;
  startedAt: string;
  logs: JournalEntry[];
}

export type TransitionPhase =
  | 'idle'
  | 'dimming'
  | 'fading_ui'
  | 'ecorp_handshake'
  | 'ecorp_active';

export type EndingId = 'A' | 'B' | 'C' | 'D' | null;

export interface Achievement {
  id: string;
  endingId?: Exclude<EndingId, null> | null;
  title: string;
  subtitle: string;
  lines: string[];
}

export interface PromptParts {
  kind: 'shell' | 'password';
  user?: string;
  host?: string;
  cwd?: string;
  symbol?: '#' | '$';
  label: string;
  serverId: ServerId;
}

export interface TerminalLine {
  id: string;
  kind:
    | 'output'
    | 'command'
    | 'system'
    | 'error'
    | 'ascii'
    | 'highlight'
    | 'christmas'
    | 'newyear'
    | 'sixseven';
  text: string;
  prompt?: PromptParts;
  commandText?: string;
}

export interface PendingPrompt {
  type: 'ssh-password' | 'sudo-password' | 'su-password' | 'whatisit-confirm';
  targetUser: string;
  targetHost?: string;
  pendingCommand?: string;
  pendingPipelineParts?: string[];
  promptLabel: string;
}

export interface CanonicalProgress {
  usedDirCommand: boolean;
  visitedFsocietyDir: boolean;
  readReadme: boolean;
  inspectedDat: boolean;
  bonusUnlocked: boolean;
  stealthMonitorSilenced?: boolean;
}

export type LibrarySection =
  | 'home'
  | 'catalog'
  | 'quotes'
  | 'news'
  | 'guestbook'
  | 'contact'
  | 'site-map'
  | 'quiz'
  | 'it-dept'
  | 'not-found';

export interface LibraryEasterEggState {
  searchedKeys: string[];
  viewedKeys: string[];
  konamiUnlocked: boolean;
  visitedItDept: boolean;
  visitedGuestbook: boolean;
  found404Anomaly: boolean;
  /** Counts site revisits after connecting to CS30 for deterministic anomalies */
  siteVisitsAfterCs30: number;
}

export interface GameState {
  version: number;
  route: 'library' | 'admin';
  librarySection: LibrarySection;
  adminAuthenticated: boolean;
  adminUser: string | null;
  consoleOpen: boolean;
  activeServer: ServerId;
  activeUser: string;
  userStackByServer?: Record<ServerId, string[]>;
  sshReturnByServer?: Partial<Record<ServerId, { server: ServerId; user: string }>>;
  sudoAuthenticatedServers: Record<string, boolean>;
  cwdByServer: Record<ServerId, string>;
  oldCwdByServer?: Partial<Record<ServerId, string>>;
  filesystems: Record<ServerId, VfsNode>;
  services: Record<ServerId, Record<string, SystemdServiceState>>;
  commandHistory: string[];
  terminalLines: TerminalLine[];
  discoveredClues: string[];
  canonical: CanonicalProgress;
  easterEggs: LibraryEasterEggState;
  transitionPhase: TransitionPhase;
  matrixActive: boolean;
  snowActive: boolean;
  garlandActive: boolean;
  tinselActive: boolean;
  tinselColor: string;
  robotArtInvocationCount: number;
  ending: EndingId;
  /** True after the player dismissed the ending dialog with "Return to Terminal" (kept across reloads). */
  endingModalDismissed: boolean;
  /** Timestamp (ms) when the VNC console was first opened in the current run; null before that. */
  runStartedAt: number | null;
  unlockedAchievements: string[];
  activeToastId: string | null;
  /** Additional unlocked achievement toasts waiting to be shown one after another. */
  pendingToastIds: string[];
  pendingPrompt: PendingPrompt | null;
  /** Book IDs checked out by admin */
  checkedOutBooks: string[];
  /** Editable branch notice from Admin panel */
  branchAnnouncement: string;
}

export type LiveMonitorSpec =
  | { mode: 'top' }
  | { mode: 'watch'; command: string; intervalSec: number }
  | { mode: 'iftop' }
  | { mode: 'nload' };

export type LiveStreamSpec =
  | { kind: 'tail-f'; absPath: string }
  | { kind: 'vmstat'; intervalMs: number; count: number | null }
  | { kind: 'iostat'; intervalMs: number; count: number | null };
