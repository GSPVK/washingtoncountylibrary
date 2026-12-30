import { useEffect, useRef, useState } from 'react';
import { AchievementToast } from './components/AchievementToast';
import { AdminPortal } from './components/AdminPortal';
import { EndingModal } from './components/EndingModal';
import { FsocietyHiddenPage } from './components/FsocietyHiddenPage';
import { LibrarySite } from './components/LibrarySite';
import { SnowfallOverlay } from './components/SnowfallOverlay';
import { TerminalWindow } from './components/TerminalWindow';
import { VisualEffectsLayer } from './components/VisualEffectsLayer';
import storyData from './data/story.json';
import { getSoundpadUrl, optionalAssets } from './utils/optionalAssets';
import { pickSoundpadUrl } from './utils/soundpad';

const robotThemeUrl = optionalAssets.robotThemeUrl;
import {
  sampleIostatBlock,
  sampleTailFollowLine,
  sampleVmstatRow,
} from './engine/debianDiagnostics';
import { ElliotThought } from './engine/elliotThoughts';
import {
  loadAchievementArchive,
  loadGameState,
  markVncConsoleOpened,
  mergeAchievementsIntoArchive,
  resetGameState,
  saveAchievementArchive,
  saveGameState,
  type AchievementArchive,
} from './engine/gameState';
import {
  ALL_ACHIEVEMENTS,
  ENDINGS,
  getVaultKeepsakeNoteInfo,
  unlockAchievement,
} from './engine/story';
import {
  EasterEggSearchKey,
  hasConnectedToCs30,
} from './engine/libraryEasterEggs';
import {
  buildPingSummaryLines,
  formatPingReply,
  PingLaunchSpec,
  samplePingRtt,
} from './engine/ping';
import {
  detectHashSection,
  detectInitialRoute,
  detectNotFoundPath,
  getAppRootPath,
  getBasePath,
  isFsocietyHiddenRoute,
} from './engine/routing';
import {
  cancelTerminalInput,
  FEELINGS_INSTALL_OUTPUT,
  NanoLaunchSpec,
  processTerminalInput,
  saveNanoFile,
} from './engine/terminalEngine';
import {
  EndingId,
  GameState,
  LibraryEasterEggState,
  LiveMonitorSpec,
  LiveStreamSpec,
} from './engine/types';

declare const __ENABLE_DEV_AUTOSTART__: boolean;

const MUSIC_FADE_DURATION_MS = 900;
const MUSIC_FADE_STEP_MS = 40;

