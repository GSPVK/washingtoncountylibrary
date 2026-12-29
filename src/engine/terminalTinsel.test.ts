import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaletteFromHex,
  GOLD_MID_COLORS,
  GOLD_UNDER_COLORS,
  GOLD_WISP_COLORS,
  hexToHsl,
  parseTinselCommandArgs,
  remapStrandColor,
  resolveTerminalTinselPalette,
} from './terminalTinsel';

test('LIB-WEB-01 and CS30 use distinct golden-ratio palettes different from main portal gold', () => {
  const main = resolveTerminalTinselPalette('main', 'LIB-WEB-01');
  const lib = resolveTerminalTinselPalette('current', 'LIB-WEB-01');
  const cs30 = resolveTerminalTinselPalette('current', 'BKUW300PS345672');

  assert.notEqual(lib.cordDash, cs30.cordDash);
  assert.notEqual(lib.cordDash, main.cordDash);
  assert.notEqual(cs30.cordDash, main.cordDash);
  assert.equal(lib.id, 'lib');
  assert.equal(cs30.id, 'cs30');
  assert.equal(main.id, 'main');
});

test('other and current color modes adapt dynamically across LIB-WEB-01 and CS30', () => {
  const libNative = resolveTerminalTinselPalette('current', 'LIB-WEB-01');
  const cs30Native = resolveTerminalTinselPalette('current', 'BKUW300PS345672');

  const libShowingOther = resolveTerminalTinselPalette('other', 'LIB-WEB-01');
  const cs30ShowingOther = resolveTerminalTinselPalette('other', 'BKUW300PS345672');

  assert.equal(libShowingOther.cordDash, cs30Native.cordDash);
  assert.equal(cs30ShowingOther.cordDash, libNative.cordDash);

  // Main palette stays copper-gold regardless of active server
  assert.equal(
    resolveTerminalTinselPalette('main', 'LIB-WEB-01').cordDash,
    resolveTerminalTinselPalette('main', 'BKUW300PS345672').cordDash
  );
});

test('parseTinselCommandArgs handles toggle, on/off, presets, aliases, hex colors, and invalid args', () => {
  assert.deepEqual(parseTinselCommandArgs([]), { action: 'toggle' });
  assert.deepEqual(parseTinselCommandArgs(['off']), { action: 'off' });
  assert.deepEqual(parseTinselCommandArgs(['on']), { action: 'on' });
  assert.deepEqual(parseTinselCommandArgs(['main']), { action: 'set-color', color: 'main' });
  assert.deepEqual(parseTinselCommandArgs(['current']), { action: 'set-color', color: 'current' });
  assert.deepEqual(parseTinselCommandArgs(['other']), { action: 'set-color', color: 'other' });
  assert.deepEqual(parseTinselCommandArgs(['purple']), { action: 'set-color', color: 'purple' });
  assert.deepEqual(parseTinselCommandArgs(['#FF44AA']), { action: 'set-color', color: '#ff44aa' });

  const bad = parseTinselCommandArgs(['bogus']);
  assert.equal(bad.action, 'error');
});

test('hex color builder and strand remapping preserve layer stops', () => {
  assert.ok(hexToHsl('#ff0088'));
  assert.equal(hexToHsl('not-a-color'), null);

  const custom = buildPaletteFromHex('#8b5cf6');
  assert.equal(custom.under.length, 5);
  assert.equal(custom.mid.length, 6);
  assert.equal(custom.wisp.length, 4);

  assert.equal(remapStrandColor(GOLD_UNDER_COLORS[2], 'under', custom), custom.under[2]);
  assert.equal(remapStrandColor(GOLD_MID_COLORS[4], 'mid', custom), custom.mid[4]);
  assert.equal(remapStrandColor(GOLD_WISP_COLORS[1], 'wisp', custom), custom.wisp[1]);
});
