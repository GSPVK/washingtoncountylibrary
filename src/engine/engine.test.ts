import test from 'node:test';
import assert from 'node:assert/strict';
import { parseAnsiSegments, stripAnsi } from './ansi';
import { authenticatePortal } from './auth';
import { sampleTailFollowLine } from './debianDiagnostics';
import {
  createInitialGameState,
  loadGameState,
  markVncConsoleOpened,
  mergeAchievementsIntoArchive,
  STORAGE_KEY,
} from './gameState';
import {
  evaluateNotFoundAnomaly,
  getDeterministicVisitorCounter,
  getWeatherWidgetData,
  matchEasterEggSearchKey,
  resolveCatalogSearch,
} from './libraryEasterEggs';
import {
  buildPingSummaryLines,
  computeRttStats,
  formatPingReply,
  parsePingArgs,
  resolvePingTarget,
} from './ping';
import { parseCommand } from './parser';
import { shouldResetSnowCycleOnResize } from './shovelerDialogue';
import {
  calculateQuizScore,
  CAR_QUIZ_QUESTIONS,
  createShuffledQuiz,
  getOptionFeedback,
  getQuizResultSummary,
} from './carQuiz';
import {
  detectHashSection,
  detectInitialRoute,
  detectNotFoundPath,
  getAppRootPath,
  getBasePath,
  isFsocietyHiddenRoute,
} from './routing';
import {
  ALL_ACHIEVEMENTS,
  applyEnding,
  getVaultKeepsakeNote,
  getVaultKeepsakeNoteInfo,
} from './story';
import { resolveTabCompletion } from './tabComplete';
import {
  cancelTerminalInput,
  FEELINGS_INSTALL_OUTPUT,
  getPromptParts,
  processTerminalInput,
  saveNanoFile,
} from './terminalEngine';
import { getNodeDirect, writeFileContent } from './vfs';
import { pickSoundpadUrl } from '../utils/soundpad';

function runCmds(state: ReturnType<typeof createInitialGameState>, cmds: string[]) {
  let current = state;
  let lastResult = processTerminalInput(current, '');
  for (const cmd of cmds) {
    lastResult = processTerminalInput(current, cmd);
    current = lastResult.nextState;
  }
  return { state: current, lastResult };
}

test('portal auth accepts valid library-admin credentials and rejects invalid ones', () => {
  assert.equal(authenticatePortal('library-admin', 'wcpl-legacy').ok, true);
  assert.equal(authenticatePortal('library-admin', 'wrong').ok, false);
  assert.equal(authenticatePortal('', '').ok, false);
});

test('LIB-WEB-01 enforces chmod permissions on ecorp_relay.cred and rejects invalid SSH', () => {
  let state = createInitialGameState('admin');
  let res = runCmds(state, ['cat /opt/library/ecorp_relay.cred']);
  assert.ok(
    res.state.terminalLines.some((l) => l.text.includes('Permission denied')),
    'Should deny reading 0000 credential file before chmod'
  );

  res = runCmds(res.state, [
    'chmod 600 /opt/library/ecorp_relay.cred',
    'cat /opt/library/ecorp_relay.cred',
  ]);
  assert.ok(
    res.state.terminalLines.some((l) => l.text.includes('SSH_USER=e_maint')),
    'Should read SSH credentials after chmod 600'
  );

  // Wrong SSH password should refuse access
  res = runCmds(res.state, ['ssh e_maint@10.30.14.30', 'wrongpass']);
  assert.equal(res.state.activeServer, 'LIB-WEB-01');
  assert.ok(
    res.state.terminalLines.some((l) => l.text.includes('Permission denied'))
  );

  // Valid SSH credentials connect to BKUW300PS345672 and trigger E Corp transition
  res = runCmds(res.state, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']);
  assert.equal(res.state.activeServer, 'BKUW300PS345672');
  assert.equal(res.state.activeUser, 'e_maint');
  assert.equal(res.lastResult.startEcorpTransition, true);
});

test('CS30 permission enforcement, canonical /dir bonus unlock, and hidden commands', () => {
  let state = createInitialGameState('admin');
  state = runCmds(state, ['ssh e_maint@BKUW300PS345672', 'ecorp#2015!cs30']).state;

  // Without sudo, /root/fsociety is inaccessible
  let res = runCmds(state, ['ls /root/fsociety']);
  assert.ok(res.state.terminalLines.some((l) => l.text.includes('Permission denied')));

  // Hidden commands work and do not appear in help
  const helpStart = res.state.terminalLines.length;
  res = runCmds(res.state, ['help']);
  const helpLines = stripAnsi(
    res.state.terminalLines.slice(helpStart).map((l) => l.text).join('\n')
  );
  assert.equal(helpLines.includes('matrix'), false);
  assert.equal(helpLines.includes('fsociety'), false);
  assert.equal(helpLines.includes('iddqd'), false);
  assert.equal(helpLines.includes('nano'), true);
  assert.equal(helpLines.includes('SYSTEM INFORMATION'), true);
  assert.equal(helpLines.includes('PROCESSES & SERVICES'), true);
  assert.equal(helpLines.includes('neofetch'), true);
  assert.equal(helpLines.includes('systemctl'), true);

  res = runCmds(res.state, ['matrix', 'fsociety', 'hello', 'love']);
  assert.equal(res.state.matrixActive, true);
  assert.ok(res.state.terminalLines.some((l) => l.text.includes('Hello, friend.')));

  // Canonical sequence unlocks .hellofriend.log
  res = runCmds(res.state, [
    '/dir',
    'sudo ls -la /root/fsociety',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'sudo cat /root/fsociety/fsociety00.dat',
  ]);
  assert.equal(res.state.canonical.bonusUnlocked, true);
  assert.ok(
    res.state.terminalLines.some((l) => l.text.includes('LEAVE ME HERE'))
  );

  res = runCmds(res.state, ['sudo cat /root/fsociety/.hellofriend.log']);
  assert.ok(
    res.state.terminalLines.some((l) => l.text.includes('Decide what deserves to survive'))
  );
});

test('date command and new VFS timestamps use current browser time while plot logs keep 2009 dates', () => {
  const state = createInitialGameState('admin');
  const currentYear = String(new Date().getFullYear());
  const dateRes = runCmds(state, ['date']);
  const dateLine =
    dateRes.state.terminalLines[dateRes.state.terminalLines.length - 1]?.text ?? '';
  assert.equal(dateLine.includes('2009'), false);
  assert.equal(dateLine.includes(currentYear), true);

  const res = runCmds(dateRes.state, ['touch notes.txt', 'mkdir drafts']);

  const notesNode = getNodeDirect(res.state.filesystems['LIB-WEB-01'], '/home/library-admin/notes.txt');
  const draftsNode = getNodeDirect(res.state.filesystems['LIB-WEB-01'], '/home/library-admin/drafts');
  assert.ok(notesNode?.modifiedAt.startsWith(currentYear));
  assert.ok(draftsNode?.modifiedAt.startsWith(currentYear));

  // Pre-existing 2015 incident log uses 2015-11-17 while base OS setup stays 2009-11-17
  const authLog = getNodeDirect(res.state.filesystems['LIB-WEB-01'], '/var/log/auth.log');
  assert.equal(authLog?.modifiedAt, '2015-11-17 02:19');
  const setupLog = getNodeDirect(res.state.filesystems['LIB-WEB-01'], '/root/setup.log');
  assert.equal(setupLog?.modifiedAt, '2009-11-17 01:00');
});

test('nano enforces VFS permissions, creates/edits multiline files, and persists edits', () => {
  let state = createInitialGameState('admin');

  // Cannot edit root-owned /etc/hosts or 0000 /opt/library/ecorp_relay.cred
  let res = runCmds(state, ['nano /etc/hosts']);
  assert.equal(res.lastResult.openNano, undefined);
  assert.ok(res.state.terminalLines.some((l) => l.text.includes('Permission denied')));

  res = runCmds(res.state, ['nano /opt/library/ecorp_relay.cred']);
  assert.equal(res.lastResult.openNano, undefined);
  assert.ok(res.state.terminalLines.some((l) => l.text.includes('Permission denied')));

  // Direct writeFileContent bypass attempt also fails without permissions
  const deniedWrite = writeFileContent(
    res.state.filesystems['LIB-WEB-01'],
    '/etc/hosts',
    'hacked',
    'library-admin'
  );
  assert.equal(deniedWrite.ok, false);

  // Creating a new file in own home dir succeeds
  res = runCmds(res.state, ['nano todo.txt']);
  assert.ok(res.lastResult.openNano);
  assert.equal(res.lastResult.openNano?.isNewFile, true);
  assert.equal(res.lastResult.openNano?.filePath, '/home/library-admin/todo.txt');

  const saved = saveNanoFile(
    res.state,
    '/home/library-admin/todo.txt',
    'line one\nline two\nline three',
    'library-admin'
  );
  assert.equal(saved.ok, true);
  if (saved.ok) {
    assert.equal(saved.linesWritten, 3);
    const catRes = runCmds(saved.nextState, ['cat /home/library-admin/todo.txt']);
    assert.ok(catRes.state.terminalLines.some((l) => l.text === 'line two'));
  }

  // Symbolic + comma-separated chmod and recursive cp/rm
  const symRes = runCmds(saved.ok ? saved.nextState : res.state, [
    'chmod u+rw,go-rw todo.txt',
    'mkdir -p archive/sub',
    'cp todo.txt archive/sub/copy.txt',
    'cat archive/sub/copy.txt',
    'rm archive/sub',
  ]);
  assert.ok(symRes.state.terminalLines.some((l) => l.text === 'line three'));
  assert.ok(symRes.state.terminalLines.some((l) => l.text.includes('Is a directory')));
});

test('Ending A requires deleting /root/fsociety or BOTH original files (not just one)', () => {
  let state = createInitialGameState('admin');
  state = runCmds(state, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;

  // Deleting ONLY readme.txt must NOT unlock Ending A
  let partial = runCmds(state, ['sudo rm /root/fsociety/readme.txt', 'ecorp#2015!cs30']).state;
  assert.equal(partial.ending, null);

  // Deleting the remaining fsociety00.dat now completes full deletion -> Ending A
  partial = runCmds(partial, ['sudo rm /root/fsociety/fsociety00.dat']).state;
  assert.equal(partial.ending, 'A');
  assert.ok(partial.unlockedAchievements.includes('ach-corporate-peace'));

  // Subsequent commands do not mutate ending A
  const after = runCmds(partial, ['exit']).state;
  assert.equal(after.ending, 'A');
  assert.equal(after.activeServer, 'LIB-WEB-01');
});

test('Ending B triggers via exit, logout, or leave identically when originals stay intact', () => {
  for (const cmd of ['exit', 'logout', 'leave'] as const) {
    let state = createInitialGameState('admin');
    state = runCmds(state, [
      'ssh e_maint@10.30.14.30',
      'ecorp#2015!cs30',
      'sudo cat /root/fsociety/readme.txt',
      'ecorp#2015!cs30',
      cmd,
    ]).state;

    assert.equal(state.ending, 'B');
    assert.ok(state.unlockedAchievements.includes('ach-leave-me-here'));
  }
});

test('Ending C requires BOTH files copied to safe directory (1 file gives Ending B)', () => {
  // Only 1 file copied -> Ending B on exit
  let stateOne = createInitialGameState('admin');
  stateOne = runCmds(stateOne, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo cp /root/fsociety/fsociety00.dat /home/e_maint/vault/',
    'logout',
  ]).state;
  assert.equal(stateOne.ending, 'B');

  // Both files copied recursively via cp -r -> Ending C on leave (even after sudo su -> root -> leave)
  let stateBoth = createInitialGameState('admin');
  stateBoth = runCmds(stateBoth, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo cp -r /root/fsociety /home/e_maint/vault/',
    'sudo su',
    'leave',
    'leave',
  ]).state;
  assert.equal(stateBoth.ending, 'C');
  assert.ok(stateBoth.unlockedAchievements.includes('ach-third-option'));
});

test('GitHub Pages routing resolves base path and route across all subpath URL variants', () => {
  const variants: Array<{ path: string; expectedBase: string; expectedRoute: 'library' | 'admin' }> = [
    { path: '/repository/', expectedBase: '/repository/', expectedRoute: 'library' },
    { path: '/repository', expectedBase: '/repository/', expectedRoute: 'library' },
    { path: '/repository/index.html', expectedBase: '/repository/', expectedRoute: 'library' },
    { path: '/repository/admin/', expectedBase: '/repository/', expectedRoute: 'admin' },
    { path: '/repository/admin', expectedBase: '/repository/', expectedRoute: 'admin' },
    { path: '/repository/admin/index.html', expectedBase: '/repository/', expectedRoute: 'admin' },
    { path: '/', expectedBase: '/', expectedRoute: 'library' },
    { path: '/index.html', expectedBase: '/', expectedRoute: 'library' },
    { path: '/admin/', expectedBase: '/', expectedRoute: 'admin' },
    { path: '/admin', expectedBase: '/', expectedRoute: 'admin' },
    { path: '/admin/index.html', expectedBase: '/', expectedRoute: 'admin' },
  ];

  for (const v of variants) {
    assert.equal(getBasePath(v.path), v.expectedBase, `getBasePath failed for ${v.path}`);
    assert.equal(detectInitialRoute(v.path, '', ''), v.expectedRoute, `detectInitialRoute failed for ${v.path}`);
  }
});

test('terminal prompt metadata and ANSI styles remain isolated across commands, errors, clear, su, and ssh', () => {
  let state = createInitialGameState('admin');
  state = runCmds(state, [
    'ls',
    'nonexistent_command',
    'neofetch',
    'su',
    'ecorp-root-lib01',
    'whoami',
    'exit',
    'history',
  ]).state;

  const cmdLines = state.terminalLines.filter((l) => l.kind === 'command');
  assert.ok(cmdLines.length >= 6);
  for (const line of cmdLines) {
    assert.ok(line.prompt, `Expected structured prompt on command line: ${line.text}`);
    assert.ok(line.prompt.label.length > 0);
  }
  const rootWhoami = cmdLines.find((l) => l.commandText === 'whoami');
  assert.equal(rootWhoami?.prompt?.user, 'root');
  assert.equal(rootWhoami?.prompt?.host, 'LIB-WEB-01');

  // ANSI parser must isolate state per line
  const segs = parseAnsiSegments('\x1b[1;31mRED\x1b[0m plain');
  assert.equal(segs[0]?.style.fg, '#ef4444');
  assert.equal(segs[0]?.style.bold, true);
  assert.equal(segs[1]?.style.fg, undefined);
  assert.equal(segs[1]?.text, ' plain');

  // clear resets log but subsequent commands keep structured prompt
  state = runCmds(state, ['clear', 'pwd']).state;
  assert.equal(state.terminalLines.length, 2);
  assert.equal(state.terminalLines[0]?.prompt?.user, 'library-admin');
  assert.equal(state.terminalLines[0]?.prompt?.host, 'LIB-WEB-01');
});

test('neofetch renders distinct deterministic server-specific output for LIB-WEB-01 and CS30', () => {
  const libState = createInitialGameState('admin');
  const libRes = runCmds(libState, ['neofetch']).state;
  const libOut = stripAnsi(libRes.terminalLines.map((l) => l.text).join('\n'));
  assert.ok(libOut.includes('library-admin@LIB-WEB-01'));
  assert.ok(libOut.includes('Dell PowerEdge 1950'));
  assert.ok(libOut.includes('2.6.26-2-686'));

  // Deterministic on repeated runs
  const libRes2 = runCmds(libState, ['neofetch']).state;
  assert.deepEqual(
    libRes.terminalLines.slice(-14).map((l) => l.text),
    libRes2.terminalLines.slice(-14).map((l) => l.text)
  );

  // CS30 shows E-CORP hardware and different ASCII art
  const cs30State = runCmds(libState, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'neofetch',
  ]).state;
  const cs30Out = stripAnsi(cs30State.terminalLines.map((l) => l.text).join('\n'));
  assert.ok(cs30Out.includes('e_maint@BKUW300PS345672'));
  assert.ok(cs30Out.includes('E - C O R P'));
  assert.ok(cs30Out.includes('4.1.0-2-amd64'));
  assert.ok(cs30Out.includes('Debian GNU/Linux 8.2 (jessie)'));
  assert.ok(cs30Out.includes('PowerEdge R730xd'));
  assert.ok(cs30Out.includes('Xeon E5-2699 v3'));
  assert.ok(cs30Out.includes('128864 MiB / 524288 MiB (25%)'));
  assert.ok(cs30Out.includes('2304.0 GiB / 7680.0 GiB (30%)'));
});