export default function App() {
  const initialRoute = detectInitialRoute();
  const initialNotFound = detectNotFoundPath();
  const initialHashSection = detectHashSection();
  const initialFsocietyHidden = isFsocietyHiddenRoute();

  const [notFoundPath, setNotFoundPath] = useState<string | null>(initialNotFound);
  const [fsocietyHidden, setFsocietyHidden] = useState<boolean>(initialFsocietyHidden);

  const [state, setState] = useState<GameState>(() => {
    const loaded = loadGameState(initialRoute);
    if (
      __ENABLE_DEV_AUTOSTART__ &&
      import.meta.env.DEV &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1'
    ) {
      return {
        ...markVncConsoleOpened(loaded),
        route: 'admin',
        adminAuthenticated: true,
        adminUser: 'library-admin',
        consoleOpen: true,
      };
    }
    if (initialRoute === 'library') {
      if (initialNotFound) {
        return {
          ...loaded,
          librarySection: 'not-found',
        };
      }
      if (initialHashSection) {
        return {
          ...loaded,
          librarySection: initialHashSection,
        };
      }
    }
    return loaded;
  });

  const [activeNano, setActiveNano] = useState<NanoLaunchSpec | null>(null);
  const [activeThought, setActiveThought] = useState<ElliotThought | null>(null);
  const [activePing, setActivePing] = useState<PingLaunchSpec | null>(null);
  const [activeStream, setActiveStream] = useState<LiveStreamSpec | null>(null);
  const [activeHtop, setActiveHtop] = useState<boolean>(false);
  const [activeMonitor, setActiveMonitor] = useState<LiveMonitorSpec | null>(null);
  const [feelingsInstallActive, setFeelingsInstallActive] = useState(false);
  const [musicActive, setMusicActive] = useState(false);
  const [musicPaused, setMusicPaused] = useState(false);
  const [musicVolume, setMusicVolume] = useState(0.5);
  const [musicElapsed, setMusicElapsed] = useState(0);
  const musicAudioRef = useRef<HTMLAudioElement | null>(null);
  const soundpadAudioRef = useRef<HTMLAudioElement | null>(null);
  const soundpadPlayedRef = useRef<string[]>([]);
  const musicFadeIntervalRef = useRef<number | null>(null);
  const [achievementArchive, setAchievementArchive] = useState<AchievementArchive>(() =>
    loadAchievementArchive()
  );
  const [previewEnding, setPreviewEnding] = useState<Exclude<EndingId, null> | null>(null);
  const [previewToastId, setPreviewToastId] = useState<string | null>(null);
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = window.localStorage.getItem('wcpl_snow_enabled');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const transitionTimersRef = useRef<number[]>([]);
  const feelingsInstallTimersRef = useRef<number[]>([]);
  const pingIntervalRef = useRef<number | null>(null);
  const pingFirstTimeoutRef = useRef<number | null>(null);
  const pingRunRef = useRef<{
    spec: PingLaunchSpec;
    transmitted: number;
    rttSamples: number[];
    startedAt: number;
  } | null>(null);
  const streamIntervalRef = useRef<number | null>(null);
  const streamRunRef = useRef<{
    spec: LiveStreamSpec;
    tick: number;
  } | null>(null);
  const stateRef = useRef<GameState>(state);
  stateRef.current = state;

  const handleToggleSnow = () => {
    setSnowEnabled((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('wcpl_snow_enabled', next ? '1' : '0');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const cancelMusicFade = () => {
    if (musicFadeIntervalRef.current !== null) {
      window.clearInterval(musicFadeIntervalRef.current);
      musicFadeIntervalRef.current = null;
    }
  };

  // robottheme.mp3 starts on successful SSH connection to CS30 and loops until the ending / reset / disconnect.
  const startRobotTheme = () => {
    if (!robotThemeUrl) return;
    cancelMusicFade();
    setMusicActive(true);
    setMusicPaused(false);
    setMusicElapsed(0);
    const audio = musicAudioRef.current;
    if (!audio) return;
    audio.loop = true;
    audio.volume = musicVolume;
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek errors before metadata is ready
    }
    const playPromise = audio.play();
    if (playPromise) {
      void playPromise.catch(() => {
        // Autoplay blocked: keep the player visible in paused state so it can be resumed manually.
        setMusicPaused(true);
      });
    }
  };

  const playSoundpadUrl = (url: string) => {
    let audio = soundpadAudioRef.current;
    if (!audio) {
      audio = new Audio();
      soundpadAudioRef.current = audio;
    }
    audio.pause();
    audio.src = url;
    audio.loop = false;
    audio.volume = 1;
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek errors before metadata is ready
    }
    const playPromise = audio.play();
    if (playPromise) {
      void playPromise.catch(() => {
        // Autoplay blocked: ignore the failed one-shot sound
      });
    }
  };

  const playRandomSoundpad = () => {
    const urls = optionalAssets.soundpadUrls;
    if (!urls || urls.length === 0) return;
    const picked = pickSoundpadUrl(urls, soundpadPlayedRef.current);
    if (!picked) return;
    soundpadPlayedRef.current = picked.played;
    playSoundpadUrl(picked.url);
  };

  const playSoundpadFile = (filename: string) => {
    const url = getSoundpadUrl(filename);
    if (!url) return;
    playSoundpadUrl(url);
  };

  const stopSoundpad = () => {
    const audio = soundpadAudioRef.current;
    if (!audio) return;
    audio.pause();
    try {
      audio.currentTime = 0;
    } catch {
      // Ignore seek errors
    }
  };

  const stopRobotTheme = () => {
    cancelMusicFade();
    const audio = musicAudioRef.current;
    setMusicActive(false);
    setMusicPaused(false);
    setMusicElapsed(0);
    if (!audio) return;
    if (audio.paused) {
      audio.volume = musicVolume;
      try {
        audio.currentTime = 0;
      } catch {
        // Ignore seek errors
      }
      return;
    }
    // Soft fade-out instead of cutting the track abruptly.
    const startVolume = audio.volume;
    const startedAt = performance.now();
    musicFadeIntervalRef.current = window.setInterval(() => {
      const current = musicAudioRef.current;
      if (!current) {
        cancelMusicFade();
        return;
      }
      const progress = Math.min(1, (performance.now() - startedAt) / MUSIC_FADE_DURATION_MS);
      current.volume = Math.max(0, startVolume * (1 - progress));
      if (progress >= 1) {
        cancelMusicFade();
        current.pause();
        current.volume = musicVolume;
        try {
          current.currentTime = 0;
        } catch {
          // Ignore seek errors
        }
      }
    }, MUSIC_FADE_STEP_MS);
  };

  const toggleRobotThemePause = () => {
    const audio = musicAudioRef.current;
    if (!audio) return;
    if (audio.paused) {
      const playPromise = audio.play();
      if (playPromise) {
        void playPromise.catch(() => setMusicPaused(true));
      }
    } else {
      audio.pause();
    }
  };

  const handleMusicVolumeChange = (value: number) => {
    const clamped = Math.min(1, Math.max(0, value));
    setMusicVolume(clamped);
    if (musicAudioRef.current) {
      musicAudioRef.current.volume = clamped;
    }
  };

  // Keep the track alive on CS30; fade it out while the ending dialog is open,
  // after leaving CS30, closing the console or resetting progress.
  useEffect(() => {
    if (!musicActive) return;
    const endingDialogOpen = Boolean(state.ending) && !state.endingModalDismissed;
    const keepPlaying =
      state.consoleOpen &&
      state.activeServer === 'BKUW300PS345672' &&
      !endingDialogOpen;
    if (!keepPlaying) {
      stopRobotTheme();
    }
  }, [
    musicActive,
    state.activeServer,
    state.consoleOpen,
    state.ending,
    state.endingModalDismissed,
  ]);

  // Restore the CS30 session soundscape after a reload (browser autoplay policy may keep it paused
  // until the player presses play in the XMMS bar).
  useEffect(() => {
    const snapshot = stateRef.current;
    if (
      snapshot.consoleOpen &&
      snapshot.activeServer === 'BKUW300PS345672' &&
      (!snapshot.ending || snapshot.endingModalDismissed)
    ) {
      startRobotTheme();
    }
  }, []);

  // Persist unlocked achievements independently from the resettable game state.
  useEffect(() => {
    if (state.unlockedAchievements.length === 0) return;
    setAchievementArchive((prev) => {
      const merged = mergeAchievementsIntoArchive(prev, state.unlockedAchievements);
      if (!merged.changed) return prev;
      saveAchievementArchive(merged.archive);
      return merged.archive;
    });
  }, [state.unlockedAchievements]);

  useEffect(() => {
    return () => {
      cancelMusicFade();
      musicAudioRef.current?.pause();
    };
  }, []);

  useEffect(() => {
    if (state.ending) {
      saveGameState(state);
      return;
    }
    const timer = window.setTimeout(() => {
      saveGameState(stateRef.current);
    }, 600);
    return () => window.clearTimeout(timer);
  }, [state]);

  useEffect(() => {
    const flushSave = () => saveGameState(stateRef.current);
    window.addEventListener('beforeunload', flushSave);
    window.addEventListener('pagehide', flushSave);
    return () => {
      window.removeEventListener('beforeunload', flushSave);
      window.removeEventListener('pagehide', flushSave);
    };
  }, []);

  // Sync URL when switching between Library and /admin/ without breaking subpath hosting
  const navigateTo = (target: 'library' | 'admin') => {
    if (typeof window !== 'undefined') {
      const base = notFoundPath ? getAppRootPath() : getBasePath();
      const nextUrl = target === 'admin' ? `${base}admin/` : base;
      try {
        window.history.pushState({ route: target }, '', nextUrl);
      } catch {
        // Fallback if pushState is restricted
      }
    }
    setNotFoundPath(null);
    setState((prev) => {
      const returningToLibrary = target === 'library' && prev.route !== 'library';
      const reachedCs30 = hasConnectedToCs30(prev);
      return {
        ...prev,
        route: target,
        librarySection: target === 'library' ? 'home' : prev.librarySection,
        easterEggs:
          returningToLibrary && reachedCs30
            ? {
                ...prev.easterEggs,
                siteVisitsAfterCs30: prev.easterEggs.siteVisitsAfterCs30 + 1,
              }
            : prev.easterEggs,
      };
    });
  };

  useEffect(() => {
    const handleLocationSync = () => {
      const route = detectInitialRoute();
      const nf = detectNotFoundPath();
      const hashSec = detectHashSection();
      setFsocietyHidden(isFsocietyHiddenRoute());
      setNotFoundPath(nf);
      setState((prev) => {
        const returningToLibrary = route === 'library' && prev.route !== 'library';
        const reachedCs30 = hasConnectedToCs30(prev);
        return {
          ...prev,
          route,
          librarySection:
            route === 'library'
              ? nf
                ? 'not-found'
                : hashSec ?? 'home'
              : prev.librarySection,
          easterEggs:
            returningToLibrary && reachedCs30
              ? {
                  ...prev.easterEggs,
                  siteVisitsAfterCs30: prev.easterEggs.siteVisitsAfterCs30 + 1,
                }
              : prev.easterEggs,
        };
      });
    };
    window.addEventListener('popstate', handleLocationSync);
    window.addEventListener('hashchange', handleLocationSync);
    return () => {
      window.removeEventListener('popstate', handleLocationSync);
      window.removeEventListener('hashchange', handleLocationSync);
    };
  }, []);

  // Subtle dynamic favicon change after CS30 connection or discovering fsociety in catalog
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const link = document.getElementById('wcpl-favicon') as HTMLLinkElement | null;
    if (!link) return;
    const altered =
      hasConnectedToCs30(state) ||
      state.easterEggs.searchedKeys.includes('fsociety');
    const normalHref =
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='4' fill='%2312366c'/%3E%3Cpath d='M7 9h8v14H7zm10 0h8v14h-8z' fill='%23eef2f7' stroke='%23cc9900' stroke-width='1.5'/%3E%3C/svg%3E";
    const alteredHref =
      "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='4' fill='%230b0f17'/%3E%3Cpath d='M7 9h8v14H7zm10 0h8v14h-8z' fill='%231e293b' stroke='%23cc0000' stroke-width='1.5'/%3E%3Ccircle cx='11' cy='15' r='1.6' fill='%23ef4444'/%3E%3Ccircle cx='21' cy='15' r='1.6' fill='%23ef4444'/%3E%3C/svg%3E";
    const desired = altered ? alteredHref : normalHref;
    if (link.href !== desired) {
      link.href = desired;
    }
  }, [state.activeServer, state.discoveredClues, state.ending, state.easterEggs.searchedKeys]);

  useEffect(() => {
    return () => {
      transitionTimersRef.current.forEach((id) => window.clearTimeout(id));
    };
  }, []);

  const clearTransitionTimers = () => {
    transitionTimersRef.current.forEach((id) => window.clearTimeout(id));
    transitionTimersRef.current = [];
  };

  const startEcorpTransitionSequence = () => {
    clearTransitionTimers();
    const msgs = storyData.transitionMessages;

    const applyIfOnCs30 = (
      lines: string[],
      phase: 'fading_ui' | 'ecorp_handshake' | 'ecorp_active'
    ) => {
      setState((prev) => {
        if (!prev.consoleOpen || prev.activeServer !== 'BKUW300PS345672') {
          return prev;
        }
        return {
          ...prev,
          transitionPhase: phase,
          terminalLines: [
            ...prev.terminalLines,
            ...lines.map((text) => ({
              id: `tr-${Date.now()}-${Math.random()}`,
              kind: 'system' as const,
              text,
            })),
          ],
        };
      });
    };

    const t1 = window.setTimeout(() => {
      applyIfOnCs30([msgs[0]], 'fading_ui');
    }, 550);

    const t2 = window.setTimeout(() => {
      applyIfOnCs30([msgs[1], msgs[2]], 'ecorp_handshake');
    }, 1450);

    const t3 = window.setTimeout(() => {
      applyIfOnCs30([msgs[3]], 'ecorp_active');
    }, 2400);

    transitionTimersRef.current = [t1, t2, t3];
  };

  const clearPingTimers = () => {
    if (pingFirstTimeoutRef.current !== null) {
      window.clearTimeout(pingFirstTimeoutRef.current);
      pingFirstTimeoutRef.current = null;
    }
    if (pingIntervalRef.current !== null) {
      window.clearInterval(pingIntervalRef.current);
      pingIntervalRef.current = null;
    }
  };

  const clearStreamTimer = () => {
    if (streamIntervalRef.current !== null) {
      window.clearInterval(streamIntervalRef.current);
      streamIntervalRef.current = null;
    }
  };

  const clearFeelingsInstallTimers = () => {
    feelingsInstallTimersRef.current.forEach((id) => window.clearTimeout(id));
    feelingsInstallTimersRef.current = [];
  };

  const appendTerminalLines = (
    texts: string[],
    kind: 'output' | 'system' | 'error' = 'output'
  ) => {
    const baseId = `ping-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newLines = texts.map((text, idx) => ({
      id: `${baseId}-${idx}`,
      kind,
      text,
    }));
    setState((prev) => {
      const next = {
        ...prev,
        terminalLines: [...prev.terminalLines, ...newLines],
      };
      stateRef.current = next;
      return next;
    });
  };

  const startFeelingsInstallSequence = () => {
    clearFeelingsInstallTimers();
    setFeelingsInstallActive(true);
    let elapsed = 0;
    FEELINGS_INSTALL_OUTPUT.forEach((entry, idx) => {
      elapsed += entry.delayMs;
      const timer = window.setTimeout(() => {
        appendTerminalLines([entry.text], entry.kind);
        if (idx === FEELINGS_INSTALL_OUTPUT.length - 1) {
          setFeelingsInstallActive(false);
          // Award Dependency Missing only after the full timed output is on screen
          setState((prev) => {
            const next = unlockAchievement(prev, 'ach-dependency-missing');
            stateRef.current = next;
            return next;
          });
        }
      }, elapsed);
      feelingsInstallTimersRef.current.push(timer);
    });
  };

  const stopActivePing = (interrupted: boolean) => {
    clearPingTimers();
    const run = pingRunRef.current;
    pingRunRef.current = null;
    setActivePing(null);
    if (!run) return;
    const elapsedMs = Date.now() - run.startedAt;
    const summary = buildPingSummaryLines(
      run.spec.target,
      run.transmitted,
      run.rttSamples,
      elapsedMs
    );
    appendTerminalLines(interrupted ? ['^C', ...summary] : summary);
  };

  const startPingSession = (launch: PingLaunchSpec) => {
    clearPingTimers();
    pingRunRef.current = {
      spec: launch,
      transmitted: 0,
      rttSamples: [],
      startedAt: Date.now(),
    };
    setActivePing(launch);

    const emitTick = () => {
      const run = pingRunRef.current;
      if (!run) return;
      run.transmitted += 1;
      const seq = run.transmitted;
      if (!run.spec.target.loss) {
        const rtt = samplePingRtt(run.spec.target);
        run.rttSamples.push(rtt);
        appendTerminalLines([formatPingReply(run.spec.target, seq, rtt)]);
      }
      if (run.spec.count !== null && run.transmitted >= run.spec.count) {
        stopActivePing(false);
      }
    };

    // First ICMP echo feels immediate (~120ms), then standard 1s cadence
    pingFirstTimeoutRef.current = window.setTimeout(() => {
      pingFirstTimeoutRef.current = null;
      emitTick();
      if (pingRunRef.current) {
        pingIntervalRef.current = window.setInterval(emitTick, 1000);
      }
    }, 120);
  };

  const stopActiveStream = (interrupted: boolean) => {
    clearStreamTimer();
    const run = streamRunRef.current;
    streamRunRef.current = null;
    setActiveStream(null);
    if (run && interrupted) {
      appendTerminalLines(['^C']);
    }
  };

  const startStreamSession = (launch: LiveStreamSpec) => {
    clearPingTimers();
    pingRunRef.current = null;
    setActivePing(null);
    clearStreamTimer();

    streamRunRef.current = { spec: launch, tick: 0 };
    setActiveStream(launch);

    const intervalMs = launch.kind === 'tail-f' ? 2200 : launch.intervalMs;

    const emitTick = () => {
      const run = streamRunRef.current;
      if (!run) return;
      run.tick += 1;

      if (run.spec.kind === 'vmstat') {
        appendTerminalLines([sampleVmstatRow(stateRef.current, run.tick)]);
        if (run.spec.count !== null && run.tick + 1 >= run.spec.count) {
          stopActiveStream(false);
        }
      } else if (run.spec.kind === 'iostat') {
        appendTerminalLines(sampleIostatBlock(stateRef.current, run.tick));
        if (run.spec.count !== null && run.tick + 1 >= run.spec.count) {
          stopActiveStream(false);
        }
      } else {
        const line = sampleTailFollowLine(stateRef.current, run.spec.absPath, run.tick);
        if (line) {
          appendTerminalLines([line]);
        }
      }
    };

    streamIntervalRef.current = window.setInterval(emitTick, intervalMs);
  };

  const handleRunWatchCommand = (cmd: string): string[] => {
    const snapshot = stateRef.current;
    const prevLen = snapshot.terminalLines.length;
    const res = processTerminalInput(snapshot, cmd);
    // Skip echoed prompt line (index prevLen) so watch displays clean command output
    return res.nextState.terminalLines.slice(prevLen + 1).map((l) => l.text);
  };

  useEffect(() => {
    return () => {
      clearPingTimers();
      clearStreamTimer();
      clearFeelingsInstallTimers();
    };
  }, []);

  const stopConsoleRuntime = () => {
    stopRobotTheme();
    stopSoundpad();
    clearTransitionTimers();
    clearPingTimers();
    clearStreamTimer();
    clearFeelingsInstallTimers();
    setFeelingsInstallActive(false);
    pingRunRef.current = null;
    streamRunRef.current = null;
    setActivePing(null);
    setActiveStream(null);
    setActiveHtop(false);
    setActiveMonitor(null);
    setActiveNano(null);
    setActiveThought(null);
  };

  const handleCancelTerminalInput = (currentInput: string) => {
    const nextState = cancelTerminalInput(stateRef.current, currentInput);
    stateRef.current = nextState;
    setState(nextState);
  };

  const handleExecuteTerminalInput = (rawInput: string) => {
    const prev = stateRef.current;
    const result = processTerminalInput(prev, rawInput);
    stateRef.current = result.nextState;
    setState(result.nextState);
    if (result.openNano) {
      setActiveNano(result.openNano);
    }
    if (result.openElliotThought) {
      setActiveThought(result.openElliotThought);
    }
    if (result.cheatPreviewAchievement) {
      const achievementIds = ALL_ACHIEVEMENTS.map((achievement) => achievement.id);
      const randomId = achievementIds[Math.floor(Math.random() * achievementIds.length)];
      setPreviewToastId(randomId ?? null);
    }
    if (result.cheatPreviewEnding) {
      const endingIds: Array<Exclude<EndingId, null>> = ['A', 'B', 'C', 'D'];
      const randomEnding = endingIds[Math.floor(Math.random() * endingIds.length)];
      setPreviewEnding(randomEnding);
    }
    if (result.startFeelingsInstall) {
      startFeelingsInstallSequence();
    }
    if (result.startPing) {
      clearStreamTimer();
      streamRunRef.current = null;
      setActiveStream(null);
      startPingSession(result.startPing);
    }
    if (result.startStream) {
      startStreamSession(result.startStream);
    }
    if (result.openHtop) {
      setActiveMonitor(null);
      setActiveHtop(true);
    }
    if (result.openMonitor) {
      setActiveHtop(false);
      setActiveMonitor(result.openMonitor);
    }
    if (result.closeConsole) {
      clearTransitionTimers();
      clearPingTimers();
      clearStreamTimer();
      clearFeelingsInstallTimers();
      stopSoundpad();
      setFeelingsInstallActive(false);
      pingRunRef.current = null;
      streamRunRef.current = null;
      setActivePing(null);
      setActiveStream(null);
      setActiveHtop(false);
      setActiveMonitor(null);
      setActiveNano(null);
      setActiveThought(null);
    }
    if (!result.startEcorpTransition && result.nextState.activeServer !== 'BKUW300PS345672') {
      clearTransitionTimers();
    }
    if (result.playSoundpad) {
      playRandomSoundpad();
    }
    if (result.playSoundpadFile) {
      playSoundpadFile(result.playSoundpadFile);
    }
    if (result.startEcorpTransition) {
      startEcorpTransitionSequence();
      startRobotTheme();
    }
  };

  const handleSaveNano = (
    targetPath: string,
    content: string,
    effectiveUser: string
  ) => {
    const prev = stateRef.current;
    const res = saveNanoFile(prev, targetPath, content, effectiveUser);
    if (!res.ok) {
      return { ok: false as const, error: res.error };
    }
    stateRef.current = res.nextState;
    setState(res.nextState);
    if (!prev.ending && res.nextState.ending) {
      setActiveNano(null);
    }
    return {
      ok: true as const,
      savedPath: res.savedPath,
      linesWritten: res.linesWritten,
    };
  };

  const handleResetGame = () => {
    stopRobotTheme();
    stopSoundpad();
    soundpadPlayedRef.current = [];
    setPreviewEnding(null);
    setPreviewToastId(null);
    clearTransitionTimers();
    clearPingTimers();
    clearStreamTimer();
    clearFeelingsInstallTimers();
    setFeelingsInstallActive(false);
    pingRunRef.current = null;
    streamRunRef.current = null;
    setActivePing(null);
    setActiveStream(null);
    setActiveHtop(false);
    setActiveMonitor(null);
    setActiveNano(null);
    setActiveThought(null);
    setFsocietyHidden(false);
    setNotFoundPath(null);
    const fresh = resetGameState('library');
    setState(fresh);
    if (typeof window !== 'undefined') {
      const base = getBasePath();
      try {
        window.history.pushState({ route: 'library' }, '', base);
      } catch {
        // Ignore
      }
    }
  };

  const handleRecordSearchEgg = (key: EasterEggSearchKey) => {
    setState((prev) => {
      if (prev.easterEggs.searchedKeys.includes(key)) {
        return prev;
      }
      return {
        ...prev,
        easterEggs: {
          ...prev.easterEggs,
          searchedKeys: [...prev.easterEggs.searchedKeys, key],
        },
      };
    });
  };

  const handleUpdateEasterEggs = (patch: Partial<LibraryEasterEggState>) => {
    setState((prev) => ({
      ...prev,
      easterEggs: {
        ...prev.easterEggs,
        ...patch,
      },
    }));
  };

  const handleNavigateNotFound = (path: string) => {
    setNotFoundPath(path);
    if (typeof window !== 'undefined') {
      try {
        window.history.pushState({ route: 'library', notFound: path }, '', `#${path}`);
      } catch {
        // Ignore
      }
    }
    setState((prev) => ({
      ...prev,
      route: 'library',
      librarySection: 'not-found',
    }));
  };

  const isEcorpOverlayActive =
    state.transitionPhase !== 'idle' && state.consoleOpen;
  const hideBackgroundLibrary =
    state.transitionPhase === 'ecorp_active' && state.consoleOpen;
  const modalEnding: EndingId =
    previewEnding ?? (state.ending && !state.endingModalDismissed ? state.ending : null);
  const displayedToastId = previewToastId ?? state.activeToastId;

  return (
    <div
      data-game-server={state.activeServer}
      data-transition-phase={state.transitionPhase}
      data-ending={state.ending ?? 'none'}
    >
      {robotThemeUrl && (
        <audio
          ref={musicAudioRef}
          src={robotThemeUrl}
          loop
          preload="auto"
          aria-hidden="true"
          onTimeUpdate={(e) => setMusicElapsed(e.currentTarget.currentTime)}
          onPlay={() => setMusicPaused(false)}
          onPause={() => setMusicPaused(true)}
        />
      )}

      {/* Gentle winter snowfall + interactive brushable ledge snowdrifts (paused while terminal covers screen) */}
      <SnowfallOverlay active={snowEnabled} paused={isEcorpOverlayActive || state.consoleOpen} />

      {/* Underlying Library / Admin interface (fades out during E Corp transition) */}
      {!hideBackgroundLibrary && (
        <div
          className={`transition-opacity duration-1000 ${
            isEcorpOverlayActive &&
            (state.transitionPhase === 'fading_ui' ||
              state.transitionPhase === 'ecorp_handshake')
              ? 'opacity-15 pointer-events-none'
              : 'opacity-100'
          }`}
        >
          {state.route === 'library' ? (
            <LibrarySite
              state={state}
              notFoundPath={notFoundPath}
              onSelectSection={(librarySection) => {
                if (librarySection !== 'not-found') {
                  const wasNotFound = Boolean(notFoundPath);
                  setNotFoundPath(null);
                  if (typeof window !== 'undefined') {
                    const base = wasNotFound ? getAppRootPath() : getBasePath();
                    const sectionHashes: Partial<Record<typeof librarySection, string>> = {
                      guestbook: '#/guestbook',
                      'it-dept': '#/it-dept',
                      quiz: '#/quiz',
                      quotes: '#/quotes',
                      catalog: '#/catalog',
                      news: '#/news',
                      contact: '#/contact',
                      'site-map': '#/site-map',
                    };
                    const targetHash = sectionHashes[librarySection] ?? '';
                    try {
                      window.history.replaceState(
                        { route: 'library' },
                        '',
                        targetHash ? `${base}${targetHash}` : base
                      );
                    } catch {
                      // Ignore
                    }
                  }
                }
                setState((prev) => ({ ...prev, librarySection }));
              }}
              onOpenAdmin={() => navigateTo('admin')}
              onResetGame={handleResetGame}
              onRecordSearchEgg={handleRecordSearchEgg}
              onUpdateEasterEggs={handleUpdateEasterEggs}
              onNavigateNotFound={handleNavigateNotFound}
              snowEnabled={snowEnabled}
              onToggleSnow={handleToggleSnow}
            />
          ) : (
            <AdminPortal
              state={state}
              achievementArchive={achievementArchive}
              onLoginSuccess={(username) =>
                setState((prev) => ({
                  ...prev,
                  adminAuthenticated: true,
                  adminUser: username,
                }))
              }
              onLogout={() => {
                stopConsoleRuntime();
                setState((prev) => ({
                  ...prev,
                  adminAuthenticated: false,
                  adminUser: null,
                  consoleOpen: false,
                }));
              }}
              onReturnToLibrary={() => navigateTo('library')}
              onOpenConsole={() => {
                const snapshot = stateRef.current;
                if (
                  snapshot.activeServer === 'BKUW300PS345672' &&
                  (!snapshot.ending || snapshot.endingModalDismissed)
                ) {
                  startRobotTheme();
                }
                setState((prev) => markVncConsoleOpened({ ...prev, consoleOpen: true }));
              }}
              onToggleBookCheckout={(bookId) =>
                setState((prev) => {
                  const exists = prev.checkedOutBooks.includes(bookId);
                  return {
                    ...prev,
                    checkedOutBooks: exists
                      ? prev.checkedOutBooks.filter((id) => id !== bookId)
                      : [...prev.checkedOutBooks, bookId],
                  };
                })
              }
              onUpdateAnnouncement={(branchAnnouncement) =>
                setState((prev) => ({ ...prev, branchAnnouncement }))
              }
              onResetGame={handleResetGame}
            />
          )}
        </div>
      )}

      {/* E Corp Visual Transition Layer */}
      <VisualEffectsLayer
        transitionPhase={state.consoleOpen ? state.transitionPhase : 'idle'}
      />

      {/* Virtual VNC / E Corp SSH Console */}
      {state.consoleOpen && (
        <TerminalWindow
          state={state}
          activeNano={activeNano}
          activeThought={activeThought}
          activeHtop={activeHtop}
          activeMonitor={activeMonitor}
          isPinging={Boolean(activePing)}
          isStreaming={Boolean(activeStream)}
          isInstalling={feelingsInstallActive}
          streamLabel={
            activePing
              ? 'ping'
              : activeStream?.kind === 'tail-f'
                ? 'tail -f'
                : activeStream?.kind ?? null
          }
          onStopPing={() => {
            if (activePing) stopActivePing(true);
            else if (activeStream) stopActiveStream(true);
          }}
          onExitHtop={() => setActiveHtop(false)}
          onExitMonitor={() => setActiveMonitor(null)}
          onRunWatchCommand={handleRunWatchCommand}
          onExecuteInput={handleExecuteTerminalInput}
          onCancelInput={handleCancelTerminalInput}
          onSaveNano={handleSaveNano}
          onExitNano={() => setActiveNano(null)}
          onCloseThought={() => setActiveThought(null)}
          musicPlayer={
            musicActive
              ? {
                  paused: musicPaused,
                  volume: musicVolume,
                  elapsedSec: musicElapsed,
                  onTogglePause: toggleRobotThemePause,
                  onVolumeChange: handleMusicVolumeChange,
                }
              : null
          }
          onCloseConsole={() => {
            stopConsoleRuntime();
            setState((prev) => ({ ...prev, consoleOpen: false }));
          }}
          onShowEnding={() =>
            setState((prev) => ({ ...prev, endingModalDismissed: false }))
          }
          onResetGame={handleResetGame}
        />
      )}

      {/* Hidden full-screen /fsociety page (unlinked from site navigation) */}
      {fsocietyHidden && !state.consoleOpen && (
        <FsocietyHiddenPage
          state={state}
          onReturnHome={() => {
            setFsocietyHidden(false);
            setNotFoundPath(null);
            if (typeof window !== 'undefined') {
              const root = getAppRootPath();
              try {
                window.history.replaceState({ route: 'library' }, '', root);
              } catch {
                // Ignore
              }
            }
            setState((prev) => ({
              ...prev,
              route: 'library',
              librarySection: 'home',
            }));
          }}
        />
      )}

      {/* Ending Modal (real ending or cheat preview) */}
      {modalEnding && (() => {
        const noteInfo =
          modalEnding === 'C'
            ? getVaultKeepsakeNoteInfo(state.filesystems.BKUW300PS345672)
            : null;
        return (
        <EndingModal
          ending={modalEnding}
          unlockedAchievements={state.unlockedAchievements}
          bonusUnlocked={state.canonical.bonusUnlocked}
          stealthMonitorSilenced={Boolean(state.canonical.stealthMonitorSilenced)}
          vaultNote={noteInfo?.note ?? null}
          vaultNotePath={noteInfo?.path ?? null}
          onContinueExploring={() => {
            if (previewEnding) {
              // Cheat preview: just close the dialog, leave progress/ending untouched.
              setPreviewEnding(null);
              window.setTimeout(() => {
                const input = document.getElementById('terminal-command-input') as HTMLInputElement | null;
                input?.focus();
              }, 0);
              return;
            }
            setState((prev) => ({ ...prev, endingModalDismissed: true }));
            if (
              stateRef.current.consoleOpen &&
              stateRef.current.activeServer === 'BKUW300PS345672'
            ) {
              const endingNow = stateRef.current.ending;
              if (endingNow) {
                const consequence =
                  endingNow === 'A'
                    ? '/root/fsociety was purged.'
                    : endingNow === 'C'
                      ? 'Originals remain intact; vault copy kept.'
                      : endingNow === 'D'
                        ? "You replayed Elliot's command sequence; the files remain where he left them."
                        : '/root/fsociety originals remain intact.';
                appendTerminalLines(
                  [
                    `[SESSION] ${ENDINGS[endingNow].title} is already archived. ${consequence}`,
                    '[SYS] Free-roam on CS30. Use Reset in the terminal header (or Reset Progress) to start a new run.',
                  ],
                  'system'
                );
              }
              startRobotTheme();
            }
            window.setTimeout(() => {
              const input = document.getElementById('terminal-command-input') as HTMLInputElement | null;
              input?.focus();
            }, 0);
          }}
          onResetGame={handleResetGame}
        />
        );
      })()}

      {/* Guru Meditation-style Achievement Notification (real achievement or cheat preview) */}
      <AchievementToast
        key={displayedToastId ?? 'achievement-toast'}
        achievementId={displayedToastId}
        onDismiss={() => {
          if (previewToastId) {
            setPreviewToastId(null);
          } else {
            setState((prev) => {
              const [nextToastId, ...rest] = prev.pendingToastIds;
              return {
                ...prev,
                activeToastId: nextToastId ?? null,
                pendingToastIds: rest,
              };
            });
          }
        }}
      />
    </div>
  );
}