test('systemd systemctl and journalctl manage service state, enforce sudo, and reflect in ps', () => {
  let state = createInitialGameState('admin');

  // Non-root cannot stop nginx
  let res = runCmds(state, ['systemctl stop nginx.service']);
  assert.ok(res.state.terminalLines.some((l) => l.text.includes('Interactive authentication required')));
  assert.equal(res.state.services['LIB-WEB-01']['nginx.service'].activeState, 'active');

  // Unknown unit is rejected
  res = runCmds(res.state, ['sudo systemctl start ghost-unit', 'wcpl-legacy']);
  assert.ok(res.state.terminalLines.some((l) => l.text.includes('could not be found')));

  // Sudo stop nginx updates state, removes from ps aux, and logs to journalctl
  res = runCmds(res.state, [
    'sudo systemctl stop nginx',
    'systemctl is-active nginx',
    'ps aux',
    'journalctl -u nginx -n 1',
  ]);
  assert.equal(res.state.services['LIB-WEB-01']['nginx.service'].activeState, 'inactive');
  assert.ok(res.state.terminalLines.some((l) => l.text === 'inactive'));
  const psLines = res.state.terminalLines.filter((l) => l.text.includes('/usr/sbin/nginx'));
  assert.equal(psLines.length, 0);
  assert.ok(res.state.terminalLines.some((l) => l.text.includes('Stopped A high performance web server')));

  // Restarting brings it back to active and enables disable/enable persistence
  res = runCmds(res.state, [
    'sudo systemctl start nginx',
    'sudo systemctl disable library-backup',
    'systemctl is-enabled library-backup',
  ]);
  assert.equal(res.state.services['LIB-WEB-01']['nginx.service'].activeState, 'active');
  assert.equal(res.state.services['LIB-WEB-01']['library-backup.service'].enabled, false);

  // CS30 fsociety-monitor.service details visible via status/journalctl without exposing payload in list-units
  let cs30 = runCmds(res.state, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  const listBefore = cs30.terminalLines.length;
  cs30 = runCmds(cs30, ['systemctl list-units']).state;
  const listOut = stripAnsi(cs30.terminalLines.slice(listBefore).map((l) => l.text).join('\n'));
  assert.ok(listOut.includes('fsociety-monitor.service'));
  assert.equal(listOut.includes('DORMANT_PHASE_01'), false);

  cs30 = runCmds(cs30, ['journalctl -u fsociety-monitor -f']).state;
  const journalOut = cs30.terminalLines.map((l) => l.text).join('\n');
  assert.ok(journalOut.includes('DORMANT_PHASE_01'));
  assert.ok(journalOut.includes('Follow mode (-f) is simulated'));
});

test('extra Linux utilities respect VFS permissions and server specs', () => {
  let state = createInitialGameState('admin');
  const res = runCmds(state, [
    'df -h',
    'free -h',
    'uptime',
    'who',
    'w',
    'env',
    'printenv HOSTNAME',
    'which neofetch',
    'which nonexistent_bin',
    'stat /etc/hosts',
    'file /opt/library/backup.conf',
    'du -sh /opt/library',
    'find / -name *.cred',
    'grep -in CS30 /opt/library/backup.conf',
    'less /etc/hosts',
  ]).state;

  const out = stripAnsi(res.terminalLines.map((l) => l.text).join('\n'));
  assert.ok(out.includes('/dev/sda1'));
  assert.ok(out.includes('1.0Gi'));
  assert.ok(out.includes('load average:'));
  assert.ok(out.includes('LIB-WEB-01'));
  assert.ok(out.includes('/usr/bin/neofetch'));
  assert.ok(out.includes('which: no nonexistent_bin'));
  assert.ok(out.includes('Access: (0644/-rw-r--r--)'));
  assert.ok(out.includes('/opt/library/ecorp_relay.cred'));
  // find as library-admin must not bypass /root permissions
  assert.ok(out.includes("find: '/root': Permission denied"));
  // grep -in matched line
  assert.ok(out.includes('5:REMOTE_ALIAS=cs30.ecorp.internal'));
  // less should show /etc/hosts and (END)
  assert.ok(out.includes('less: /etc/hosts'));
  assert.ok(out.includes('(END)'));
});

test('hidden iddqd command returns stage-aware Elliot thoughts across game progression', () => {
  let state = createInitialGameState('admin');

  // Stage 1: initial LIB-WEB-01 — iddqd is case-insensitive
  for (const variant of ['iddqd', 'IDDQD', 'IdDqD', 'idDQd']) {
    const check = processTerminalInput(state, variant);
    assert.equal(check.openElliotThought?.title, "Elliot's Thoughts", variant);
  }
  const r1 = processTerminalInput(state, 'iddqd');
  assert.equal(r1.openElliotThought?.title, "Elliot's Thoughts");
  const r1Text = r1.openElliotThought?.paragraphs.join(' ') ?? '';
  assert.ok(r1Text.includes('Gideon'));
  assert.equal(r1Text.toLowerCase().includes('friend'), false);

  // Stage 2: discovered network hosts, before reading ecorp_relay.cred
  state = runCmds(r1.nextState, ['cat /etc/hosts']).state;
  const r2 = processTerminalInput(state, 'IDDQD');
  assert.ok(r2.openElliotThought?.paragraphs.join(' ').includes('/opt/library'));

  // Stage 3: unlocked & read SSH credentials, still on LIB-WEB-01
  state = runCmds(r2.nextState, [
    'chmod 600 /opt/library/ecorp_relay.cred',
    'cat /opt/library/ecorp_relay.cred',
  ]).state;
  const r3 = processTerminalInput(state, 'iddqd');
  assert.ok(r3.openElliotThought?.paragraphs.join(' ').includes('SSH'));

  // Stage 4: connected to CS30
  state = runCmds(r3.nextState, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  const r4 = processTerminalInput(state, 'iddqd');
  assert.ok(r4.openElliotThought?.paragraphs.join(' ').includes('sudo'));

  // Stage 5: inside /root/fsociety before reading readme.txt
  state = runCmds(r4.nextState, ['sudo ls /root/fsociety', 'ecorp#2015!cs30']).state;
  const r5 = processTerminalInput(state, 'iddqd');
  assert.ok(r5.openElliotThought?.paragraphs.join(' ').includes('read'));

  // Stage 6: read readme.txt and fsociety00.dat -> decision hint
  state = runCmds(r5.nextState, [
    'sudo cat /root/fsociety/readme.txt',
    'sudo cat /root/fsociety/fsociety00.dat',
  ]).state;
  const r6 = processTerminalInput(state, 'iddqd');
  assert.ok(r6.openElliotThought?.paragraphs.join(' ').includes('DORMANT_PHASE_01'));

  // Stage 7: copied backup -> ready to exit cleanly
  state = runCmds(r6.nextState, ['sudo cp -r /root/fsociety /home/e_maint/vault/']).state;
  const r7 = processTerminalInput(state, 'iddqd');
  assert.ok(r7.openElliotThought?.paragraphs.join(' ').includes('close the SSH connection'));
});

test('mrrobot / robot / elliot ASCII art: first call and elliot are deterministic, later calls can alternate', () => {
  const base = createInitialGameState('admin');
  const firstSig = '**#*****+**++*++';
  const secondSig = '+++***********';
  const originalRandom = Math.random;
  const addedText = (
    before: ReturnType<typeof createInitialGameState>,
    result: ReturnType<typeof processTerminalInput>
  ) =>
    result.nextState.terminalLines
      .slice(before.terminalLines.length)
      .map((l) => l.text)
      .join('\n');

  try {
    Math.random = () => 0.1;
    let res = processTerminalInput(base, 'MrRobot');
    let text = addedText(base, res);
    assert.ok(text.includes(firstSig));
    assert.equal(res.nextState.robotArtInvocationCount, 1);
    assert.ok(res.nextState.unlockedAchievements.includes('ach-hello-friend'));

    let state = res.nextState;
    Math.random = () => 0.9;
    res = processTerminalInput(state, 'robot');
    text = addedText(state, res);
    assert.ok(text.includes(firstSig));
    assert.ok(!text.includes(secondSig));
    assert.equal(res.nextState.robotArtInvocationCount, 2);

    state = res.nextState;
    Math.random = () => 0.1;
    res = processTerminalInput(state, 'Robot');
    text = addedText(state, res);
    assert.ok(text.includes(secondSig));
    assert.ok(!text.includes(firstSig));
    assert.equal(res.nextState.robotArtInvocationCount, 3);

    state = res.nextState;
    res = processTerminalInput(state, 'ELLIOT');
    text = addedText(state, res);
    assert.ok(text.includes(firstSig));
    assert.ok(!text.includes(secondSig));
    assert.equal(res.nextState.robotArtInvocationCount, 4);
  } finally {
    Math.random = originalRandom;
  }
});

test('iddqd updates: alt LIB log via less/more/grep, chmod wording, vault note hint, damaged originals', () => {
  // Alternative LIB route must advance the hint for less, more and grep too
  for (const cmd of [
    'less /var/log/wcpl-sync.log',
    'more /var/log/wcpl-sync.log',
    'grep password /var/log/wcpl-sync.log',
  ]) {
    const state = runCmds(createInitialGameState('admin'), [cmd]).state;
    assert.equal(state.discoveredClues.includes('lib-ssh-creds'), true, cmd);
    const thought = processTerminalInput(state, 'iddqd');
    assert.ok(
      thought.openElliotThought?.paragraphs.join(' ').includes('Got a username, a password'),
      cmd
    );
  }

  // chmod alone must not jump to the relay-trail stage; after discovering clues the wording reflects fixed permissions
  const chmodOnly = runCmds(createInitialGameState('admin'), [
    'chmod 600 /opt/library/ecorp_relay.cred',
  ]).state;
  const chmodOnlyText =
    processTerminalInput(chmodOnly, 'iddqd').openElliotThought?.paragraphs.join(' ') ?? '';
  assert.ok(chmodOnlyText.includes('Gideon Moss rushing a cutover'));
  assert.ok(!chmodOnlyText.includes('permissions stripped to zero'));

  const fixedRes = runCmds(chmodOnly, ['cat /etc/hosts']);
  const fixedJoined =
    processTerminalInput(fixedRes.state, 'iddqd').openElliotThought?.paragraphs.join(' ') ?? '';
  assert.ok(fixedJoined.includes("whose lock I've already fixed"));
  assert.ok(fixedJoined.includes('Reading it should be the easy part now'));
  assert.ok(!fixedJoined.includes('permissions stripped to zero'));

  const zeroRes = runCmds(createInitialGameState('admin'), ['cat /etc/hosts']);
  const zeroJoined =
    processTerminalInput(zeroRes.state, 'iddqd').openElliotThought?.paragraphs.join(' ') ?? '';
  assert.ok(zeroJoined.includes('permissions stripped to zero'));
  assert.ok(zeroJoined.includes('make it readable again'));

  // Vault note hint no longer claims the copy itself lives in vault
  const copied = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo cp /root/fsociety/fsociety00.dat /home/e_maint/fsociety00.dat',
    'sudo cp /root/fsociety/readme.txt /home/e_maint/readme.txt',
  ]).state;
  const copiedText =
    processTerminalInput(copied, 'iddqd').openElliotThought?.paragraphs.join(' ') ?? '';
  assert.ok(copiedText.includes('another corner of the disk'));
  assert.ok(copiedText.includes('~/vault/note.txt'));
  assert.ok(!copiedText.includes('vault copy'));

  // Partially damaged originals get their own hint instead of the three-choices text
  const damaged = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/fsociety00.dat',
    'sudo rm /root/fsociety/readme.txt',
  ]).state;
  assert.equal(damaged.ending, null);
  const damagedText =
    processTerminalInput(damaged, 'iddqd').openElliotThought?.paragraphs.join(' ') ?? '';
  assert.ok(damagedText.includes('One of the originals is gone or damaged'));
  assert.ok(!damagedText.includes('I see three choices'));
});

test('library catalog Easter egg search normalizes queries cleanly without false positives', () => {
  const initialState = createInitialGameState('library');

  // Exact canonical variants (case + spacing + dots/hyphens)
  assert.equal(matchEasterEggSearchKey('mr.robot'), 'mr-robot');
  assert.equal(matchEasterEggSearchKey('  MR   RoBoT  '), 'mr-robot');
  assert.equal(matchEasterEggSearchKey('Mr-Robot'), 'mr-robot');
  assert.equal(matchEasterEggSearchKey('  FSOCIETY '), 'fsociety');
  assert.equal(matchEasterEggSearchKey('Hello   Friend'), 'hello-friend');
  assert.equal(matchEasterEggSearchKey('e corp'), 'e-corp');
  assert.equal(matchEasterEggSearchKey('ECORP'), 'e-corp');
  assert.equal(matchEasterEggSearchKey('e-corp'), 'e-corp');
  assert.equal(matchEasterEggSearchKey('Leave Me Here'), 'leave-me-here');
  assert.equal(matchEasterEggSearchKey('  RED  WHEELBARROW '), 'red-wheelbarrow');

  for (const extra of ['root', 'linux', 'control', 'mask', '404', 'elliot', 'daemons', 'privacy']) {
    assert.ok(matchEasterEggSearchKey(extra), `Expected query "${extra}" to resolve`);
  }

  // Similar but non-matching strings must stay normal searches
  for (const nonMatch of ['mr', 'robo', 'fsoc', 'hello', 'friend', 'ecorp corp', 'wheel', 'simulacra']) {
    assert.equal(matchEasterEggSearchKey(nonMatch), null, `Unexpected match for "${nonMatch}"`);
  }

  const mrRobot = resolveCatalogSearch('  mr.robot ', initialState);
  assert.equal(mrRobot.mode, 'records');
  assert.equal(mrRobot.records[0]?.title, 'The Robot in the Attic');
  assert.equal(mrRobot.records[0]?.author, 'R. Alderson');
  assert.equal(mrRobot.records[0]?.readerNote, 'You were expected.');

  const leaveRes = resolveCatalogSearch('leave me here', initialState);
  assert.equal(leaveRes.records[0]?.title, 'Unknown Record');
  assert.equal(leaveRes.records[0]?.status, 'Record unavailable');
  assert.equal(leaveRes.records[0]?.description, 'This item may still be in circulation.');
  assert.equal(JSON.stringify(leaveRes).includes('10.30.14.30'), false);

  const ecorpRes = resolveCatalogSearch('e-corp', initialState);
  assert.equal(ecorpRes.records.length, 3);
  assert.ok(ecorpRes.records.some((r) => r.status === 'Restricted access'));

  const linuxRes = resolveCatalogSearch('linux', initialState);
  assert.ok(linuxRes.records.some((r) => r.status === 'Missing'));
});

test('site Easter eggs react dynamically to CS30 connection, revisits, and 404 routes safely', () => {
  let state = createInitialGameState('library');

  // Before CS30: baseline counter, weather, and initial fsociety ASCII payload
  const preFsoc = resolveCatalogSearch('fsociety', state);
  assert.equal(preFsoc.mode, 'fsociety');
  assert.equal(preFsoc.fsocietyPayload?.headline, 'ARE YOU SEEING THIS?');
  assert.equal(preFsoc.fsocietyPayload?.subtitle, 'The system is not what it seems.');
  assert.equal(preFsoc.fsocietyPayload?.progressionLine, null);
  assert.ok((preFsoc.fsocietyPayload?.asciiArt.length ?? 0) >= 10);
  assert.equal(getDeterministicVisitorCounter(48220, state).display, '048220');
  assert.equal(getWeatherWidgetData(state).isStrange, false);

  // Connect to CS30
  state = runCmds(state, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  const postFsoc = resolveCatalogSearch('fsociety', state);
  assert.equal(postFsoc.fsocietyPayload?.progressionLine, 'You made it further than expected.');
  assert.equal(getDeterministicVisitorCounter(48220, state).display, '000001');
  assert.equal(getWeatherWidgetData(state).detail, 'There is something in the air tonight.');

  // Repeated revisit memory
  state = {
    ...state,
    easterEggs: {
      ...state.easterEggs,
      searchedKeys: ['fsociety'],
      siteVisitsAfterCs30: 2,
    },
  };
  const revisitFsoc = resolveCatalogSearch('fsociety', state);
  assert.ok(revisitFsoc.fsocietyPayload?.revisitNote);
  assert.equal(getDeterministicVisitorCounter(48220, state).display, '000216');

  // GitHub Pages safe 404 detection (subpath repos like /fsociety/ must NOT false-trigger 404)
  assert.equal(detectNotFoundPath('/fsociety/', ''), null);
  assert.equal(detectNotFoundPath('/leave-me-here/', ''), null);
  assert.equal(detectNotFoundPath('/leave-me-here/', '', 'user.github.io'), null);
  assert.equal(detectNotFoundPath('/leave-me-here/admin/', '', 'user.github.io'), null);
  assert.equal(detectNotFoundPath('/leave-me-here/asdfgh', '', 'user.github.io'), '/asdfgh');
  assert.equal(detectNotFoundPath('/leave-me-here/a/b', '', 'user.github.io'), '/a/b');
  assert.equal(detectNotFoundPath('/leave-me-here/', '#/cs30'), '/cs30');
  assert.equal(detectNotFoundPath('/leave-me-here/', '#/sys-lost'), '/sys-lost');

  // Local / custom domain: arbitrary unknown paths show 404
  assert.equal(detectNotFoundPath('/asdfgh', '', 'localhost'), '/asdfgh');
  assert.equal(detectNotFoundPath('/asdfgh/', '', 'localhost'), '/asdfgh');
  assert.equal(detectNotFoundPath('/foo/bar', '', 'localhost'), '/foo/bar');
  assert.equal(detectNotFoundPath('/admin/xyz', '', 'localhost'), '/admin/xyz');
  assert.equal(detectNotFoundPath('/', '', 'localhost'), null);
  assert.equal(detectNotFoundPath('/admin/', '', 'localhost'), null);
  assert.equal(getAppRootPath('/asdfgh', 'localhost'), '/');
  assert.equal(getAppRootPath('/leave-me-here/asdfgh', 'user.github.io'), '/leave-me-here/');

  const cs30NotFound = evaluateNotFoundAnomaly('/cs30', state);
  assert.equal(cs30NotFound.isSpecialGameUrl, true);
  assert.ok(cs30NotFound.anomalyLines.length >= 2);
});

test('hidden /fsociety route, stealth fsociety-monitor bonus, postgres log, and terminal lore commands', () => {
  // Hidden /fsociety route matching
  assert.equal(isFsocietyHiddenRoute('/fsociety', '', 'localhost'), true);
  assert.equal(isFsocietyHiddenRoute('/fsociety/', '', 'localhost'), true);
  assert.equal(isFsocietyHiddenRoute('/leave-me-here/', '#/fsociety', 'user.github.io'), true);
  assert.equal(isFsocietyHiddenRoute('/leave-me-here/fsociety', '', 'user.github.io'), true);
  assert.equal(isFsocietyHiddenRoute('/leave-me-here/', '', 'user.github.io'), false);
  assert.equal(isFsocietyHiddenRoute('/', '', 'localhost'), false);

  // PostgreSQL lore log readable on LIB-WEB-01 + crontab/whois + streaming ping launch
  let lib = createInitialGameState('admin');
  const pingLaunchRes = processTerminalInput(lib, 'ping steelmountain.com');
  assert.ok(pingLaunchRes.startPing);
  assert.equal(pingLaunchRes.startPing?.target.loss, true);
  assert.equal(pingLaunchRes.startPing?.count, null);
  const smStats = buildPingSummaryLines(pingLaunchRes.startPing!.target, 2, [], 1120).join('\n');
  assert.ok(smStats.includes('100% packet loss'));

  lib = runCmds(lib, [
    'cat /var/log/postgresql/postgresql-8.3-main.log',
    'crontab -l',
    'whois allsafe.com',
  ]).state;
  const libText = lib.terminalLines.map((l) => l.text).join('\n');
  assert.ok(libText.includes('S. Sepiol'));
  assert.ok(libText.includes('E. Alderson'));
  assert.ok(libText.includes('16 2 * * *'));
  assert.ok(libText.includes('Gideon Goddard'));

  // Popular ping targets & -c parsing & RTT stats
  for (const host of ['1.1.1.1', '8.8.8.8', 'google.com', 'yandex.ru', 'github.com', 'cloudflare.com', 'evilcorp.com']) {
    const resolved = resolvePingTarget(host);
    assert.equal(resolved.ok, true, `Expected ${host} to resolve`);
  }
  assert.equal(resolvePingTarget('fsociety').ok, false);
  const parsedC = parsePingArgs(['-c', '4', '1.1.1.1']);
  assert.equal(parsedC.ok, true);
  if (parsedC.ok) {
    assert.equal(parsedC.count, 4);
    assert.equal(parsedC.host, '1.1.1.1');
  }
  const cf = resolvePingTarget('1.1.1.1');
  assert.equal(cf.ok, true);
  if (cf.ok) {
    assert.equal(formatPingReply(cf.spec, 1, 11.4), '64 bytes from 1.1.1.1: icmp_seq=1 ttl=57 time=11.4 ms');
    const summary = buildPingSummaryLines(cf.spec, 3, [10.0, 12.0, 14.0], 2010);
    assert.ok(summary.some((l) => l.includes('3 packets transmitted, 3 received, 0% packet loss')));
    assert.ok(summary.some((l) => l.includes('rtt min/avg/max/mdev =')));
  }
  const stats = computeRttStats([10, 12, 14]);
  assert.equal(stats.min, 10);
  assert.equal(stats.avg, 12);
  assert.equal(stats.max, 14);

  // Stealth bonus triggers only when fsociety-monitor.service is stopped before ending
  let cs30Loud = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'exit',
  ]).state;
  assert.equal(cs30Loud.ending, 'B');
  assert.equal(Boolean(cs30Loud.canonical.stealthMonitorSilenced), false);

  let cs30Stealth = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo systemctl stop fsociety-monitor.service',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'exit',
  ]).state;
  assert.equal(cs30Stealth.ending, 'B');
  assert.equal(cs30Stealth.canonical.stealthMonitorSilenced, true);
  assert.ok(
    cs30Stealth.terminalLines.some((l) => l.text.includes('[STEALTH]'))
  );

  // htop opens interactive live monitor
  const htopRes = processTerminalInput(createInitialGameState('admin'), 'htop');
  assert.equal(htopRes.openHtop, true);
});

test('Debian diagnostic and live monitor commands reflect server state and systemd services', () => {
  // LIB-WEB-01 checks
  let lib = createInitialGameState('admin');
  lib = runCmds(lib, ['dmesg', 'netstat -tulnp', 'lsof', 'pstree -p', 'top -b -n 1']).state;
  const libText = lib.terminalLines.map((l) => l.text).join('\n');
  assert.ok(libText.includes('2.6.26-2-686'));
  assert.ok(libText.includes('PowerEdge 1950'));
  assert.ok(libText.includes('127.0.0.1:5432'));
  assert.ok(libText.includes('postgres'));
  assert.ok(libText.includes('/var/log/nginx/access.log'));
  assert.ok(libText.includes('init(1)'));
  assert.ok(libText.includes('pstree(4951)'));
  assert.ok(libText.includes('MiB Mem'));

  // Interactive monitors
  assert.deepEqual(processTerminalInput(lib, 'top').openMonitor, { mode: 'top' });
  assert.deepEqual(processTerminalInput(lib, 'iftop').openMonitor, { mode: 'iftop' });
  assert.deepEqual(processTerminalInput(lib, 'nload').openMonitor, { mode: 'nload' });
  assert.deepEqual(processTerminalInput(lib, 'watch -n 1 date').openMonitor, {
    mode: 'watch',
    command: 'date',
    intervalSec: 1,
  });
  const badWatch = processTerminalInput(lib, 'watch htop');
  assert.equal(badWatch.openMonitor, undefined);
  assert.ok(badWatch.nextState.terminalLines.some((l) => l.text.includes('not supported inside watch')));

  // Live streaming specs (vmstat, iostat, tail -f)
  const vmRes = processTerminalInput(lib, 'vmstat 1 3');
  assert.deepEqual(vmRes.startStream, { kind: 'vmstat', intervalMs: 1000, count: 3 });
  assert.ok(vmRes.nextState.terminalLines.some((l) => l.text.includes('swpd')));

  const vmOnce = processTerminalInput(lib, 'vmstat 1 1');
  assert.equal(vmOnce.startStream, undefined);

  const ioRes = processTerminalInput(lib, 'iostat 2');
  assert.deepEqual(ioRes.startStream, { kind: 'iostat', intervalMs: 2000, count: null });
  assert.ok(ioRes.nextState.terminalLines.some((l) => l.text.includes('sda1')));

  const tailRes = processTerminalInput(lib, 'tail -f /var/log/syslog');
  assert.deepEqual(tailRes.startStream, { kind: 'tail-f', absPath: '/var/log/syslog' });

  // CS30: dmesg/netstat/lsof show watchdog-helper holding fsociety files until service stops
  let cs30 = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
  ]).state;
  const cs30Before = runCmds(cs30, ['dmesg', 'netstat -tulnp', 'lsof']).state;
  const beforeOut = cs30Before.terminalLines.slice(cs30.terminalLines.length).map((l) => l.text).join('\n');
  assert.ok(beforeOut.includes('4.1.0-2-amd64'));
  assert.ok(beforeOut.includes('E5-2699 v3'));
  assert.ok(beforeOut.includes('127.0.0.1:31337'));
  assert.ok(beforeOut.includes('/root/fsociety/fsociety00.dat'));

  const cs30Stopped = runCmds(cs30, [
    'sudo systemctl stop fsociety-monitor.service',
    'ecorp#2015!cs30',
  ]).state;
  const afterLen = cs30Stopped.terminalLines.length;
  const cs30After = runCmds(cs30Stopped, ['netstat -tulnp', 'lsof']).state;
  const afterOut = cs30After.terminalLines.slice(afterLen).map((l) => l.text).join('\n');
  assert.equal(afterOut.includes('127.0.0.1:31337'), false);
  assert.equal(afterOut.includes('/root/fsociety/fsociety00.dat'), false);
});

test('alternative investigation trail: history and wcpl-sync debug log lead to CS30 without touching relay creds', () => {
  const initial = createInitialGameState('admin');
  const res = runCmds(initial, [
    'cat /home/library-admin/.bash_history',
    'cat /var/log/syslog',
    'cat /var/log/wcpl-sync.log',
  ]);
  const startLen = initial.terminalLines.length;
  const out = res.state.terminalLines
    .slice(startLen)
    .map((l) => l.text)
    .join('\n');
  assert.ok(out.includes('wcpl-sync.log'));
  assert.ok(out.includes('user=e_maint'));
  assert.ok(out.includes('password=ecorp#2015!cs30'));
  assert.equal(res.state.discoveredClues.includes('lib-ssh-creds'), true);

  // The original relay credential file remains untouched and still locked
  const locked = processTerminalInput(res.state, 'cat /opt/library/ecorp_relay.cred').nextState;
  assert.ok(locked.terminalLines.some((l) => l.text.includes('Permission denied')));

  const ssh = runCmds(locked, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']);
  assert.equal(ssh.state.activeServer, 'BKUW300PS345672');
  assert.equal(ssh.lastResult.startEcorpTransition, true);
});

test('iddqd decision thoughts mention the watchdog hint and quiet wipe; nano wipe triggers Ending A; vault note is captured', () => {
  let state = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/fsociety00.dat',
  ]).state;
  const thought = processTerminalInput(state, 'iddqd');
  const text = thought.openElliotThought?.paragraphs.join(' ') ?? '';
  assert.ok(
    text.includes(
      'Whatever I choose, that watchdog is still logging every touch in /root/fsociety. If the watcher goes quiet first, nobody forwards the alert.'
    )
  );
  assert.ok(text.includes('wiped file leaves a cleaner audit'));

  // Quiet purge via nano: wiping both original files by saving empty content -> Ending A
  const firstSave = saveNanoFile(state, '/root/fsociety/readme.txt', '', 'root');
  assert.equal(firstSave.ok, true);
  if (firstSave.ok) state = firstSave.nextState;
  assert.equal(state.ending, null);
  const secondSave = saveNanoFile(state, '/root/fsociety/fsociety00.dat', '', 'root');
  assert.equal(secondSave.ok, true);
  if (secondSave.ok) state = secondSave.nextState;
  assert.equal(state.ending, 'A');

  // Vault keepsake note for Ending C
  let copied = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo cp /root/fsociety/* /home/e_maint/vault/',
  ]).state;
  assert.equal(getVaultKeepsakeNote(copied.filesystems.BKUW300PS345672), null);
  const noteSave = saveNanoFile(
    copied,
    '/home/e_maint/vault/note.txt',
    'We are finally awake.',
    'e_maint'
  );
  assert.equal(noteSave.ok, true);
  if (noteSave.ok) copied = noteSave.nextState;
  assert.equal(
    getVaultKeepsakeNote(copied.filesystems.BKUW300PS345672),
    'We are finally awake.'
  );
  const exited = runCmds(copied, ['exit']).state;
  assert.equal(exited.ending, 'C');
});

test('terminal easter eggs: whiterose, redwheelbarrow, safe rm -rf / and reboot refusal', () => {
  // LIB-WEB-01: redwheelbarrow works, whiterose does not exist
  let lib = createInitialGameState('admin');
  const libRes = runCmds(lib, ['redwheelbarrow', 'whiterose']);
  const libOut = libRes.state.terminalLines.slice(lib.terminalLines.length).map((l) => l.text).join('\n');
  assert.ok(libOut.includes('so much depends'));
  assert.ok(libOut.includes('whiterose: command not found'));
  lib = libRes.state;

  // rm -rf / is intercepted safely on both servers
  const rootsBefore = Object.keys(lib.filesystems['LIB-WEB-01'].children ?? {}).sort().join(',');
  const rmLib = runCmds(lib, ['rm -rf /']).state;
  assert.ok(rmLib.terminalLines.some((l) => l.text.includes('Nice try.')));
  assert.equal(
    Object.keys(rmLib.filesystems['LIB-WEB-01'].children ?? {}).sort().join(','),
    rootsBefore
  );
  assert.equal(rmLib.ending, null);

  let cs = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
  ]).state;
  const csStart = cs.terminalLines.length;
  const csRes = runCmds(cs, [
    'rm -rf /',
    'whiterose',
    'sudo reboot',
    'ecorp#2015!cs30',
    'cat .bash_history',
    'redwheelbarrow',
  ]);
  const csOut = csRes.state.terminalLines.slice(csStart).map((l) => l.text).join('\n');
  assert.ok(csOut.includes('Nice try.'));
  assert.ok(csOut.includes('Time is a construct'));
  assert.ok(csOut.includes('requires an E-CORP change ticket'));
  assert.ok(csOut.includes('fsociety-monitor.service'));
  assert.ok(csOut.includes('redwheelbarrow: command not found'));
  assert.ok(csRes.state.filesystems.BKUW300PS345672.children?.root);
});

test('achievement archive merges ids idempotently across resets', () => {
  const first = mergeAchievementsIntoArchive(
    {},
    ['ach-corporate-peace'],
    '2026-12-26T10:00:00.000Z'
  );
  assert.equal(first.changed, true);
  assert.equal(first.archive['ach-corporate-peace'], '2026-12-26T10:00:00.000Z');

  const second = mergeAchievementsIntoArchive(
    first.archive,
    ['ach-corporate-peace', 'ach-third-option'],
    '2026-12-26T11:00:00.000Z'
  );
  assert.equal(second.changed, true);
  assert.equal(second.archive['ach-corporate-peace'], '2026-12-26T10:00:00.000Z');
  assert.equal(second.archive['ach-third-option'], '2026-12-26T11:00:00.000Z');

  const third = mergeAchievementsIntoArchive(second.archive, ['ach-corporate-peace']);
  assert.equal(third.changed, false);
  assert.deepEqual(third.archive, second.archive);
});

test('cheat preview commands are case-sensitive and never alter progress or archive data', () => {
  const state = createInitialGameState('admin');

  // Lowercase / mixed case must stay unknown commands
  const wrong = runCmds(state, ['iwantachievement', 'iwantending']).state;
  assert.equal(wrong.unlockedAchievements.length, 0);
  assert.equal(wrong.ending, null);
  assert.ok(
    wrong.terminalLines.some((l) => l.text.includes('iwantachievement: command not found'))
  );

  const mixed = processTerminalInput(state, 'IWantAchievement');
  assert.equal(mixed.cheatPreviewAchievement, undefined);

  // Exact uppercase commands return preview flags only
  const ach = processTerminalInput(state, 'IWANTACHIEVEMENT');
  assert.equal(ach.cheatPreviewAchievement, true);
  assert.equal(ach.cheatPreviewEnding, undefined);
  assert.equal(ach.nextState.unlockedAchievements.length, 0);
  assert.equal(ach.nextState.activeToastId, null);
  assert.equal(ach.nextState.ending, null);
  assert.ok(ach.nextState.terminalLines.some((l) => l.text.includes('[CHEAT]')));

  const ending = processTerminalInput(state, 'IWANTENDING');
  assert.equal(ending.cheatPreviewEnding, true);
  assert.equal(ending.cheatPreviewAchievement, undefined);
  assert.equal(ending.nextState.ending, null);
  assert.equal(ending.nextState.unlockedAchievements.length, 0);

  // Available on CS30 as well
  const cs = runCmds(state, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  const csAch = processTerminalInput(cs, 'IWANTACHIEVEMENT');
  assert.equal(csAch.cheatPreviewAchievement, true);
  assert.equal(csAch.nextState.ending, null);
  assert.equal(csAch.nextState.unlockedAchievements.length, 0);
});

test('SSHTOCS30 cheat connects directly to CS30 only in strict uppercase', () => {
  const base = createInitialGameState('admin');

  for (const wrong of ['sshtocs30', 'SshtoCs30', 'SSHTOcs30']) {
    const res = processTerminalInput(base, wrong);
    assert.equal(res.nextState.activeServer, 'LIB-WEB-01', wrong);
    assert.equal(res.startEcorpTransition, undefined, wrong);
    assert.ok(
      res.nextState.terminalLines.some((l) => l.text.includes(`${wrong}: command not found`)),
      wrong
    );
  }

  const res = processTerminalInput(base, 'SSHTOCS30');
  assert.equal(res.startEcorpTransition, true);
  assert.equal(res.nextState.activeServer, 'BKUW300PS345672');
  assert.equal(res.nextState.activeUser, 'e_maint');
  assert.equal(res.nextState.transitionPhase, 'dimming');
  assert.equal(res.nextState.cwdByServer.BKUW300PS345672, '/home/e_maint');
  assert.equal(res.nextState.discoveredClues.includes('ecorp-ssh-connected'), true);
  assert.ok(
    res.nextState.terminalLines.some((l) =>
      l.text.includes('E-CORP INTERNAL INFRASTRUCTURE // NODE: BKUW300PS345672 (CS30)')
    )
  );
});

test('gspvk on LIB-WEB-01 requires password 8008513377, lands in home and returns to library-admin on exit', () => {
  const base = { ...createInitialGameState('admin'), consoleOpen: true };
  let state = runCmds(base, ['cd /opt/library', 'su gspvk']).state;
  assert.equal(state.activeUser, 'library-admin');
  assert.equal(state.pendingPrompt?.type, 'su-password');
  state = runCmds(state, ['8008513377']).state;
  assert.equal(state.activeUser, 'gspvk');
  assert.equal(state.cwdByServer['LIB-WEB-01'], '/home/gspvk');
  assert.equal(state.pendingPrompt, null);
  assert.ok(state.unlockedAchievements.includes('ach-root-gspvk'));
  assert.equal(getPromptParts(state).label, 'gspvk@LIB-WEB-01:~$');

  const wrongPassword = runCmds(base, ['su gspvk', '00000000']).state;
  assert.equal(wrongPassword.activeUser, 'library-admin');
  assert.ok(wrongPassword.terminalLines.some((l) => l.text.includes('su: Authentication failure')));

  // Opening whatisit.txt requires explicit [y/n] confirmation
  const askWhatisit = processTerminalInput(state, 'cat whatisit.txt');
  assert.equal(askWhatisit.nextState.pendingPrompt?.type, 'whatisit-confirm');
  assert.ok(
    askWhatisit.nextState.terminalLines.some((l) =>
      l.text.includes('whatisit.txt contains secret terminal commands')
    )
  );
  const declined = processTerminalInput(askWhatisit.nextState, 'n');
  assert.equal(declined.nextState.pendingPrompt, null);
  assert.ok(declined.nextState.terminalLines.some((l) => l.text === 'Cancelled.'));
  assert.ok(!declined.nextState.terminalLines.some((l) => l.text.includes('matrix\nfsociety')));
  const invalidAnswer = processTerminalInput(askWhatisit.nextState, 'maybe');
  assert.equal(invalidAnswer.nextState.pendingPrompt?.type, 'whatisit-confirm');
  assert.ok(invalidAnswer.nextState.terminalLines.some((l) => l.text === 'Please answer y or n.'));
  const confirmedWhatisit = processTerminalInput(
    processTerminalInput(state, 'cat whatisit.txt').nextState,
    'y'
  );
  assert.equal(confirmedWhatisit.nextState.pendingPrompt, null);
  state = confirmedWhatisit.nextState;

  const asGspvk = runCmds(state, [
    'pwd',
    'ls',
    'cat wtf.txt',
    'cat music.txt',
    'cat videos.txt',
    'sudo ls /root',
    'nano private-note.txt',
  ]);
  const out = asGspvk.state.terminalLines
    .slice(state.terminalLines.length)
    .map((l) => l.text)
    .join('\n');
  const confirmedOut = confirmedWhatisit.nextState.terminalLines
    .slice(askWhatisit.nextState.terminalLines.length)
    .map((l) => l.text)
    .join('\n');
  assert.ok(
    confirmedOut.includes(
      [
        'matrix',
        'fsociety (also works in the search bar)',
        'hello',
        'iddqd',
        'redwheelbarrow',
        'whiterose',
        'love',
        'autism',
        'snow',
        'lights',
        'tinsel [main|current|other|red|green|blue|cyan|purple|silver|gold|#hex|off]',
        'christmas',
        '67',
        'sus',
        'walter',
        'hastalavistababy',
        'princest',
        '2027',
        'bakamitai',
        'zelda',
        'mrrobot',
        'ну что, спать?',
        'записки нет',
      ].join('\n')
    )
  );
  assert.ok(out.includes('/home/gspvk'));
  assert.ok(out.includes('whatisit.txt'));
  assert.ok(out.includes('wtf.txt'));
  assert.ok(out.includes('Wait... did you really hack me? Well... good job! And Happy New Year! :3'));
  assert.ok(out.includes('music.txt'));
  assert.ok(out.includes('HAPPY NEW YEAR!!!'));
  assert.ok(out.includes('==================================='));
  assert.ok(out.includes('[1] https://youtu.be/OFIbd-Cwiao?si=6xGyGoT7aqFh8YEq'));
  assert.ok(out.includes('[4] https://www.youtube.com/watch?v=eQtk1dbnZHo'));
  assert.ok(out.includes('videos.txt'));
  assert.ok(out.includes('[1] https://youtu.be/1IlHE4XCdOA?si=VtLbHC0pvfvf1x1A'));
  assert.ok(out.includes('[6] https://youtu.be/VlTIbCgpIKE?si=3E537vRA-spSal9F&t=129'));
  assert.ok(out.includes('[7] https://www.youtube.com/watch?v=Jo6fKboqfMs'));
  assert.ok(out.includes('gspvk is not in the sudoers file'));
  assert.ok(asGspvk.lastResult.openNano);

  // Easter egg exception: gspvk may still run `sudo apt-get install feelings` without a password
  const feelingsAsGspvk = runCmds(createInitialGameState('admin'), [
    'su gspvk',
    '8008513377',
    'sudo apt-get install feelings',
  ]);
  assert.equal(feelingsAsGspvk.lastResult.startFeelingsInstall, true);
  assert.equal(feelingsAsGspvk.state.pendingPrompt, null);
  assert.equal(feelingsAsGspvk.state.activeUser, 'gspvk');
  const otherSudo = runCmds(createInitialGameState('admin'), [
    'su gspvk',
    '8008513377',
    'sudo apt-get install somethingelse',
  ]);
  assert.equal(otherSudo.lastResult.startFeelingsInstall, undefined);
  assert.ok(
    otherSudo.state.terminalLines.some((l) => l.text.includes('gspvk is not in the sudoers file'))
  );

  // Other LIB-WEB-01 users cannot enter the 0700 home directory
  const lib = runCmds(createInitialGameState('admin'), ['ls /home/gspvk']).state;
  assert.ok(lib.terminalLines.some((l) => l.text.includes('Permission denied')));

  // exit returns to library-admin in home without closing the console
  const exited = runCmds(state, ['exit']);
  assert.equal(exited.state.activeUser, 'library-admin');
  assert.equal(exited.state.cwdByServer['LIB-WEB-01'], '/home/library-admin');
  assert.equal(exited.state.consoleOpen, true);
  assert.equal(exited.lastResult.closeConsole, undefined);

  // su - gspvk also works with the same password
  const dash = runCmds(createInitialGameState('admin'), ['su - gspvk', '8008513377']).state;
  assert.equal(dash.activeUser, 'gspvk');
  assert.equal(dash.pendingPrompt, null);
});

test('love command and apt-get install feelings start the timed joke installation', () => {
  const state = createInitialGameState('admin');
  const loveState = runCmds(state, ['love']).state;
  const loveLines = loveState.terminalLines.slice(state.terminalLines.length).map((l) => l.text);
  assert.ok(loveLines.includes('bash: love: command not found'));
  assert.ok(loveLines.includes("Try 'sudo apt-get install feelings'"));

  const direct = processTerminalInput(state, 'apt-get install feelings');
  assert.equal(direct.startFeelingsInstall, true);
  assert.equal(direct.nextState.ending, null);
  // Dependency Missing is awarded by the UI only after the timed output finishes
  assert.equal(direct.nextState.unlockedAchievements.includes('ach-dependency-missing'), false);

  // Via sudo on LIB-WEB-01: password prompt first, then the install starts
  const sudoPrompt = processTerminalInput(state, 'sudo apt-get install feelings');
  assert.equal(sudoPrompt.nextState.pendingPrompt?.type, 'sudo-password');
  const sudoDone = processTerminalInput(sudoPrompt.nextState, 'wcpl-legacy');
  assert.equal(sudoDone.startFeelingsInstall, true);

  const otherPkg = processTerminalInput(state, 'apt-get install somethingelse');
  assert.equal(otherPkg.startFeelingsInstall, undefined);
  assert.ok(otherPkg.nextState.terminalLines.some((l) => l.text.includes('Unable to locate package somethingelse')));

  // Pacing mimics a real package install: varied pauses, longest one right after Unpacking
  const unpackIdx = FEELINGS_INSTALL_OUTPUT.findIndex((l) =>
    l.text.startsWith('Unpacking feelings')
  );
  assert.ok(unpackIdx >= 0);
  assert.ok((FEELINGS_INSTALL_OUTPUT[unpackIdx + 1]?.delayMs ?? 0) >= 3000);
  assert.ok(new Set(FEELINGS_INSTALL_OUTPUT.map((l) => l.delayMs)).size >= 8);
  const totalInstallMs = FEELINGS_INSTALL_OUTPUT.reduce((sum, l) => sum + l.delayMs, 0);
  assert.ok(totalInstallMs >= 9000 && totalInstallMs <= 15000);

  assert.equal(
    FEELINGS_INSTALL_OUTPUT.map((l) => l.text).join('\n'),
    [
      'Reading package lists... Done',
      'Building dependency tree... Done',
      'The following NEW packages will be installed:',
      '  feelings (v1.04) empathy vulnerability',
      '0 upgraded, 3 newly installed, 0 to remove.',
      'Need to get 404 kB of archives.',
      'Unpacking feelings (1.04) ...',
      'dpkg: error processing archive feelings_1.04.deb (--unpack):',
      " Dependency conflict: 'feelings' breaks 'robot-kernel-shield' (version 5.09).",
      " Removing 'feelings' to prevent fatal system panic...",
      'Errors were encountered while processing:',
      ' feelings_1.04.deb',
      'E: Sub-process /usr/bin/dpkg returned an error code (1)',
    ].join('\n')
  );
});

test('old saves get additive VFS nodes without losing progress; ending dismissal survives reload', () => {
  const fresh = createInitialGameState('admin');
  const libRoot = fresh.filesystems['LIB-WEB-01'];
  const csRoot = fresh.filesystems.BKUW300PS345672;
  delete libRoot.children!.home.children!.gspvk;
  delete libRoot.children!.var.children!.log.children!['wcpl-sync.log'];
  delete csRoot.children!.home.children!.e_maint.children!['.bash_history'];
  // Ending A already deleted /root/fsociety: migration must NOT resurrect it
  delete csRoot.children!.root.children!.fsociety;
  const legacySave = JSON.stringify({
    ...fresh,
    endingModalDismissed: undefined,
    ending: 'A',
    activeServer: 'BKUW300PS345672',
    transitionPhase: 'ecorp_active',
    consoleOpen: true,
  });

  const previousWindow = (globalThis as { window?: unknown }).window;
  const mockWindow = (raw: string) => ({
    localStorage: {
      getItem: (key: string) => (key === STORAGE_KEY ? raw : null),
      setItem: () => undefined,
      removeItem: () => undefined,
    },
  });
  (globalThis as { window?: unknown }).window = mockWindow(legacySave);
  try {
    const loaded = loadGameState('admin');
    assert.ok(loaded.filesystems['LIB-WEB-01'].children!.home.children!.gspvk);
    assert.ok(
      loaded.filesystems['LIB-WEB-01'].children!.var.children!.log.children!['wcpl-sync.log']
    );
    assert.ok(
      loaded.filesystems.BKUW300PS345672.children!.home.children!.e_maint.children![
        '.bash_history'
      ]
    );
    assert.equal(
      loaded.filesystems.BKUW300PS345672.children!.root.children!.fsociety,
      undefined
    );
    assert.ok(loaded.filesystems['LIB-WEB-01'].children!.home.children!.gspvk.children!['wtf.txt']);
    assert.equal(loaded.ending, 'A');
    assert.equal(loaded.endingModalDismissed, false);

    // Legacy save that already had gspvk/welcome.txt placeholder gets it migrated to wtf.txt
    const legacyWithWelcome = JSON.parse(legacySave) as ReturnType<typeof createInitialGameState>;
    legacyWithWelcome.filesystems['LIB-WEB-01'].children!.home.children!.gspvk = {
      name: 'gspvk',
      type: 'dir',
      owner: 'gspvk',
      group: 'gspvk',
      mode: 448,
      modifiedAt: '2009-11-17 02:24',
      children: {
        'welcome.txt': {
          name: 'welcome.txt',
          type: 'file',
          owner: 'gspvk',
          group: 'gspvk',
          mode: 384,
          modifiedAt: '2009-11-17 02:24',
          content:
            "gspvk's quiet corner of LIB-WEB-01.\nNo tickets. No audits. Just a place for things that never made it into the public catalog.\n",
        },
      },
    };
    legacyWithWelcome.filesystems['LIB-WEB-01'].children!.home.children!.gspvk.children![
      'music.txt'
    ] = {
      name: 'music.txt',
      type: 'file',
      owner: 'gspvk',
      group: 'gspvk',
      mode: 384,
      modifiedAt: '2009-11-17 02:25',
      content:
        'https://youtu.be/OFIbd-Cwiao?si=6xGyGoT7aqFh8YEq\n\nhttps://youtu.be/0MKomCQ_KSA?si=qAEDU4hke1MAe-wz\n\nhttps://youtu.be/xhYMA9ebUzs?si=yUx0cOra4MlskCU5\n\nhttps://www.youtube.com/watch?v=eQtk1dbnZHo\n',
    };
    (globalThis as { window?: unknown }).window = mockWindow(JSON.stringify(legacyWithWelcome));
    const migrated = loadGameState('admin');
    const migratedGspvk = migrated.filesystems['LIB-WEB-01'].children!.home.children!.gspvk;
    assert.ok(migratedGspvk.children!['wtf.txt']);
    assert.ok(migratedGspvk.children!['whatisit.txt']);
    assert.ok(migratedGspvk.children!['music.txt']);
    assert.ok(migratedGspvk.children!['videos.txt']);
    assert.ok((migratedGspvk.children!['music.txt'].content ?? '').includes('HAPPY NEW YEAR!!!'));
    assert.ok((migratedGspvk.children!['music.txt'].content ?? '').includes('[1] https://'));
    assert.ok((migratedGspvk.children!['videos.txt'].content ?? '').includes('HAPPY NEW YEAR!!!'));
    assert.ok((migratedGspvk.children!['videos.txt'].content ?? '').includes('[1] https://'));
    assert.equal(migratedGspvk.children!['welcome.txt'], undefined);

    // Legacy uppercase README.TXT in /root/fsociety and vault copies is renamed and upgraded
    const legacyReadmeSave = createInitialGameState('admin');
    const oldContent = '------------------\n   LEAVE ME HERE\n------------------\n';
    const fsocChildren =
      legacyReadmeSave.filesystems.BKUW300PS345672.children!.root.children!.fsociety.children!;
    const currentReadmeNode = fsocChildren['readme.txt'];
    fsocChildren['README.TXT'] = {
      ...currentReadmeNode,
      name: 'README.TXT',
      content: oldContent,
    };
    delete fsocChildren['readme.txt'];
    legacyReadmeSave.filesystems.BKUW300PS345672.children!.home.children!.e_maint.children!.vault.children =
      {
        'README.TXT': {
          ...currentReadmeNode,
          name: 'README.TXT',
          content: oldContent,
        },
      };
    (globalThis as { window?: unknown }).window = mockWindow(JSON.stringify(legacyReadmeSave));
    const migratedReadme = loadGameState('admin');
    const migratedRootFsoc =
      migratedReadme.filesystems.BKUW300PS345672.children!.root.children!.fsociety.children!;
    assert.equal(migratedRootFsoc['README.TXT'], undefined);
    assert.equal(
      migratedRootFsoc['readme.txt'].content,
      '------------------------------------\n\n   LEAVE ME HERE\n\n------------------------------------\n'
    );
    const migratedVault =
      migratedReadme.filesystems.BKUW300PS345672.children!.home.children!.e_maint.children!.vault
        .children!;
    assert.equal(migratedVault['README.TXT'], undefined);
    assert.equal(
      migratedVault['readme.txt'].content,
      '------------------------------------\n\n   LEAVE ME HERE\n\n------------------------------------\n'
    );

    // Saving with the dialog dismissed keeps it dismissed on the next reload (F5)
    const dismissedSave = JSON.stringify({ ...loaded, endingModalDismissed: true });
    (globalThis as { window?: unknown }).window = mockWindow(dismissedSave);
    const reloaded = loadGameState('admin');
    assert.equal(reloaded.endingModalDismissed, true);
    assert.equal(reloaded.consoleOpen, true);
    assert.equal(reloaded.activeServer, 'BKUW300PS345672');
  } finally {
    if (previousWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = previousWindow;
    }
  }
});

test('readme.txt is lowercase with the longer note, and more works like cat', () => {
  const fresh = createInitialGameState('admin');
  const readme = getNodeDirect(
    fresh.filesystems.BKUW300PS345672,
    '/root/fsociety/readme.txt'
  );
  assert.ok(readme);
  assert.equal(
    getNodeDirect(fresh.filesystems.BKUW300PS345672, '/root/fsociety/README.TXT'),
    null
  );
  assert.equal(
    readme?.content,
    '------------------------------------\n\n   LEAVE ME HERE\n\n------------------------------------\n'
  );

  const lib = runCmds(fresh, ['more /home/library-admin/README_MAINT.txt']);
  assert.ok(lib.state.terminalLines.some((l) => l.text.includes('HOSTING HANDOFF NOTE')));

  const cs =
    runCmds(fresh, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  const morePrompt = processTerminalInput(cs, 'sudo more /root/fsociety/readme.txt');
  assert.equal(morePrompt.nextState.pendingPrompt?.type, 'sudo-password');
  const moreDone = processTerminalInput(morePrompt.nextState, 'ecorp#2015!cs30');
  assert.equal(moreDone.nextState.canonical.readReadme, true);
  assert.ok(moreDone.nextState.terminalLines.some((l) => l.text.includes('LEAVE ME HERE')));

  const listed = runCmds(moreDone.nextState, ['sudo ls /root/fsociety']).state;
  assert.ok(listed.terminalLines.some((l) => l.text.includes('readme.txt')));
  assert.ok(!listed.terminalLines.some((l) => l.text.includes('README.TXT')));

  const help = runCmds(fresh, ['help', 'which more']).state;
  assert.ok(help.terminalLines.some((l) => l.text.includes('more <file>')));
  assert.ok(help.terminalLines.some((l) => l.text.includes('/bin/more')));
});

test('command history keeps unique commands in order of last use', () => {
  let state = createInitialGameState('admin');
  state = runCmds(state, ['pwd', 'whoami', 'pwd', 'hostname', 'whoami', 'pwd']).state;
  assert.deepEqual(state.commandHistory, ['hostname', 'whoami', 'pwd']);

  state = runCmds(state, ['  pwd  ', 'PWD']).state;
  assert.deepEqual(state.commandHistory, ['hostname', 'whoami', 'pwd', 'PWD']);

  // `!!` still expands to the newest command and does not duplicate it
  state = runCmds(state, ['!!']).state;
  assert.deepEqual(state.commandHistory, ['hostname', 'whoami', 'pwd', 'PWD']);
  assert.equal(state.commandHistory[state.commandHistory.length - 1], 'PWD');
});

test('bash !! expansion repeats the last command and works with sudo !!', () => {
  let state = runCmds(createInitialGameState('admin'), ['cat /root/setup.log']).state;
  assert.ok(state.terminalLines.some((l) => l.text.includes('Permission denied')));

  const sudoBang = processTerminalInput(state, 'sudo !!');
  assert.equal(sudoBang.nextState.pendingPrompt?.type, 'sudo-password');
  assert.equal(
    sudoBang.nextState.pendingPrompt?.pendingCommand,
    'sudo cat /root/setup.log'
  );
  const lastHistory =
    sudoBang.nextState.commandHistory[sudoBang.nextState.commandHistory.length - 1];
  assert.equal(lastHistory, 'sudo cat /root/setup.log');
  const echoLine = sudoBang.nextState.terminalLines[sudoBang.nextState.terminalLines.length - 1];
  assert.equal(echoLine.commandText, 'sudo cat /root/setup.log');

  const authed = processTerminalInput(sudoBang.nextState, 'wcpl-legacy').nextState;
  assert.ok(
    authed.terminalLines.some((l) =>
      l.text.includes('Debian base image provisioned by E-CORP')
    )
  );

  const repeat = processTerminalInput(authed, '!!').nextState;
  const commandLines = repeat.terminalLines.filter((l) => l.kind === 'command');
  assert.equal(
    commandLines[commandLines.length - 1].commandText,
    'sudo cat /root/setup.log'
  );
  assert.ok(
    repeat.terminalLines.filter((l) =>
      l.text.includes('Debian base image provisioned by E-CORP')
    ).length >= 2
  );

  const empty = processTerminalInput(createInitialGameState('admin'), 'sudo !!');
  assert.equal(empty.nextState.pendingPrompt, null);
  assert.ok(empty.nextState.terminalLines.some((l) => l.text.includes('bash: !!: event not found')));
});

test('astsu/astu series commands, ps pipelines, and Ending D The Elliot Protocol', () => {
  const base = createInitialGameState('admin');

  // astsu/astu only exist on CS30
  const libAstsu = runCmds(base, ['astsu -info']).state;
  assert.ok(libAstsu.terminalLines.some((l) => l.text.includes('astsu: command not found')));

  let state = runCmds(base, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;

  // 1) astsu -info -backup -short
  const infoRes = processTerminalInput(state, 'astsu -info -backup -short');
  const infoOut = infoRes.nextState.terminalLines
    .slice(state.terminalLines.length)
    .slice(1)
    .map((l) => l.text);
  assert.deepEqual(infoOut, [
    'server: BKUW300PS345672',
    'status: Online [IDLE / TRAFFIC REROUTED TO BKUW300PS345672]',
    'server:',
    'server: default gateway:',
    'server: domain: EVDBUSRG32U',
    'server: DNS: 45.85.123.10; 45.85.124.10; 45.85.125.10',
    'server: DNS gateway: 145.23.12.11',
    'bkup: BKUW300PS345672',
  ]);
  state = infoRes.nextState;

  // 2) ps pipeline: clean root process list, no cpuset/01dat leftovers
  const psRes = processTerminalInput(state, 'ps aux|grep root');
  const psOut = psRes.nextState.terminalLines
    .slice(state.terminalLines.length)
    .slice(1)
    .map((l) => l.text);
  assert.ok(psOut.length > 0);
  assert.ok(psOut.every((line) => line.includes('root')));
  assert.ok(!psOut.some((line) => line.includes('cpuset') || line.includes('01dat')));
  state = psRes.nextState;

  const cpusetRes = processTerminalInput(state, 'ps aux| grep root|cpuset');
  const cpusetNewLines = cpusetRes.nextState.terminalLines.slice(state.terminalLines.length);
  assert.equal(cpusetNewLines.length, 1); // only the echoed pipeline command, grep found nothing
  state = cpusetRes.nextState;

  // 3) astu -ls ./root/fsociety/ -a (archived E-CORP snapshot)
  const lsRes = processTerminalInput(state, 'astu -ls ./root/fsociety/ -a');
  const lsOut = lsRes.nextState.terminalLines
    .slice(state.terminalLines.length)
    .slice(1)
    .map((l) => l.text);
  assert.deepEqual(lsOut, [
    'drwxr-xr-x 2 ER280652 root 4096 May 09 02:14 .',
    'drwx------ 4 root     root 4096 May 09 01:50 ..',
    '-rw------- 1 ER280652 root 8492 May 09 02:14 fsociety00.dat',
    '-rw------- 1 ER280652 root   82 May 09 02:14 readme.txt',
  ]);
  assert.equal(lsRes.nextState.canonical.visitedFsocietyDir, true);
  state = lsRes.nextState;

  // 4) more readme.txt + exit -> Ending D (Elliot's exact command sequence)
  const morePrompt = processTerminalInput(state, 'sudo more /root/fsociety/readme.txt');
  assert.equal(morePrompt.nextState.pendingPrompt?.type, 'sudo-password');
  const moreDone = processTerminalInput(morePrompt.nextState, 'ecorp#2015!cs30').nextState;
  assert.equal(moreDone.canonical.readReadme, true);
  const exited = runCmds(moreDone, ['exit']).state;
  assert.equal(exited.ending, 'D');
  assert.ok(exited.unlockedAchievements.includes('ach-elliot-protocol'));
  assert.ok(
    exited.terminalLines.some((l) => l.text.includes('Ending D unlocked: The Elliot Protocol.'))
  );

  // Without the full Elliot protocol, exit still gives Ending B
  const classicB = runCmds(base, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'exit',
  ]).state;
  assert.equal(classicB.ending, 'B');
});

test('snow, lights/garland and princest terminal Easter egg commands work', () => {
  const base = createInitialGameState('admin');
  assert.equal(base.snowActive, false);
  assert.equal(base.garlandActive, false);

  const snowOn = processTerminalInput(base, 'snow');
  assert.equal(snowOn.nextState.snowActive, true);
  assert.ok(snowOn.nextState.terminalLines.some((l) => l.text.includes('Terminal snowfall activated.')));
  const snowOff = processTerminalInput(snowOn.nextState, 'snow');
  assert.equal(snowOff.nextState.snowActive, false);
  assert.ok(snowOff.nextState.terminalLines.some((l) => l.text.includes('Terminal snowfall deactivated.')));

  const lightsOn = processTerminalInput(base, 'lights');
  assert.equal(lightsOn.nextState.garlandActive, true);
  assert.ok(
    lightsOn.nextState.terminalLines.some((l) => l.text.includes('Terminal garland lights activated.'))
  );
  const garlandOff = processTerminalInput(lightsOn.nextState, 'garland');
  assert.equal(garlandOff.nextState.garlandActive, false);

  assert.equal(base.tinselActive, false);
  assert.equal(base.tinselColor, 'current');
  const tinselOn = processTerminalInput(base, 'tinsel');
  assert.equal(tinselOn.nextState.tinselActive, true);
  assert.ok(tinselOn.nextState.terminalLines.some((l) => l.text.includes('ruby garnet')));

  const tinselMain = processTerminalInput(base, 'tinsel main');
  assert.equal(tinselMain.nextState.tinselActive, true);
  assert.equal(tinselMain.nextState.tinselColor, 'main');
  assert.ok(tinselMain.nextState.terminalLines.some((l) => l.text.includes('portal gold')));

  const tinselOther = processTerminalInput(base, 'tinsel other');
  assert.equal(tinselOther.nextState.tinselActive, true);
  assert.equal(tinselOther.nextState.tinselColor, 'other');
  assert.ok(tinselOther.nextState.terminalLines.some((l) => l.text.includes('ice cyan')));

  const tinselCustom = processTerminalInput(base, 'мишура purple');
  assert.equal(tinselCustom.nextState.tinselActive, true);
  assert.equal(tinselCustom.nextState.tinselColor, 'purple');
  assert.ok(tinselCustom.nextState.terminalLines.some((l) => l.text.includes('amethyst violet')));

  const tinselHex = processTerminalInput(base, 'TINSEL #33cc99');
  assert.equal(tinselHex.nextState.tinselActive, true);
  assert.equal(tinselHex.nextState.tinselColor, '#33cc99');

  const tinselOff = processTerminalInput(tinselOn.nextState, 'tinsel off');
  assert.equal(tinselOff.nextState.tinselActive, false);
  const tinselBadArg = processTerminalInput(base, 'tinsel unknowncolor');
  assert.equal(tinselBadArg.nextState.tinselActive, false);
  assert.ok(tinselBadArg.nextState.terminalLines.some((l) => l.kind === 'error'));

  for (const command of ['princest', 'принцест', 'Princest', 'Принцест', 'PRINCEST', 'ПРИНЦЕСТ']) {
    const res = processTerminalInput(base, command);
    assert.ok(
      res.nextState.terminalLines.some((l) =>
        l.text.includes('https://youtu.be/trK8ZP_4lo4?si=jU_Zp9EltkSqp5OG')
      ),
      `missing link for ${command}`
    );
    assert.ok(!res.nextState.terminalLines.some((l) => l.kind === 'error'));
  }

  // All bonus commands are case-insensitive
  for (const command of ['MATRIX', 'MaTrIx']) {
    const res = processTerminalInput(base, command);
    assert.equal(res.nextState.matrixActive, true);
  }
  for (const command of ['SNOW', 'Snow']) {
    const res = processTerminalInput(base, command);
    assert.equal(res.nextState.snowActive, true);
  }
  for (const command of ['LIGHTS', 'Garland']) {
    const res = processTerminalInput(base, command);
    assert.equal(res.nextState.garlandActive, true);
  }
  for (const command of ['HELLO', 'Fsociety', 'IDDQD', 'IdDqD']) {
    const res = processTerminalInput(base, command);
    assert.ok(!res.nextState.terminalLines.some((l) => l.kind === 'error'));
  }
  const loveUpper = processTerminalInput(base, 'Love');
  assert.ok(
    loveUpper.nextState.terminalLines.some((l) =>
      l.text.includes("Try 'sudo apt-get install feelings'")
    )
  );
  const redWheel = runCmds(base, ['RedWheelbarrow']).state;
  assert.ok(redWheel.terminalLines.some((l) => l.text.includes('so much depends')));
  const csBase = runCmds(base, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  for (const command of ['WHITEROSE', 'WhiteRose']) {
    const res = processTerminalInput(csBase, command);
    assert.ok(res.nextState.terminalLines.some((l) => l.text.includes('Time is a construct')));
  }

  // christmas / christmasu / рождество print the animated green ASCII art line directly into terminal output
  for (const command of [
    'christmas',
    'CHRISTMAS',
    'ChristmasU',
    'CHRISTMASU',
    'рождество',
    'Рождество',
    'РОЖДЕСТВО',
  ]) {
    const res = processTerminalInput(base, command);
    const artLine = res.nextState.terminalLines.find((l) => l.kind === 'christmas');
    assert.ok(artLine, `${command} should add a christmas output block`);
    assert.ok(artLine?.text.includes('__  __ _____ ____'));
    assert.ok(artLine?.text.includes('____ _   _ ____'));
    assert.ok(artLine?.text.includes('~~~~'));
    assert.equal(res.nextState.ending, null);
  }

  // Soundpad command aliases (case-insensitive)
  for (const command of [
    'autism',
    'AUTISM',
    'аутизм',
    'Аутизм',
    'АУТИЗМ',
    'щперма',
    'Щперма',
    'ЩПЕРМА',
    'awootism',
    'Awootism',
    'AWOOTISM',
  ]) {
    const res = processTerminalInput(base, command);
    assert.equal(res.playSoundpad, true, command);
    assert.ok(res.nextState.unlockedAchievements.includes('ach-awootism'), command);
  }
  assert.equal(
    ALL_ACHIEVEMENTS.find((a) => a.id === 'ach-awootism')?.title,
    'Awootism'
  );
  assert.equal(
    ALL_ACHIEVEMENTS.find((a) => a.id === 'ach-awootism')?.subtitle,
    'Give your bracelet a tug.'
  );
  assert.equal(processTerminalInput(base, 'autism').nextState.ending, null);

  // Soundpad random picker: first full round is a unique shuffle, then fully random
  const soundpadPool = Array.from({ length: 61 }, (_, i) => `sound-${i}.mp3`);
  let played: string[] = [];
  let seed = 123456789;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const firstRound: string[] = [];
  for (let i = 0; i < soundpadPool.length; i += 1) {
    const picked = pickSoundpadUrl(soundpadPool, played, rng);
    assert.ok(picked);
    assert.equal(played.includes(picked!.url), false, `duplicate in first round at ${i}`);
    firstRound.push(picked!.url);
    played = picked!.played;
    assert.equal(picked!.cycleComplete, i === soundpadPool.length - 1);
  }
  assert.equal(new Set(firstRound).size, soundpadPool.length);

  // After the first round repeats are allowed and the played list stays complete
  const afterA = pickSoundpadUrl(soundpadPool, played, () => 0);
  const afterB = pickSoundpadUrl(soundpadPool, played, () => 0);
  assert.ok(afterA && afterB);
  assert.equal(afterA!.url, soundpadPool[0]);
  assert.equal(afterB!.url, soundpadPool[0]);
  assert.equal(afterA!.played.length, soundpadPool.length);
  assert.equal(afterA!.cycleComplete, true);

  // 67 / sixseven plays a fixed sound and unlocks the 67 achievement
  for (const command of ['67', 'sixseven', 'SIXSEVEN', 'SixSeven']) {
    const res = processTerminalInput(base, command);
    assert.equal(res.playSoundpadFile, '67-on-a-merry-rizzmass.mp3', command);
    assert.ok(res.nextState.unlockedAchievements.includes('ach-67'), command);
    const artLine = res.nextState.terminalLines.find((l) => l.kind === 'sixseven');
    assert.ok(artLine, `${command} should add a sixseven animation block`);
    assert.ok(artLine?.text.includes('************'));
  }
  assert.equal(ALL_ACHIEVEMENTS.find((a) => a.id === 'ach-67')?.title, '67');
  assert.equal(
    ALL_ACHIEVEMENTS.find((a) => a.id === 'ach-67')?.subtitle,
    '67 67 67 69 67 67 67'
  );

  // Fixed soundpad phrase commands (case-insensitive, commas/extra spaces normalized)
  const fixedSoundpadCases: Array<[string, string]> = [
    ['уолтер', 'uolter-uberi_QD0Bjz4.mp3'],
    ['УОЛТЕР', 'uolter-uberi_QD0Bjz4.mp3'],
    ['walter', 'uolter-uberi_QD0Bjz4.mp3'],
    ['Walter', 'uolter-uberi_QD0Bjz4.mp3'],
    ['hasta la vista', 'brave-french-soldier-hasta-la-vista-baby.mp3'],
    ['Hasta la vista baby', 'brave-french-soldier-hasta-la-vista-baby.mp3'],
    ['hasta la vista, baby', 'brave-french-soldier-hasta-la-vista-baby.mp3'],
    ['  HASTA   LA   VISTA,   BABY  ', 'brave-french-soldier-hasta-la-vista-baby.mp3'],
    ['hastalavistababy', 'brave-french-soldier-hasta-la-vista-baby.mp3'],
    ['HastaLaVista', 'brave-french-soldier-hasta-la-vista-baby.mp3'],
    ['sus', 'among-us-role-reveal-sound-effect.mp3'],
    ['SUS', 'among-us-role-reveal-sound-effect.mp3'],
    ['  Sus  ', 'among-us-role-reveal-sound-effect.mp3'],
  ];
  for (const [command, expected] of fixedSoundpadCases) {
    const res = processTerminalInput(base, command);
    assert.equal(res.playSoundpadFile, expected, command);
  }

  // New Year 2027 two-frame ASCII animation command aliases (case-insensitive)
  for (const command of ['2027', 'newyear', 'NEWYEAR', 'new year', 'New   Year']) {
    const res = processTerminalInput(base, command);
    const line = res.nextState.terminalLines.find((l) => l.kind === 'newyear');
    assert.ok(line, `${command} should add a newyear output block`);
    assert.ok(line?.text.includes('HAPPY NEW YEAR 2027'));
  }

  // Russian phrase Easter eggs (case-insensitive, punctuation variants)
  for (const command of ['записки нет', 'Записки Нет', 'ЗАПИСКИ НЕТ']) {
    const res = processTerminalInput(base, command);
    assert.ok(
      res.nextState.terminalLines.some((l) => l.text === 'пиписки нет'),
      `missing reply for ${command}`
    );
    assert.ok(
      res.nextState.unlockedAchievements.includes('ach-no-achievement'),
      `missing No Achievement for ${command}`
    );
  }
  for (const command of [
    'ну что спать',
    'Ну что, спать',
    'НУ ЧТО СПАТЬ?',
    'ну что, спать?',
    '  ну   что ,  спать ?  ',
  ]) {
    const res = processTerminalInput(base, command);
    assert.ok(
      res.nextState.terminalLines.some((l) => l.text === 'zzzzzz'),
      `missing reply for ${command}`
    );
    assert.ok(
      res.nextState.unlockedAchievements.includes('ach-oyasumi-pahom'),
      `missing Oyasumi, Pahom achievement for ${command}`
    );
  }
  for (const command of ['bakamitai', 'BakaMitai', 'BAKAMITAI']) {
    const res = processTerminalInput(base, command);
    assert.ok(
      res.nextState.terminalLines.some((l) => l.text === 'you really hafta play yakuza 0!'),
      `missing reply for ${command}`
    );
  }

  // Triforce command aliases (case-insensitive, Russian variants included)
  for (const command of ['zelda', 'Zelda', 'ЗЕЛЬДА', 'triforce', 'TriForce', 'ТРИФОРС']) {
    const res = processTerminalInput(base, command);
    const rendered = res.nextState.terminalLines.slice(-2).map((l) => stripAnsi(l.text));
    assert.deepEqual(rendered, [' ▲', '▲ ▲'], `missing triforce for ${command}`);
  }
});

test('Ending D requires every clue from the Elliot protocol; missing one falls back to B or disconnect', () => {
  const base = createInitialGameState('admin');
  const connect = ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30'];
  const info = 'astsu -info -backup -short';
  const ps = 'ps aux|grep root';
  const list = 'astu -ls ./root/fsociety/ -a';
  const readReadme = ['sudo cat /root/fsociety/readme.txt', 'ecorp#2015!cs30'];

  // Alternative regular commands (ps aux, ls -la, more) also count for the protocol
  const altFull = runCmds(base, [
    ...connect,
    'astsu -info',
    'ps aux',
    'sudo ls -la /root/fsociety',
    'ecorp#2015!cs30',
    'sudo more /root/fsociety/readme.txt',
    'exit',
  ]).state;
  assert.equal(altFull.ending, 'D');
  assert.ok(altFull.unlockedAchievements.includes('ach-elliot-protocol'));

  // Missing astsu -info -> ordinary leave ending B
  const noInfo = runCmds(base, [...connect, ps, list, ...readReadme, 'exit']).state;
  assert.equal(noInfo.ending, 'B');

  // Missing process check -> B
  const noPs = runCmds(base, [...connect, info, list, ...readReadme, 'exit']).state;
  assert.equal(noPs.ending, 'B');

  // Missing /root/fsociety inspection -> B
  const noList = runCmds(base, [...connect, info, ps, ...readReadme, 'exit']).state;
  assert.equal(noList.ending, 'B');

  // Missing readme.txt reading -> no ending at all, just disconnect back to LIB-WEB-01
  const noReadme = runCmds(base, [...connect, info, ps, list, 'exit']).state;
  assert.equal(noReadme.ending, null);
  assert.equal(noReadme.activeServer, 'LIB-WEB-01');
});

test('Ending D respects originals integrity and Ending C priority', () => {
  const base = createInitialGameState('admin');
  const protocol = [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'astsu -info',
    'ps aux|grep root',
    'astu -ls ./root/fsociety/ -a',
  ];
  const readReadme = ['sudo cat /root/fsociety/readme.txt', 'ecorp#2015!cs30'];

  // Full protocol + verified copy in vault -> C takes priority over D
  const withCopy = runCmds(base, [
    ...protocol,
    ...readReadme,
    'sudo cp /root/fsociety/* /home/e_maint/vault/',
    'exit',
  ]).state;
  assert.equal(withCopy.ending, 'C');

  // Full protocol + deleting /root/fsociety -> Ending A triggers immediately, never D
  const deleted = runCmds(base, [
    ...protocol,
    ...readReadme,
    'sudo rm -rf /root/fsociety',
    'exit',
  ]).state;
  assert.equal(deleted.ending, 'A');

  // Full protocol with a damaged original (empty readme.txt) -> no ending / no D
  let damaged = runCmds(base, [...protocol, ...readReadme]).state;
  const wipedReadme = saveNanoFile(damaged, '/root/fsociety/readme.txt', '', 'root');
  assert.equal(wipedReadme.ok, true);
  if (wipedReadme.ok) damaged = wipedReadme.nextState;
  assert.equal(damaged.ending, null);
  const exitedDamaged = runCmds(damaged, ['exit']).state;
  assert.equal(exitedDamaged.ending, null);
  assert.equal(exitedDamaged.activeServer, 'LIB-WEB-01');

  // Full protocol + wiping BOTH originals -> Ending A on save, not D
  let wipedBoth = runCmds(base, [...protocol, ...readReadme]).state;
  const wipeA = saveNanoFile(wipedBoth, '/root/fsociety/readme.txt', '', 'root');
  assert.equal(wipeA.ok, true);
  if (wipeA.ok) wipedBoth = wipeA.nextState;
  assert.equal(wipedBoth.ending, null);
  const wipeB = saveNanoFile(wipedBoth, '/root/fsociety/fsociety00.dat', '', 'root');
  assert.equal(wipeB.ok, true);
  if (wipeB.ok) wipedBoth = wipeB.nextState;
  assert.equal(wipedBoth.ending, 'A');
  const exitedBoth = runCmds(wipedBoth, ['exit']).state;
  assert.equal(exitedBoth.ending, 'A');
});

test('Ending D updates achievements, toast queue and archive correctly (stacking with HACKERMAN)', () => {
  const sequence = [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'astsu -info',
    'ps aux|grep root',
    'astu -ls ./root/fsociety/ -a',
    'sudo more /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'exit',
  ];

  const fast = runCmds(createInitialGameState('admin'), sequence).state;
  assert.equal(fast.ending, 'D');
  assert.deepEqual(fast.unlockedAchievements, ['ach-elliot-protocol', 'ach-hackerman']);
  assert.equal(fast.activeToastId, 'ach-elliot-protocol');
  assert.deepEqual(fast.pendingToastIds, ['ach-hackerman']);

  const archived = mergeAchievementsIntoArchive(
    {},
    fast.unlockedAchievements,
    '2026-12-27T00:00:00.000Z'
  );
  assert.deepEqual(Object.keys(archived.archive).sort(), [
    'ach-elliot-protocol',
    'ach-hackerman',
  ]);

  // Slower than 15 minutes: Ending D unlocks only its own achievement
  const slowStart = {
    ...createInitialGameState('admin'),
    runStartedAt: Date.now() - 16 * 60 * 1000,
  };
  const slow = runCmds(slowStart, sequence).state;
  assert.equal(slow.ending, 'D');
  assert.deepEqual(slow.unlockedAchievements, ['ach-elliot-protocol']);
  assert.equal(slow.activeToastId, 'ach-elliot-protocol');
  assert.deepEqual(slow.pendingToastIds, []);
});

test('HACKERMAN unlocks for runs under 15 minutes and stacks with the ending achievement', () => {
  const fast = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'exit',
  ]).state;
  assert.equal(fast.ending, 'B');
  assert.deepEqual(fast.unlockedAchievements, ['ach-leave-me-here', 'ach-hackerman']);
  assert.equal(fast.activeToastId, 'ach-leave-me-here');
  assert.deepEqual(fast.pendingToastIds, ['ach-hackerman']);

  // Archive stores both achievements independently
  const merged = mergeAchievementsIntoArchive(
    {},
    fast.unlockedAchievements,
    '2026-12-26T12:00:00.000Z'
  );
  assert.deepEqual(Object.keys(merged.archive).sort(), ['ach-hackerman', 'ach-leave-me-here']);
  assert.ok(ALL_ACHIEVEMENTS.some((a) => a.id === 'ach-hackerman' && a.title === 'HACKERMAN'));
  assert.equal(ALL_ACHIEVEMENTS.length, 22);
  assert.ok(ALL_ACHIEVEMENTS.some((a) => a.id === 'ach-oyasumi-pahom'));
  assert.ok(ALL_ACHIEVEMENTS.some((a) => a.id === 'ach-no-achievement'));
  assert.ok(ALL_ACHIEVEMENTS.some((a) => a.id === 'ach-hello-friend' && a.title === 'Hello, Friend'));
  assert.equal(
    ALL_ACHIEVEMENTS.find((a) => a.id === 'ach-leave-me-here')?.title,
    'Leave Me Here'
  );

  // Slower than 15 minutes: only the ending achievement, empty toast queue
  const slowStart = {
    ...createInitialGameState('admin'),
    runStartedAt: Date.now() - 15 * 60 * 1000 - 1000,
  };
  const slow = runCmds(slowStart, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'exit',
  ]).state;
  assert.equal(slow.ending, 'B');
  assert.deepEqual(slow.unlockedAchievements, ['ach-leave-me-here']);
  assert.equal(slow.activeToastId, 'ach-leave-me-here');
  assert.deepEqual(slow.pendingToastIds, []);

  // Fast Ending A stacks the same way
  const fastA = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo rm -rf /root/fsociety',
    'ecorp#2015!cs30',
  ]).state;
  assert.equal(fastA.ending, 'A');
  assert.deepEqual(fastA.unlockedAchievements, ['ach-corporate-peace', 'ach-hackerman']);
  assert.equal(fastA.activeToastId, 'ach-corporate-peace');
  assert.deepEqual(fastA.pendingToastIds, ['ach-hackerman']);
});

test('run timer starts only on the first VNC console opening and never resets on repeat opens', () => {
  const fresh = createInitialGameState('admin');
  assert.equal(fresh.runStartedAt, null);
  const opened = markVncConsoleOpened(fresh, 123456);
  assert.equal(opened.runStartedAt, 123456);
  assert.equal(markVncConsoleOpened(opened, 999999).runStartedAt, 123456);
  // A brand new run starts with no timer until the console is opened again
  assert.equal(createInitialGameState('library').runStartedAt, null);
});

test('old CS30 saves get the new 2015 services while preserving existing service states and dates', () => {
  const fresh = createInitialGameState('admin');
  const csServices = fresh.services.BKUW300PS345672;
  fresh.services.BKUW300PS345672 = {
    'sshd.service': csServices['sshd.service'],
    'ecorp-monitor.service': csServices['ecorp-monitor.service'],
    'auditd.service': csServices['auditd.service'],
    'network.service': csServices['network.service'],
    'fsociety-monitor.service': {
      ...csServices['fsociety-monitor.service'],
      activeState: 'inactive',
      subState: 'dead',
      pid: null,
    },
  };
  const fsoc = fresh.filesystems.BKUW300PS345672.children!.root.children!.fsociety;
  fsoc.modifiedAt = '2009-11-17 02:16';
  const libraryModifiedAt = fresh.filesystems['LIB-WEB-01'].children!.root.modifiedAt;

  const raw = JSON.stringify(fresh);
  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => (key === STORAGE_KEY ? raw : null),
      setItem: () => undefined,
      removeItem: () => undefined,
    },
  };
  try {
    const loaded = loadGameState('admin');
    const loadedServices = loaded.services.BKUW300PS345672;
    assert.equal(Object.keys(loadedServices).length, 14);
    assert.ok(loadedServices['postgresql.service']);
    assert.ok(loadedServices['redis-server.service']);
    assert.ok(loadedServices['ecorp-ledger.service']);
    // Previously modified service state is preserved, not reset to default
    assert.equal(loadedServices['fsociety-monitor.service'].activeState, 'inactive');
    assert.equal(
      loaded.filesystems.BKUW300PS345672.children!.root.children!.fsociety.modifiedAt,
      '2015-11-17 02:16'
    );
    // Library stays on its old 2009 timeline
    assert.equal(
      loaded.filesystems['LIB-WEB-01'].children!.root.modifiedAt,
      libraryModifiedAt
    );
  } finally {
    if (previousWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = previousWindow;
    }
  }
});

test('old saves migrate the legacy CS30 relay password in LIB-WEB-01 clue files', () => {
  const fresh = createInitialGameState('admin');
  const relay = getNodeDirect(
    fresh.filesystems['LIB-WEB-01'],
    '/opt/library/ecorp_relay.cred'
  );
  const syncLog = getNodeDirect(
    fresh.filesystems['LIB-WEB-01'],
    '/var/log/wcpl-sync.log'
  );
  assert.ok(relay && syncLog);
  relay.content = (relay.content ?? '').replace('ecorp#2015!cs30', 'ecorp#2009!cs30');
  syncLog.content = (syncLog.content ?? '').replace('ecorp#2015!cs30', 'ecorp#2009!cs30');
  const raw = JSON.stringify(fresh);

  const previousWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => (key === STORAGE_KEY ? raw : null),
      setItem: () => undefined,
      removeItem: () => undefined,
    },
  };
  try {
    const loaded = loadGameState('admin');
    const loadedRelay = getNodeDirect(loaded.filesystems['LIB-WEB-01'], '/opt/library/ecorp_relay.cred');
    const loadedLog = getNodeDirect(loaded.filesystems['LIB-WEB-01'], '/var/log/wcpl-sync.log');
    assert.ok((loadedRelay?.content ?? '').includes('SSH_PASS=ecorp#2015!cs30'));
    assert.ok(!(loadedRelay?.content ?? '').includes('ecorp#2009!cs30'));
    assert.ok((loadedLog?.content ?? '').includes('password=ecorp#2015!cs30'));
    assert.ok(!(loadedLog?.content ?? '').includes('ecorp#2009!cs30'));
  } finally {
    if (previousWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = previousWindow;
    }
  }
});

test('CS30 runs the full 2015 E-CORP service stack and systemctl updates it', () => {
  const base = createInitialGameState('admin');
  const state = runCmds(base, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  const res = runCmds(state, [
    'systemctl list-units',
    'ps aux',
    'netstat -tulnp',
    'lsof',
    'neofetch',
  ]);
  const out = stripAnsi(
    res.state.terminalLines
      .slice(state.terminalLines.length)
      .map((l) => l.text)
      .join('\n')
  );
  for (const unit of [
    'postgresql.service',
    'redis-server.service',
    'ecorp-ledger.service',
    'nginx.service',
    'docker.service',
    'rsyslog.service',
    'chrony.service',
    'fail2ban.service',
    'systemd-journald.service',
  ]) {
    assert.ok(out.includes(unit), `missing ${unit}`);
  }
  assert.ok(out.includes('/usr/lib/postgresql/9.4/bin/postgres'));
  assert.ok(out.includes('127.0.0.1:5432'));
  assert.ok(out.includes('127.0.0.1:6379'));
  assert.ok(out.includes('127.0.0.1:8080'));
  assert.ok(out.includes('127.0.0.1:8443'));
  assert.ok(out.includes('10.30.14.30:443'));
  assert.ok(out.includes('/var/lib/redis/dump.rdb'));
  assert.ok(out.includes('Services: 14 active / 14 loaded (systemd)'));

  const stopped = runCmds(state, [
    'sudo systemctl stop redis-server.service',
    'ecorp#2015!cs30',
    'ps aux',
    'netstat -tulnp',
    'lsof',
  ]).state;
  const afterOut = stripAnsi(
    stopped.terminalLines
      .slice(state.terminalLines.length)
      .map((l) => l.text)
      .join('\n')
  );
  assert.equal(stopped.services.BKUW300PS345672['redis-server.service'].activeState, 'inactive');
  assert.ok(!afterOut.includes('/usr/bin/redis-server'));
  assert.ok(!afterOut.includes('3120/redis-server'));
  assert.ok(!afterOut.includes('/var/lib/redis/dump.rdb'));
});

test('read-only iptables inspection: legacy-only, f2b/docker/backup rules follow service state', () => {
  const libBase = createInitialGameState('admin');
  const csBase = runCmds(libBase, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;

  const capture = (
    start: ReturnType<typeof createInitialGameState>,
    cmds: string[]
  ): string => {
    const res = runCmds(start, cmds);
    return stripAnsi(
      res.state.terminalLines.slice(start.terminalLines.length).map((l) => l.text).join('\n')
    );
  };

  // nft is not installed on either 2009/2015 host (legacy iptables only)
  const libOut = capture(libBase, [
    'iptables -L -n -v --line-numbers',
    'iptables -S',
    'iptables -S -t nat',
    'iptables-save -t filter',
    'nft list ruleset',
    'which nft iptables',
  ]);
  assert.ok(libOut.includes('Chain INPUT (policy DROP'));
  assert.ok(libOut.includes('tcp dpt:80'));
  assert.ok(libOut.includes('-A OUTPUT -d 10.30.14.30/32 -o tun0 -p tcp -m tcp --dport 5432 -j ACCEPT'));
  assert.ok(libOut.includes('--to-source 10.30.0.18'));
  assert.ok(libOut.includes('*filter'));
  assert.ok(libOut.includes('# Generated by iptables-save v1.4.2'));
  assert.ok(!libOut.includes('f2b-'));
  assert.ok(!libOut.includes('Permission denied'));
  assert.ok(libOut.includes('-bash: nft: command not found'));
  assert.ok(libOut.includes('which: no nft in'));
  assert.ok(libOut.includes('/sbin/iptables'));

  // Modifying firewall commands are refused read-only on both servers
  const libModify = capture(libBase, ['iptables -A INPUT -p tcp --dport 25 -j ACCEPT']);
  assert.ok(libModify.includes('iptables: Operation not permitted in restricted maintenance shell'));

  // CS30: legacy iptables with fail2ban + Docker chains, and no nftables
  const csOut = capture(csBase, [
    'iptables -L -n -v --line-numbers',
    'iptables -S',
    'iptables -t nat -L -n -v',
    'iptables-save',
    'nft list ruleset',
    'which nft',
  ]);
  assert.ok(csOut.includes('Chain f2b-sshd (1 references)'));
  assert.ok(csOut.includes('Chain f2b-ecorp-api (1 references)'));
  assert.ok(csOut.includes('multiport dports 22'));
  assert.ok(csOut.includes('Chain DOCKER (1 references)'));
  assert.ok(csOut.includes('-A FORWARD -o docker0 -j DOCKER'));
  assert.ok(csOut.includes('-A FORWARD -o docker0 -m conntrack --ctstate RELATED,ESTABLISHED -j ACCEPT'));
  assert.ok(csOut.includes('-A FORWARD -i docker0 ! -o docker0 -j ACCEPT'));
  assert.ok(csOut.includes('-A POSTROUTING -s 172.17.0.0/16 ! -o docker0 -j MASQUERADE'));
  assert.ok(csOut.includes('!docker0'));
  assert.ok(csOut.includes('172.17.0.0/16'));
  assert.ok(csOut.includes(':DOCKER - [0:0]'));
  assert.ok(!csOut.includes('DNAT'));
  assert.ok(!csOut.includes('--to-destination 127.0.0.1:5432'));
  assert.ok(!csOut.includes('to:127.0.0.1:5432'));
  assert.ok(csOut.includes('-bash: nft: command not found'));
  assert.ok(csOut.includes('which: no nft in'));
  assert.ok(!csOut.includes('/usr/sbin/nft'));

  const csModify = capture(csBase, ['iptables -F']);
  assert.ok(csModify.includes('iptables: Operation not permitted in E-CORP maintenance sandbox'));

  // Stopping fail2ban removes f2b-* chains and INPUT jumps; Docker rules stay
  const csStopped = runCmds(csBase, [
    'sudo systemctl stop fail2ban.service',
    'ecorp#2015!cs30',
    'iptables -L -n',
    'iptables -S',
  ]).state;
  const stoppedOut = stripAnsi(
    csStopped.terminalLines.slice(csBase.terminalLines.length).map((l) => l.text).join('\n')
  );
  assert.equal(csStopped.services.BKUW300PS345672['fail2ban.service'].activeState, 'inactive');
  assert.ok(!stoppedOut.includes('f2b-'));
  assert.ok(stoppedOut.includes('Chain INPUT (policy DROP'));
  assert.ok(stoppedOut.includes('Chain DOCKER (1 references)'));

  // Stopping Docker removes the DOCKER chain, FORWARD jumps and NAT MASQUERADE rule
  const dockerStopped = runCmds(csBase, [
    'sudo systemctl stop docker.service',
    'ecorp#2015!cs30',
    'iptables -L -n -v',
    'iptables -S -t nat',
  ]).state;
  const dockerOut = stripAnsi(
    dockerStopped.terminalLines.slice(csBase.terminalLines.length).map((l) => l.text).join('\n')
  );
  assert.equal(dockerStopped.services.BKUW300PS345672['docker.service'].activeState, 'inactive');
  assert.ok(!dockerOut.includes('Chain DOCKER'));
  assert.ok(!dockerOut.includes('docker0'));
  assert.ok(!dockerOut.includes('MASQUERADE'));

  // Disabling library-backup removes the tun0 replication rules on LIB-WEB-01
  const libDisabled = runCmds(libBase, [
    'sudo systemctl disable library-backup',
    'wcpl-legacy',
    'iptables -S',
    'iptables -S -t nat',
  ]).state;
  const disabledOut = stripAnsi(
    libDisabled.terminalLines.slice(libBase.terminalLines.length).map((l) => l.text).join('\n')
  );
  assert.equal(libDisabled.services['LIB-WEB-01']['library-backup.service'].enabled, false);
  assert.ok(!disabledOut.includes('tun0'));
  assert.ok(!disabledOut.includes('--to-source 10.30.0.18'));
});

test('car quiz shuffles questions/options, explains every wrong choice, and routes #/quiz', () => {
  assert.equal(CAR_QUIZ_QUESTIONS.length, 5);
  assert.deepEqual(
    CAR_QUIZ_QUESTIONS.map((q) => q.answer).sort(),
    ['2101', '2103', '2106', '2107', '2108']
  );

  // Deterministic RNG to verify shuffling preserves every question and all 4 options
  let seed = 42;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const shuffled = createShuffledQuiz(rng);
  assert.equal(shuffled.length, 5);
  assert.deepEqual(
    shuffled.map((q) => q.answer).sort(),
    ['2101', '2103', '2106', '2107', '2108']
  );

  for (const q of CAR_QUIZ_QUESTIONS) {
    assert.equal(q.options.length, 4);
    assert.equal(new Set(q.options).size, 4);
    assert.ok(q.options.includes(q.answer as typeof q.options[number]));
    assert.equal(q.imagePath, `assets/cars/${q.answer}.jpg`);

    const shuffledMatch = shuffled.find((s) => s.id === q.id)!;
    assert.deepEqual([...shuffledMatch.options].sort(), [...q.options].sort());

    const okFb = getOptionFeedback(q, q.answer);
    assert.equal(okFb.isCorrect, true);
    assert.ok(okFb.explanation.length > 20);

    for (const opt of q.options) {
      if (opt === q.answer) continue;
      assert.ok(
        typeof q.differencesByGuess[opt] === 'string' &&
          q.differencesByGuess[opt].length > 20,
        `Missing explanation for ${opt} on ${q.answer}`
      );
      const wrongFb = getOptionFeedback(q, opt);
      assert.equal(wrongFb.isCorrect, false);
      assert.equal(wrongFb.correctAnswer, q.answer);
      assert.equal(wrongFb.selectedAnswer, opt);
      assert.ok(wrongFb.title.includes(q.answer));
      assert.ok(wrongFb.title.includes(opt));
    }
  }

  // Score calculation and every result tier (0..5)
  const answersAllRight = Object.fromEntries(
    CAR_QUIZ_QUESTIONS.map((q) => [q.id, q.answer])
  );
  assert.equal(calculateQuizScore(CAR_QUIZ_QUESTIONS, answersAllRight), 5);
  for (let s = 0; s <= 5; s++) {
    const summary = getQuizResultSummary(s, 5);
    assert.equal(summary.score, s);
    assert.equal(summary.total, 5);
    assert.ok(summary.heading.length > 0);
    assert.ok(summary.message.length > 20);
    if (s === 5) {
      assert.ok(summary.message.includes('Certified classic Lada expert!'));
      assert.ok(
        summary.message.includes(
          "Promo Code: IDDQD — unlocks a second opinion when you're stuck"
        )
      );
    } else {
      assert.ok(summary.message.includes('Score 5/5 to unlock Oak Street bonus slips'));
    }
  }

  // Hash route #/quiz must be valid and not treated as a 404
  assert.equal(detectHashSection('#/quiz'), 'quiz');
  assert.equal(detectNotFoundPath('/', '#/quiz', 'localhost'), null);
});

test('file inspection valued flags, globs, wc, stat -c, file -bi, du -d, and find predicates work without bogus file errors', () => {
  const base = createInitialGameState('admin');
  const cmds = [
    'tail -n 20 /var/log/auth.log',
    'tail -n 40 /var/log/wcpl-sync.log',
    'tail -n 20 /var/log/syslog',
    'head -n 2 /etc/hosts',
    'head -2 /etc/hosts',
    'tail -n +2 /etc/hosts',
    'cat -n /etc/hosts',
    'stat -c "%a %U %n" /etc/hosts',
    'file -bi /etc/hosts',
    'du -hd 1 /var',
    'wc -l /var/log/auth.log',
    'less -N /etc/hosts',
    'find /var -maxdepth 1 -type d 2>/dev/null',
    'ls -lh /var/log/*.log',
    'tail -q -n 1 /etc/hosts /opt/library/backup.conf',
    'grep -E "REMOTE_ALIAS|REMOTE_HOST" /opt/library/backup.conf',
  ];

  const res = runCmds(base, cmds).state;
  const added = res.terminalLines.slice(base.terminalLines.length);
  const errorLines = added.filter((l) => l.kind === 'error');
  assert.deepEqual(errorLines, [], `Unexpected errors: ${errorLines.map((e) => e.text).join(' | ')}`);

  const out = stripAnsi(added.map((l) => l.text).join('\n'));
  assert.ok(out.includes('10.30.14.30'));
  assert.ok(out.includes('644 root /etc/hosts'));
  assert.ok(out.includes('text/plain; charset=us-ascii'));
  assert.ok(out.includes('     1  '));
  assert.ok(out.includes('/var/log/auth.log'));
  assert.ok(out.includes('REMOTE_ALIAS=cs30.ecorp.internal'));
});

test('upgraded systemctl, service, and journalctl support full flags, subcommands, and clean inactive status', () => {
  let state = createInitialGameState('admin');

  const checkStart = state.terminalLines.length;
  state = runCmds(state, [
    'systemctl -l status nginx -n 2',
    'systemctl show nginx -p ActiveState,MainPID --value',
    'systemctl is-failed nginx',
    'systemctl list-dependencies',
    'service --status-all',
    'service nginx status',
    'journalctl -r -n 1',
    'journalctl -k -n 2',
  ]).state;

  const checkOut = stripAnsi(
    state.terminalLines.slice(checkStart).map((l) => l.text).join('\n')
  );
  assert.ok(checkOut.includes('Docs: man:nginx(8)'));
  assert.ok(checkOut.includes('Tasks: 4 (limit: 4915)'));
  assert.ok(checkOut.includes('Memory:'));
  assert.ok(checkOut.includes('CGroup: /system.slice/nginx.service'));
  assert.ok(checkOut.includes(' [ + ]  nginx'));
  assert.ok(checkOut.includes('multi-user.target'));

  // Stop nginx with --now and verify inactive status hides Memory/CGroup
  const stopStart = state.terminalLines.length;
  state = runCmds(state, [
    'sudo systemctl disable --now nginx',
    'wcpl-legacy',
    'systemctl status nginx',
    'systemctl list-units --state=inactive',
    'sudo systemctl daemon-reload',
    'sudo systemctl try-restart nginx',
  ]).state;
  const stopOut = stripAnsi(
    state.terminalLines.slice(stopStart).map((l) => l.text).join('\n')
  );
  const statusIdx = stopOut.indexOf('nginx.service -');
  const afterStatus = stopOut.slice(statusIdx, stopOut.indexOf('UNIT', statusIdx));
  assert.equal(afterStatus.includes('Memory:'), false);
  assert.equal(afterStatus.includes('CGroup:'), false);
  assert.ok(stopOut.includes('Systemd unit configuration reloaded.'));
  assert.ok(stopOut.includes('skipped try-restart'));

  // CS30 systemctl cat reads VFS unit file /etc/systemd/system/fsociety-monitor.service
  let cs30 = runCmds(state, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  const catStart = cs30.terminalLines.length;
  cs30 = runCmds(cs30, [
    'systemctl cat fsociety-monitor',
    'systemctl list-dependencies fsociety-monitor',
    'journalctl -p warning -n 2',
  ]).state;
  const cs30Out = stripAnsi(
    cs30.terminalLines.slice(catStart).map((l) => l.text).join('\n')
  );
  assert.ok(cs30Out.includes('# Note left by unknown UID 0 session'));
  assert.ok(cs30Out.includes('auditd.service'));
});

test('help <cmd>, man <cmd>, --help, sudo modes, ps -u, pipes, and Tab completion preserve secrets and work end-to-end', () => {
  let state = createInitialGameState('admin');
  const startLen = state.terminalLines.length;
  state = runCmds(state, [
    'help systemctl',
    'man grep',
    'help matrix',
    'man fsociety',
    'df --help',
    'grep --help',
    'sudo --help',
    'sudo -l',
    'wcpl-legacy',
    'sudo -k',
    'sudo whoami',
  ]).state;

  // After sudo -k, sudo whoami must prompt for password again instead of running as root
  assert.equal(state.pendingPrompt?.type, 'sudo-password');

  const out = stripAnsi(state.terminalLines.slice(startLen).map((l) => l.text).join('\n'));
  assert.ok(out.includes('systemctl [OPTIONS] <SUBCOMMAND>'));
  assert.ok(out.includes('GREP(1)'));
  assert.ok(out.includes("no help topics match 'matrix'"));
  assert.ok(out.includes('No manual entry for fsociety'));
  assert.ok(out.includes('(ALL : ALL) ALL'));

  // Multi-stage pipeline strips ANSI and supports grep -E / head / wc -l
  let piped = createInitialGameState('admin');
  piped = runCmds(piped, [
    'ps aux | grep root | wc -l',
    'systemctl list-units | grep active | head -n 2',
  ]).state;
  const pipeOut = piped.terminalLines.slice(-3).map((l) => stripAnsi(l.text)).join('\n');
  assert.ok(pipeOut.includes('active'));

  // Context-aware Tab completion on LIB-WEB-01 & CS30
  const freshLib = createInitialGameState('admin');
  assert.equal(resolveTabCompletion(freshLib, 'syste'), 'systemctl ');
  assert.equal(resolveTabCompletion(freshLib, 'systemctl st'), null);
  assert.equal(resolveTabCompletion(freshLib, 'systemctl list-u'), 'systemctl list-unit');
  assert.equal(resolveTabCompletion(freshLib, 'systemctl status ng'), 'systemctl status nginx.service ');
  assert.equal(resolveTabCompletion(freshLib, 'service lib'), 'service library-backup ');
  assert.equal(resolveTabCompletion(freshLib, 'cat /opt/lib'), 'cat /opt/library/');
  assert.equal(resolveTabCompletion(freshLib, 'cat /opt/library/ba'), 'cat /opt/library/backup.conf ');
  assert.equal(resolveTabCompletion(freshLib, 'help mat'), null);

  // CS30 shows astsu/astu in help and Tab completion and records ps -u root clue
  const cs30 = runCmds(freshLib, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'ps -u root',
    'help',
    'astsu --help',
  ]).state;
  assert.equal(cs30.discoveredClues.includes('elliot-ps-root'), true);
  assert.equal(resolveTabCompletion(cs30, 'asts'), 'astsu ');
  const csHelp = stripAnsi(cs30.terminalLines.map((l) => l.text).join('\n'));
  assert.ok(csHelp.includes('astsu / astu'));
});

test('partial /root/fsociety edits avoid ending dead-zone and free-roam exit stays consistent', () => {
  // Removing only fsociety00.dat resolves Ending A cleanly on exit (and second exit returns to LIB-WEB-01)
  let stateDat = createInitialGameState('admin');
  stateDat = runCmds(stateDat, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo rm /root/fsociety/fsociety00.dat',
    'exit',
  ]).state;
  assert.equal(stateDat.ending, 'A');
  assert.equal(stateDat.activeServer, 'BKUW300PS345672');
  const secondExit = runCmds(stateDat, ['exit']).state;
  assert.equal(secondExit.activeServer, 'LIB-WEB-01');

  // Removing only readme.txt while fsociety00.dat remains warns clearly and disconnects cleanly to LIB-WEB-01
  let stateReadme = createInitialGameState('admin');
  stateReadme = runCmds(stateReadme, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'sudo rm /root/fsociety/readme.txt',
    'exit',
  ]).state;
  assert.equal(stateReadme.ending, null);
  assert.equal(stateReadme.activeServer, 'LIB-WEB-01');
  assert.ok(
    stateReadme.terminalLines.some((l) => l.text.includes('fsociety00.dat still remains on disk'))
  );

  // Ending B keeps free-roam open with honest prompt and second exit returns to LIB-WEB-01
  let stateB = createInitialGameState('admin');
  stateB = runCmds(stateB, [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo cat /root/fsociety/readme.txt',
    'ecorp#2015!cs30',
    'exit',
  ]).state;
  assert.equal(stateB.ending, 'B');
  assert.equal(stateB.activeServer, 'BKUW300PS345672');
  assert.ok(
    stateB.terminalLines.some((l) => l.text.includes('Free-roam session kept open on CS30'))
  );
  const backToLib = runCmds(stateB, ['exit']).state;
  assert.equal(backToLib.activeServer, 'LIB-WEB-01');
});

test('grep without -E supports basic regex, pipes survive prompts, su stack unwinds, and tinsel completes', () => {
  const base = createInitialGameState('admin');

  // Default grep supports ^ and $ anchors while -F stays literal
  const grepRes = runCmds(base, [
    'cat /etc/hosts | grep ^10\\.30',
    'cat /etc/hosts | grep -F ^10.30',
  ]).state;
  const grepOut = grepRes.terminalLines.map((l) => l.text);
  assert.ok(grepOut.some((l) => l.includes('10.30.14.30')));

  // Sudo pipeline preserves pipe tail after password prompt
  const sudoPipe = runCmds(base, [
    'sudo cat /opt/library/ecorp_relay.cred | grep SSH_USER',
    'wcpl-legacy',
  ]).state;
  assert.equal(sudoPipe.terminalLines[sudoPipe.terminalLines.length - 1]?.text, 'SSH_USER=e_maint');

  // whatisit-confirm pipeline preserves pipe tail after y
  const whatisitPipe = runCmds(base, [
    'su gspvk',
    '8008513377',
    'cat whatisit.txt | grep ^tinsel',
    'y',
  ]).state;
  assert.ok(
    whatisitPipe.terminalLines[whatisitPipe.terminalLines.length - 1]?.text.startsWith('tinsel [')
  );

  // Nested su stack unwinds cleanly: library-admin -> gspvk -> root -> exit -> gspvk -> exit -> library-admin
  let stacked = runCmds(base, ['su gspvk', '8008513377', 'su root', 'ecorp-root-lib01']).state;
  assert.equal(stacked.activeUser, 'root');
  stacked = runCmds(stacked, ['exit']).state;
  assert.equal(stacked.activeUser, 'gspvk');
  stacked = runCmds(stacked, ['exit']).state;
  assert.equal(stacked.activeUser, 'library-admin');

  // Direct ssh root@10.30.14.30 works with root password and single exit returns to LIB-WEB-01
  let directRoot = runCmds(base, ['ssh root@10.30.14.30', 'cs30-root-override']).state;
  assert.equal(directRoot.activeServer, 'BKUW300PS345672');
  assert.equal(directRoot.activeUser, 'root');
  directRoot = runCmds(directRoot, ['exit']).state;
  assert.equal(directRoot.activeServer, 'LIB-WEB-01');

  // >/dev/null stripping and tinsel Tab completion
  const nullRedirect = runCmds(base, ['ls /opt/library >/dev/null']).state;
  assert.ok(!nullRedirect.terminalLines.some((l) => l.kind === 'error'));
  assert.equal(resolveTabCompletion(base, 'tinsel cy'), 'tinsel cyan ');

  // Lore consistency: PostgreSQL notes, 2015 incident logs, 10.30.0.1 auth.log, no PermitRootLogin=no
  const notes = getNodeDirect(base.filesystems['LIB-WEB-01'], '/srv/www/admin/notes.txt');
  assert.ok(notes?.content?.includes('PostgreSQL dump'));
  const auth = getNodeDirect(base.filesystems['LIB-WEB-01'], '/var/log/auth.log');
  assert.ok(auth?.content?.includes('from 10.30.0.1'));
  assert.equal(base.services.BKUW300PS345672['sshd.service']?.execStart, '/usr/sbin/sshd -D');
});

test('pass-2 fixes: 2015 iptables-save, EST chronology, 6-digit counter, tinsel achievement, grep/pipe/history, tab completion, cancel, and hashes', () => {
  const base = createInitialGameState('admin');

  // 1. LIB-WEB-01 iptables-save uses 2015 stamp
  const ipt = runCmds(base, ['iptables-save -t filter']).state;
  const iptOut = ipt.terminalLines
    .slice(base.terminalLines.length)
    .map((l) => l.text)
    .join('\n');
  assert.ok(iptOut.includes('Tue Nov 17 02:14:15 2015'));
  assert.ok(!iptOut.includes('2009'));

  // 2. Chronology: LIB-WEB-01 warns at 02:16:12 (after CS30 02:16:04) and uses EST everywhere
  const syncLog = getNodeDirect(base.filesystems['LIB-WEB-01'], '/var/log/wcpl-sync.log');
  assert.ok(syncLog?.content?.includes('[02:16:12] WARNING: anomalous root directory activity'));
  const libSyslog = getNodeDirect(base.filesystems['LIB-WEB-01'], '/var/log/syslog');
  assert.ok(libSyslog?.content?.includes('02:16:12 LIB-WEB-01 wcpl-sync[1880]: WARNING:'));
  const pgLog = getNodeDirect(base.filesystems['LIB-WEB-01'], '/var/log/postgresql/postgresql-8.3-main.log');
  assert.ok(pgLog?.content?.includes(' EST '));
  assert.ok(!pgLog?.content?.includes(' UTC '));
  assert.equal(base.services['LIB-WEB-01']['library-backup.service']?.logs[2]?.timestamp, 'Nov 17 02:16:12');
  assert.ok(base.services.BKUW300PS345672['sshd.service']?.startedAt.endsWith(' EST'));
  assert.equal(getNodeDirect(base.filesystems['LIB-WEB-01'], '/etc/systemd')?.modifiedAt, '2015-11-17 02:10');
  assert.equal(getNodeDirect(base.filesystems['LIB-WEB-01'], '/etc/systemd/system')?.modifiedAt, '2015-11-17 02:10');

  // 3. Holiday Spirit requires snow + lights + tinsel
  let festive = runCmds(base, ['snow', 'lights']).state;
  assert.ok(!festive.unlockedAchievements.includes('ach-holiday-spirit'));
  festive = runCmds(festive, ['tinsel']).state;
  assert.ok(festive.unlockedAchievements.includes('ach-holiday-spirit'));

  // 4. Visitor counter stays 6 digits across all endings
  for (const ending of ['A', 'B', 'C', 'D'] as const) {
    assert.equal(getDeterministicVisitorCounter(48219, { ...base, ending }).display.length, 6);
  }

  // 6. Piped grep supports long flags and --; wc -c counts UTF-8 bytes
  const pipedGrep = processTerminalInput(
    base,
    'cat /home/library-admin/README_MAINT.txt | grep --ignore-case --line-number -- hosting'
  );
  assert.equal(
    pipedGrep.nextState.terminalLines.at(-1)?.text,
    '1:WASHINGTON COUNTY PUBLIC LIBRARY — HOSTING HANDOFF NOTE'
  );
  const gspvk = runCmds(base, ['su gspvk', '8008513377']).state;
  // 5. grep --ignore-case does not falsely trigger whatisit-confirm when pattern is whatisit.txt
  const grepLong = processTerminalInput(gspvk, 'grep --ignore-case whatisit.txt /etc/hosts');
  assert.equal(grepLong.nextState.pendingPrompt, null);
  const utf8Wc = runCmds(gspvk, ['cat /home/gspvk/whatisit.txt | grep спать | wc -c', 'y']).state;
  assert.equal(utf8Wc.terminalLines.at(-1)?.text, '25');

  // 7. Piped soundpad easter eggs preserve playSoundpad / playSoundpadFile
  const pipedRandomSound = processTerminalInput(base, 'autism | cat');
  assert.equal(pipedRandomSound.playSoundpad, true);
  const pipedFixedSound = processTerminalInput(base, 'walter | cat');
  assert.ok(Boolean(pipedFixedSound.playSoundpadFile));

  // 8. !! is NOT expanded inside single or double quotes
  const afterPwd = runCmds(base, ['pwd']).state;
  const quotedBang = processTerminalInput(afterPwd, 'grep "!!" /etc/hosts');
  assert.equal(quotedBang.nextState.terminalLines.at(-1)?.commandText, 'grep "!!" /etc/hosts');
  const unquotedBang = processTerminalInput(afterPwd, '!!');
  assert.equal(unquotedBang.nextState.terminalLines.at(-1)?.text, '/home/library-admin');

  // 9. SSHTOCS30 saves return user and resets CS30 user stack
  const cheatCs30 = processTerminalInput(gspvk, 'SSHTOCS30').nextState;
  assert.equal(cheatCs30.activeServer, 'BKUW300PS345672');
  assert.deepEqual(cheatCs30.userStackByServer?.BKUW300PS345672, []);
  const backToLib = processTerminalInput(cheatCs30, 'exit').nextState;
  assert.equal(backToLib.activeServer, 'LIB-WEB-01');
  assert.equal(backToLib.activeUser, 'gspvk');

  // 10. Tab completion: sudo -u, su, ssh
  assert.equal(resolveTabCompletion(base, 'sudo -u gs'), 'sudo -u gspvk ');
  assert.equal(resolveTabCompletion(base, 'sudo -u li'), 'sudo -u library-admin ');
  assert.equal(resolveTabCompletion(base, 'sudo -u '), null);
  assert.equal(resolveTabCompletion(base, 'su ro'), 'su root ');
  assert.equal(resolveTabCompletion(base, 'ssh e_maint@10.30'), 'ssh e_maint@10.30.14.30 ');
  assert.equal(resolveTabCompletion(base, 'ssh BKU'), 'ssh BKUW300PS345672 ');

  // 11. cancelTerminalInput clears pendingPrompt and appends ^C
  const askingPass = processTerminalInput(base, 'su gspvk').nextState;
  assert.ok(askingPass.pendingPrompt);
  const cancelled = cancelTerminalInput(askingPass, '');
  assert.equal(cancelled.pendingPrompt, null);
  assert.ok(cancelled.terminalLines.at(-1)?.text.includes('^C'));

  // 12. Hash routing whitelists quotes/catalog/news/contact/site-map without 404
  for (const sec of ['quotes', 'catalog', 'news', 'contact', 'site-map'] as const) {
    assert.equal(detectHashSection(`#/${sec}`), sec);
    assert.equal(detectNotFoundPath('/', `#/${sec}`, 'example.com'), null);
  }
});

test('pass-3 fixes: echo command, SSH cwd reset, EST diagnostics/systemd, tail +N, piped grep -l/-r, and help docs', () => {
  const base = createInitialGameState('admin');

  // 1. echo, echo -e, echo -n, echo "!!", echo with pipes, and which echo
  const echoed = runCmds(base, ['echo hello world']).state;
  assert.equal(echoed.terminalLines.at(-1)?.text, 'hello world');
  const quotedBang = processTerminalInput(echoed, 'echo "!!"');
  assert.equal(quotedBang.nextState.terminalLines.at(-1)?.text, '!!');
  const echoEsc = processTerminalInput(base, 'echo -e "Alpha\\nBETA" | grep -in beta');
  assert.equal(echoEsc.nextState.terminalLines.at(-1)?.text, '2:BETA');
  const echoSilent = processTerminalInput(base, 'echo -n');
  assert.equal(echoSilent.nextState.terminalLines.length, base.terminalLines.length + 1);
  const whichEcho = runCmds(base, ['which echo']).state;
  assert.equal(whichEcho.terminalLines.at(-1)?.text, '/bin/echo');
  assert.equal(resolveTabCompletion(base, 'ech'), 'echo ');

  // 2. tail +N in pipe & grep -l / -r in pipe
  const tailPlus = processTerminalInput(base, 'echo -e "a\\nb\\nc\\nd" | tail +3');
  assert.deepEqual(
    tailPlus.nextState.terminalLines.slice(base.terminalLines.length + 1).map((l) => l.text),
    ['c', 'd']
  );
  const grepLMatch = processTerminalInput(base, 'echo -e "alpha\\nbeta" | grep -l beta');
  assert.equal(grepLMatch.nextState.terminalLines.at(-1)?.text, '(standard input)');
  const grepLMiss = processTerminalInput(base, 'echo -e "alpha\\nbeta" | grep -l gamma');
  assert.equal(grepLMiss.nextState.terminalLines.length, base.terminalLines.length + 1);
  const grepR = processTerminalInput(base, 'echo hello | grep -r hello');
  assert.equal(grepR.nextState.terminalLines.at(-1)?.kind, 'error');
  assert.ok(grepR.nextState.terminalLines.at(-1)?.text.includes('-r is not supported'));

  // 3. SSH re-login resets cwdByServer[targetId] to target user's homeDir
  let sshState = runCmds(base, ['ssh root@10.30.14.30', 'cs30-root-override', 'cd /root/fsociety']).state;
  assert.equal(sshState.cwdByServer.BKUW300PS345672, '/root/fsociety');
  sshState = runCmds(sshState, ['exit']).state;
  assert.equal(sshState.activeServer, 'LIB-WEB-01');
  sshState = runCmds(sshState, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  assert.equal(sshState.activeServer, 'BKUW300PS345672');
  assert.equal(sshState.activeUser, 'e_maint');
  assert.equal(sshState.cwdByServer.BKUW300PS345672, '/home/e_maint');

  // 4. EST timestamps in dmesg, tail -f postgres, and systemd restart
  const dmesgOut = runCmds(base, ['dmesg']).state.terminalLines.map((l) => l.text).join('\n');
  assert.ok(dmesgOut.includes('02:16 EST'));
  assert.ok(!dmesgOut.includes('02:16 UTC'));
  const pgLive = sampleTailFollowLine(base, '/var/log/postgresql/postgresql-8.3-main.log', 0);
  assert.ok(pgLive?.includes(' EST '));
  assert.ok(!pgLive?.includes(' UTC '));
  const restarted = runCmds(base, ['sudo systemctl restart nginx', 'ecorp-lib-2009']).state;
  const nginxStartedAt = restarted.services['LIB-WEB-01']['nginx.service']?.startedAt ?? '';
  assert.ok(nginxStartedAt.endsWith(' EST'));

  // 5. help docs mention echo and grep long flags
  const helpEcho = runCmds(base, ['help echo']).state.terminalLines.map((l) => l.text).join('\n');
  assert.ok(helpEcho.includes('echo [-neE]'));
  const helpGrep = runCmds(base, ['help grep']).state.terminalLines.map((l) => l.text).join('\n');
  assert.ok(helpGrep.includes('--ignore-case'));
  assert.ok(helpGrep.includes('--line-number'));
});

test('pass-4 fixes: loopback/SSH/pipes/history/sudo/firewall/diagnostics/toasts/help', () => {
  const base = createInitialGameState('admin');

  // 1. ip addr formatting for lo and tun0
  const ipOut = runCmds(base, ['ip addr']).state.terminalLines.map((l) => l.text).join('\n');
  assert.ok(ipOut.includes('<LOOPBACK,UP,LOWER_UP>'));
  assert.ok(ipOut.includes('scope host lo'));
  assert.ok(ipOut.includes('<POINTOPOINT,MULTICAST,NOARP,UP,LOWER_UP>'));

  // 2. ssh unknown host fails before prompt; empty user rejected; flags supported; localhost resolves to active server
  const badHost = processTerminalInput(base, 'ssh e_maint@does-not-exist.local');
  assert.equal(badHost.nextState.pendingPrompt, null);
  assert.equal(badHost.nextState.terminalLines.at(-1)?.kind, 'error');
  assert.ok(badHost.nextState.terminalLines.at(-1)?.text.includes('Could not resolve hostname'));

  const emptyUser = processTerminalInput(base, 'ssh @10.30.14.30');
  assert.equal(emptyUser.nextState.pendingPrompt, null);
  assert.ok(emptyUser.nextState.terminalLines.at(-1)?.text.includes('missing username'));

  const sshFlags = processTerminalInput(base, 'ssh -p 22 -l e_maint 10.30.14.30');
  assert.equal(sshFlags.nextState.pendingPrompt?.type, 'ssh-password');
  assert.equal(sshFlags.nextState.pendingPrompt?.targetUser, 'e_maint');

  const localLibSsh = runCmds(base, ['ssh gspvk@localhost', '8008513377']).state;
  assert.equal(localLibSsh.activeServer, 'LIB-WEB-01');
  assert.equal(localLibSsh.activeUser, 'gspvk');
  assert.ok(!localLibSsh.discoveredClues.includes('ecorp-ssh-connected'));

  // 3. On CS30: traceroute 127.0.0.1 stays local; ssh 127.0.0.1 targets CS30; self-SSH doesn't loop exit
  const cs30 = runCmds(base, ['ssh e_maint@10.30.14.30', 'ecorp#2015!cs30']).state;
  assert.ok(cs30.discoveredClues.includes('ecorp-ssh-connected'));
  const csTraceLocal = runCmds(cs30, ['traceroute 127.0.0.1']).state.terminalLines
    .slice(cs30.terminalLines.length)
    .map((l) => l.text)
    .join('\n');
  assert.ok(csTraceLocal.includes('localhost (127.0.0.1)'));
  assert.ok(!csTraceLocal.includes('10.12.4.18'));

  const csWrongLocal = runCmds(cs30, ['ssh root@127.0.0.1', 'ecorp-root-lib01']).state;
  assert.equal(csWrongLocal.activeServer, 'BKUW300PS345672');
  assert.equal(csWrongLocal.terminalLines.at(-1)?.kind, 'error');

  const csSelfSsh = runCmds(cs30, ['ssh root@127.0.0.1', 'cs30-root-override']).state;
  assert.equal(csSelfSsh.activeServer, 'BKUW300PS345672');
  assert.equal(csSelfSsh.activeUser, 'root');
  const exitAfterSelf = processTerminalInput(csSelfSsh, 'exit').nextState;
  assert.equal(exitAfterSelf.activeServer, 'LIB-WEB-01');
  assert.equal(exitAfterSelf.activeUser, 'library-admin');

  // 4. SSH back to LIB-WEB-01 from CS30 returns to CS30 on exit instead of closing VNC
  const backToLib = runCmds(cs30, ['ssh library-admin@10.12.4.18', 'wcpl-legacy']).state;
  assert.equal(backToLib.activeServer, 'LIB-WEB-01');
  const returnedToCs = processTerminalInput(backToLib, 'exit');
  assert.equal(returnedToCs.closeConsole, undefined);
  assert.equal(returnedToCs.nextState.activeServer, 'BKUW300PS345672');
  assert.equal(returnedToCs.nextState.activeUser, 'e_maint');

  // 5. Pipe stderr isolation & sort/uniq flags
  const pipeErr = processTerminalInput(base, 'cat /nope | wc -l');
  const pipeErrAdded = pipeErr.nextState.terminalLines.slice(base.terminalLines.length + 1);
  assert.equal(pipeErrAdded[0]?.kind, 'error');
  assert.equal(pipeErrAdded[1]?.text, '0');

  const uniqCombined = processTerminalInput(
    base,
    'echo -e "beta\\nAlpha\\nalpha\\nbeta" | sort -f | uniq -ic'
  );
  const uniqLines = uniqCombined.nextState.terminalLines
    .slice(base.terminalLines.length + 1)
    .map((l) => l.text.trim());
  assert.deepEqual(uniqLines, ['2 Alpha', '2 beta']);

  // 6. !! failure is not recorded in history; !!|grep works; \!! stays literal
  const emptyBang = processTerminalInput(base, '!!').nextState;
  assert.deepEqual(emptyBang.commandHistory, []);
  const afterEcho = runCmds(base, ['echo -e "one\\ntwo"']).state;
  const bangPipe = processTerminalInput(afterEcho, '!!|grep two');
  assert.equal(bangPipe.nextState.terminalLines.at(-1)?.text, 'two');
  const escapedBang = processTerminalInput(afterEcho, 'echo \\!!');
  assert.equal(escapedBang.nextState.terminalLines.at(-1)?.text, '!!');

  // 7. sudo -u empty arg errors cleanly; sudo -u gspvk -i unlocks ach-root-gspvk
  const emptySudoUser = processTerminalInput(base, 'sudo -u').nextState;
  assert.equal(emptySudoUser.pendingPrompt, null);
  assert.equal(emptySudoUser.terminalLines.at(-1)?.kind, 'error');
  assert.ok(emptySudoUser.terminalLines.at(-1)?.text.includes("requires an argument"));
  const sudoGspvk = runCmds(base, ['sudo -u gspvk -i', 'wcpl-legacy']).state;
  assert.equal(sudoGspvk.activeUser, 'gspvk');
  assert.ok(sudoGspvk.unlockedAchievements.includes('ach-root-gspvk'));

  // 8. Firewall: CS30 allows PG 5432 from 10.30.0.18, DROP policy counters are 0, iptables-save --help works
  const csFw = runCmds(cs30, ['iptables -S', 'iptables -L -v', 'iptables-save --help']).state;
  const csFwOut = stripAnsi(csFw.terminalLines.slice(cs30.terminalLines.length).map((l) => l.text).join('\n'));
  assert.ok(csFwOut.includes('-A INPUT -s 10.30.0.18/32 -p tcp -m tcp --dport 5432 -j ACCEPT'));
  assert.ok(csFwOut.includes('Chain INPUT (policy DROP 0 packets, 0 bytes)'));
  assert.ok(csFwOut.includes('Usage: iptables-save'));

  // 9. Diagnostics: audit epoch EST, pg_xlog, ecorp-agent PID 3914, CS30 standby 10.30.14.31, lsof sshd gated, pstree PID
  const csDiag = runCmds(cs30, ['dmesg', 'lsof', 'pstree -p']).state;
  const csDiagOut = csDiag.terminalLines.slice(cs30.terminalLines.length).map((l) => l.text).join('\n');
  assert.ok(csDiagOut.includes('audit(1447744566.102:2)'));
  assert.ok(csDiagOut.includes('/var/lib/postgresql/9.4/main/pg_xlog/'));
  assert.ok(csDiagOut.includes('sshd(3890)'));
  const csSyslogLive = sampleTailFollowLine(cs30, '/var/log/syslog', 1);
  assert.ok(csSyslogLive?.includes('ecorp-agent[3914]'));
  const csPgLive = sampleTailFollowLine(cs30, '/var/log/postgresql/postgresql-9.4-main.log', 1);
  assert.ok(csPgLive?.includes('10.30.14.31:5432'));

  const libSshStopped = runCmds(base, ['sudo systemctl stop ssh', 'wcpl-legacy', 'lsof']).state;
  const lsofStopped = libSshStopped.terminalLines
    .slice(libSshStopped.terminalLines.findIndex((l) => l.commandText === 'lsof'))
    .map((l) => l.text)
    .join('\n');
  assert.ok(!lsofStopped.includes('sshd'));

  // 10. applyEnding keeps existing activeToastId queued instead of dropping it
  const withToast = { ...cs30, activeToastId: 'ach-network-enjoyer' };
  const ended = applyEnding(withToast, 'B');
  assert.equal(ended.activeToastId, 'ach-leave-me-here');
  assert.ok(ended.pendingToastIds.includes('ach-network-enjoyer'));

  // 11. Data chronology & help text
  assert.equal(getNodeDirect(base.filesystems['LIB-WEB-01'], '/var/log/auth.log')?.modifiedAt, '2015-11-17 02:19');
  assert.equal(base.services.BKUW300PS345672['fsociety-monitor.service']?.startedAt, '2015-11-17 02:16:06 EST');
  const helpOut = runCmds(base, ['help']).state.terminalLines.map((l) => l.text).join('\n');
  assert.ok(helpOut.includes('sort / uniq'));
});

test('pass-5 fixes: cron timeline, copyNode guards, ping hosts, flag parsing, UTF-8 sizes, tab completion, cd -, and standalone sort/uniq', () => {
  const base = createInitialGameState();

  // 1. Cron timeline aligned at 02:16:00 across auth.log, cron.service, crontab, dmesg
  const authLog = getNodeDirect(base.filesystems['LIB-WEB-01'], '/var/log/auth.log');
  assert.ok(authLog?.content?.includes('Nov 17 02:16:00 LIB-WEB-01 cron[1901]'));
  assert.ok(!authLog?.content?.includes('02:18:55'));
  assert.equal(base.services['LIB-WEB-01']['cron.service']?.logs.length, 1);
  assert.equal(base.services['LIB-WEB-01']['cron.service']?.logs[0]?.timestamp, 'Nov 17 02:16:00');
  const crontabOut = runCmds(base, ['crontab -l']).state.terminalLines.map((l) => l.text).join('\n');
  assert.ok(crontabOut.includes('16 2 * * * /usr/local/bin/wcpl-sync'));

  // 2. copyNode guards: block self-copy and overwriting dir with file
  const cs30 = runCmds(base, ['SSHTOCS30']).state;
  const selfCopy = runCmds(cs30, ['sudo cp -r /root/fsociety /root/fsociety', 'ecorp#2015!cs30']).state;
  const selfCopyOut = selfCopy.terminalLines.map((l) => l.text).join('\n');
  assert.ok(selfCopyOut.includes('cannot copy a directory'));
  const fileOverDir = runCmds(cs30, ['mkdir -p /tmp/targetdir/notes', 'touch /tmp/notes', 'cp /tmp/notes /tmp/targetdir']).state;
  const fileOverDirOut = fileOverDir.terminalLines.map((l) => l.text).join('\n');
  assert.ok(fileOverDirOut.includes('cannot overwrite directory'));

  // 3. ping resolves internal hosts/IPs and rejects extra operands
  for (const host of ['cs30.ecorp.internal', '10.12.4.18', 'lib-web-01', 'lib-web-01.wcpl.local', '10.30.0.1', 'ecorp-gw-wcpl.internal', '10.30.0.18']) {
    const res = resolvePingTarget(host);
    assert.equal(res.ok, true, `Expected ping to resolve ${host}`);
  }
  const pingExtra = runCmds(base, ['ping -c 1 localhost extra']).state.terminalLines.map((l) => l.text).join('\n');
  assert.ok(pingExtra.includes("unexpected operand 'extra'"));

  // 4. mkdir / touch / chmod / apt-get / whois / ssh flag handling
  const flagState = runCmds(base, [
    'mkdir -v /home/library-admin/gooddir',
    'mkdir -z /home/library-admin/baddir',
    'touch -c /home/library-admin/touched',
    'touch -z /home/library-admin/badfile',
    'chmod -R 755 /home/library-admin/gooddir',
    'chmod -z 644 /home/library-admin/touched',
    'apt-get reinstall nonexistentpkg',
    'apt-get --help',
    'whois -z example.com',
  ]).state;
  assert.ok(getNodeDirect(flagState.filesystems['LIB-WEB-01'], '/home/library-admin/gooddir'));
  assert.equal(getNodeDirect(flagState.filesystems['LIB-WEB-01'], '/home/library-admin/-v'), null);
  assert.equal(getNodeDirect(flagState.filesystems['LIB-WEB-01'], '/home/library-admin/-c'), null);
  const flagOut = flagState.terminalLines.map((l) => l.text).join('\n');
  assert.ok(flagOut.includes("mkdir: invalid option -- 'z'"));
  assert.ok(flagOut.includes("touch: invalid option -- 'z'"));
  assert.ok(flagOut.includes("chmod: invalid option -- 'z'"));
  assert.ok(flagOut.includes('Unable to locate package nonexistentpkg'));
  assert.ok(flagOut.includes('Usage: apt-get'));
  assert.ok(flagOut.includes("whois: invalid option -- 'z'"));

  // ssh accepts attached -c and -J flags
  const sshFlag = processTerminalInput(base, 'ssh -caes256-ctr -Jjump e_maint@10.30.14.30');
  assert.equal(sshFlag.nextState.pendingPrompt?.type, 'ssh-password');

  // 5. UTF-8 byte sizes consistent across ls -l, stat, wc -c, and wc -m differs on Cyrillic
  const utf8Setup = saveNanoFile(base, '/home/library-admin/cyr.txt', 'привет', 'library-admin');
  assert.equal(utf8Setup.ok, true);
  if (utf8Setup.ok) {
    const outState = runCmds(utf8Setup.nextState, ['wc -c /home/library-admin/cyr.txt', 'wc -m /home/library-admin/cyr.txt', 'stat -c "%s" /home/library-admin/cyr.txt', 'ls -l /home/library-admin/cyr.txt', 'head -c 4 /home/library-admin/cyr.txt']).state;
    const out = outState.terminalLines.map((l) => l.text).join('\n');
    assert.ok(out.includes('12 /home/library-admin/cyr.txt'));
    assert.ok(out.includes('6 /home/library-admin/cyr.txt'));
    assert.ok(out.split('\n').some((line) => line.trim() === '12'));
    assert.ok(out.includes('   12 '));
    assert.ok(out.includes('пр'));
  }

  // 6. tabComplete: ssh after valued flags, quoted pipes, standalone sort/uniq
  assert.equal(resolveTabCompletion(base, 'ssh -p 22 cs30.e'), 'ssh -p 22 cs30.ecorp.internal ');
  assert.equal(resolveTabCompletion(base, 'ssh -l e_maint 10.30.'), 'ssh -l e_maint 10.30.14.30 ');
  assert.equal(resolveTabCompletion(base, 'grep "a|b" /etc/hos'), 'grep "a|b" /etc/host');
  assert.equal(resolveTabCompletion(base, 'grep "a|b" /etc/hosts'), 'grep "a|b" /etc/hosts ');
  assert.equal(resolveTabCompletion(base, 'sor'), 'sort ');
  assert.equal(resolveTabCompletion(base, 'uni'), 'uniq ');

  // 7. cd - swaps back and forth
  const cdState = runCmds(base, ['cd /var/log', 'cd /etc', 'cd -']).state;
  assert.equal(cdState.cwdByServer['LIB-WEB-01'], '/var/log');
  assert.equal(cdState.oldCwdByServer?.['LIB-WEB-01'], '/etc');

  // 8. Standalone sort and uniq on files, plus multi-segment glob
  const sortSetup = saveNanoFile(base, '/home/library-admin/list.txt', 'beta\nalpha\nalpha\ngamma\n', 'library-admin');
  assert.equal(sortSetup.ok, true);
  if (sortSetup.ok) {
    const suOut = runCmds(sortSetup.nextState, ['sort /home/library-admin/list.txt', 'uniq -c /home/library-admin/list.txt', 'wc -l /var/*/auth.log']).state.terminalLines.map((l) => l.text).join('\n');
    assert.ok(suOut.includes('alpha\nalpha\nbeta\ngamma'));
    assert.ok(suOut.includes('2 alpha'));
    assert.ok(suOut.includes('/var/log/auth.log'));
  }

  // 9. Second fsociety mirror reports the newly copied directory
  const cpTwo = runCmds(cs30, [
    'sudo mkdir -p /home/e_maint/v1 /home/e_maint/v2',
    'ecorp#2015!cs30',
    'sudo cp -r /root/fsociety/* /home/e_maint/v1/',
    'sudo cp -r /root/fsociety/* /home/e_maint/v2/',
  ]).state;
  const cpTwoOut = cpTwo.terminalLines.map((l) => l.text).join('\n');
  assert.ok(cpTwoOut.includes('archived at /home/e_maint/v2.'));
});

test('pass-6 progression fixes: SSH loop/stack, custom backup keepsake notes, ps ax and ps | grep root', () => {
  // 1. SSH loop: LIB -> CS30 -> sudo su -> LIB -> CS30 -> exit -> exit must close VNC, not return to root@CS30
  let loopState = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
    'sudo su',
    'ecorp#2015!cs30',
    'ssh library-admin@10.12.4.18',
    'wcpl-legacy',
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
  ]).state;
  assert.equal(loopState.activeServer, 'BKUW300PS345672');
  assert.equal(loopState.activeUser, 'e_maint');
  assert.equal(loopState.sshReturnByServer?.['LIB-WEB-01'], undefined);
  loopState = runCmds(loopState, ['exit']).state;
  assert.equal(loopState.activeServer, 'LIB-WEB-01');
  assert.equal(loopState.activeUser, 'library-admin');
  const closedLoop = processTerminalInput(loopState, 'exit');
  assert.equal(closedLoop.closeConsole, true);

  // 2. Same-server SSH preserves su stack
  let sameState = runCmds(createInitialGameState('admin'), [
    'su gspvk',
    '8008513377',
    'ssh library-admin@127.0.0.1',
    'wcpl-legacy',
  ]).state;
  assert.equal(sameState.activeUser, 'library-admin');
  sameState = runCmds(sameState, ['exit']).state;
  assert.equal(sameState.activeUser, 'gspvk');
  sameState = runCmds(sameState, ['exit']).state;
  assert.equal(sameState.activeUser, 'library-admin');
  assert.equal(processTerminalInput(sameState, 'exit').closeConsole, true);

  // 3. Keepsake note works in custom backup folder, parent folder of cp -r, edited readme copy, and ignores stock files
  const csBase = runCmds(createInitialGameState('admin'), [
    'ssh e_maint@10.30.14.30',
    'ecorp#2015!cs30',
  ]).state;

  // 3a. Custom dir /tmp/stash with extra note
  let customBackup = runCmds(csBase, [
    'mkdir -p /tmp/stash',
    'sudo cp /root/fsociety/* /tmp/stash/',
    'ecorp#2015!cs30',
  ]).state;
  assert.equal(getVaultKeepsakeNoteInfo(customBackup.filesystems.BKUW300PS345672), null);
  const customNote = saveNanoFile(customBackup, '/tmp/stash/note.txt', 'Hidden in tmp.', 'e_maint');
  assert.equal(customNote.ok, true);
  if (customNote.ok) customBackup = customNote.nextState;
  assert.deepEqual(getVaultKeepsakeNoteInfo(customBackup.filesystems.BKUW300PS345672), {
    note: 'Hidden in tmp.',
    path: '/tmp/stash/note.txt',
  });

  // 3b. cp -r /root/fsociety ~/mybox/ + note in ~/mybox/letter.txt
  let parentNoteBackup = runCmds(csBase, [
    'mkdir -p /home/e_maint/mybox',
    'sudo cp -r /root/fsociety /home/e_maint/mybox/',
    'ecorp#2015!cs30',
  ]).state;
  const savedParent = saveNanoFile(
    parentNoteBackup,
    '/home/e_maint/mybox/letter.txt',
    'Beside the mirrored folder.',
    'e_maint'
  );
  assert.equal(savedParent.ok, true);
  if (savedParent.ok) parentNoteBackup = savedParent.nextState;
  assert.deepEqual(getVaultKeepsakeNoteInfo(parentNoteBackup.filesystems.BKUW300PS345672), {
    note: 'Beside the mirrored folder.',
    path: '/home/e_maint/mybox/letter.txt',
  });

  // 3c. Copying into /home/e_maint/ directly ignores stock MAINT_NOTE.txt
  const homeCopy = runCmds(csBase, [
    'sudo cp /root/fsociety/* /home/e_maint/',
    'ecorp#2015!cs30',
  ]).state;
  assert.equal(getVaultKeepsakeNote(homeCopy.filesystems.BKUW300PS345672), null);

  // 3d. Edited readme.txt inside custom backup directory
  let editedReadmeBackup = runCmds(csBase, [
    'mkdir -p /tmp/keep',
    'sudo cp /root/fsociety/* /tmp/keep/',
    'ecorp#2015!cs30',
  ]).state;
  const editedReadme = saveNanoFile(
    editedReadmeBackup,
    '/tmp/keep/readme.txt',
    'LEAVE ME HERE\nRemember the 5th.',
    'root'
  );
  assert.equal(editedReadme.ok, true);
  if (editedReadme.ok) editedReadmeBackup = editedReadme.nextState;
  assert.deepEqual(getVaultKeepsakeNoteInfo(editedReadmeBackup.filesystems.BKUW300PS345672), {
    note: 'LEAVE ME HERE Remember the 5th.',
    path: '/tmp/keep/readme.txt',
  });

  // 3e. Fallback to ~/vault/note.txt even when backup lives in /tmp/elsewhere
  let fallbackBackup = runCmds(csBase, [
    'mkdir -p /tmp/elsewhere',
    'sudo cp /root/fsociety/* /tmp/elsewhere/',
    'ecorp#2015!cs30',
  ]).state;
  const fallbackNote = saveNanoFile(
    fallbackBackup,
    '/home/e_maint/vault/note.txt',
    'Kept in vault anyway.',
    'e_maint'
  );
  assert.equal(fallbackNote.ok, true);
  if (fallbackNote.ok) fallbackBackup = fallbackNote.nextState;
  assert.deepEqual(getVaultKeepsakeNoteInfo(fallbackBackup.filesystems.BKUW300PS345672), {
    note: 'Kept in vault anyway.',
    path: '/home/e_maint/vault/note.txt',
  });

  // 4. ps ax and ps | grep root record elliot-ps-root on CS30
  const psAx = runCmds(csBase, ['ps ax']).state;
  assert.ok(psAx.discoveredClues.includes('elliot-ps-root'));
  assert.ok(psAx.terminalLines.some((l) => l.text.includes('root')));

  const psPipe = runCmds(csBase, ['ps | grep root']).state;
  assert.ok(psPipe.discoveredClues.includes('elliot-ps-root'));
});

test('/dev/null and 2>&1 redirections suppress and merge streams properly', () => {
  // 1. Quote-aware parser checks
  const quoted = parseCommand('echo "2>/dev/null"');
  assert.ok(quoted);
  assert.deepEqual(quoted.args, ['2>/dev/null']);
  assert.equal(quoted.suppressStderr, undefined);

  const errRedirect = parseCommand('find / -name "*.cred" 2>/dev/null');
  assert.ok(errRedirect);
  assert.equal(errRedirect.suppressStderr, true);
  assert.equal(errRedirect.suppressStdout, undefined);

  const bothRedirect = parseCommand('cat /etc/passwd >/dev/null 2>&1');
  assert.ok(bothRedirect);
  assert.equal(bothRedirect.suppressStdout, true);
  assert.equal(bothRedirect.suppressStderr, true);

  // 2. find / -name "*.cred" 2>/dev/null suppresses Permission denied errors while keeping stdout hits
  let s0 = createInitialGameState();
  const findNoisy = runCmds(s0, ['find / -name "*.cred"']);
  const noisyAdded = findNoisy.state.terminalLines.slice(s0.terminalLines.length);
  assert.ok(noisyAdded.some((l) => l.kind === 'error' && l.text.includes('Permission denied')));
  assert.ok(noisyAdded.some((l) => l.text.includes('/opt/library/ecorp_relay.cred')));

  const findClean = runCmds(s0, ['find / -name "*.cred" 2>/dev/null']);
  const cleanAdded = findClean.state.terminalLines.slice(s0.terminalLines.length);
  assert.equal(
    cleanAdded.some((l) => l.kind === 'error' || l.text.includes('Permission denied')),
    false
  );
  assert.ok(cleanAdded.some((l) => l.text.includes('/opt/library/ecorp_relay.cred')));

  // 3. >/dev/null suppresses stdout; &>/dev/null suppresses both stdout and stderr
  const echoNull = runCmds(s0, ['echo hidden_text >/dev/null']);
  const echoNullAdded = echoNull.state.terminalLines
    .slice(s0.terminalLines.length)
    .filter((l) => l.kind !== 'command');
  assert.equal(echoNullAdded.length, 0);

  const echoQuoted = runCmds(s0, ['echo "2>/dev/null"']);
  const echoQuotedAdded = echoQuoted.state.terminalLines
    .slice(s0.terminalLines.length)
    .filter((l) => l.kind !== 'command');
  assert.ok(echoQuotedAdded.some((l) => l.kind === 'output' && l.text === '2>/dev/null'));

  const ampNull = runCmds(s0, ['cat /does/not/exist &>/dev/null']);
  const ampNullAdded = ampNull.state.terminalLines
    .slice(s0.terminalLines.length)
    .filter((l) => l.kind !== 'command');
  assert.equal(ampNullAdded.length, 0);

  // 4. >/dev/null 2>&1 suppresses both; 2>&1 feeds stderr into pipes
  const bothNull = runCmds(s0, ['cat /does/not/exist >/dev/null 2>&1']);
  const bothNullAdded = bothNull.state.terminalLines
    .slice(s0.terminalLines.length)
    .filter((l) => l.kind !== 'command');
  assert.equal(bothNullAdded.length, 0);

  const mergePipe = runCmds(s0, ['cat /does/not/exist 2>&1 | grep -i "No such file"']);
  const mergePipeAdded = mergePipe.state.terminalLines
    .slice(s0.terminalLines.length)
    .filter((l) => l.kind !== 'command');
  assert.ok(mergePipeAdded.some((l) => l.kind === 'output' && l.text.includes('No such file')));
});

test('shouldResetSnowCycleOnResize ignores height-only or subpixel resizes', () => {
  assert.equal(shouldResetSnowCycleOnResize(390, 390), false);
  assert.equal(shouldResetSnowCycleOnResize(390, 391.5), false);
  assert.equal(shouldResetSnowCycleOnResize(390, 412), true);
  assert.equal(shouldResetSnowCycleOnResize(1440, 1024), true);
});



