import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyPluckImpulse,
  computeTearGap,
  createLoosePiece,
  createPeeledTail,
  createShelfPeeledTail,
  createShelfTinselFromPiece,
  createSparkles,
  createTinselChain,
  createTinselTearState,
  didSegmentCrossStrip,
  findLoosePieceHit,
  FOIL_STARS,
  FOIL_STRANDS,
  isChainActive,
  isDragActivelyStretching,
  isPersistedSideDamaged,
  launchBowFlight,
  pickupLoosePiece,
  resizeShelfTinsel,
  sampleChainOffset,
  settleChain,
  softClampPull,
  stepBowFlight,
  stepLoosePiece,
  stepPeeledTail,
  stepShelfPeeledTail,
  stepShelfTinselSpread,
  stepSparkles,
  stepTinselChain,
  stepTinselWear,
  TINSEL_MAX_PULL_PX,
  TINSEL_PEEL_MAX_SPEED_PX_PER_SEC,
  TINSEL_PLUCK_MAX_IMPULSE,
  TINSEL_SHELF_DETACH_SPAN_PX,
  TINSEL_SHELF_MAX_PULL_PX,
  TINSEL_SHELF_SPREAD_SECONDS,
  TINSEL_STRETCH_TEAR_MIN_PX,
  TINSEL_TEAR_HOLD_SECONDS,
  TINSEL_TEAR_PIECE_HEIGHT_PX,
  type TinselLedge,
} from './tinselPhysics';
import {
  clampTinselTargetX,
  getShovelerTinselBetrayedLine,
  getShovelerTinselBusySnowLine,
  getShovelerTinselCleanLine,
  getShovelerTinselDumpedOnMeLine,
  getShovelerTinselJusticeLine,
  getShovelerTinselRelievedLine,
  getShovelerTinselSnatchLine,
  getTinselZone,
  isTinselBetween,
  pickNextZoneTinselJobIndex,
  recordTinselToss,
  shouldPauseShovelerTimer,
  SHOVELER_RAGE_QUIT_TOSS_LIMIT,
  SHOVELER_TINSEL_BETRAYED_LINES,
  SHOVELER_TINSEL_BUSY_SNOW_LINES,
  SHOVELER_TINSEL_CLEAN_LINES,
  SHOVELER_TINSEL_DUMPED_ON_ME_LINES,
  SHOVELER_TINSEL_JUSTICE_LINES,
  SHOVELER_TINSEL_RELIEVED_LINES,
  SHOVELER_TINSEL_REMOVED_LINES,
  SHOVELER_TINSEL_SNATCH_LINES,
  SHOVELER_TINSEL_STRIP_LINES,
} from './shovelerDialogue';

test('dragging displaces local tinsel bulge while keeping endpoints pinned', () => {
  const chain = createTinselChain(600);
  for (let i = 0; i < 35; i++) {
    stepTinselChain(chain, 0.016, { y: 240, rawDx: -48 });
  }

  const centerDx = sampleChainOffset(chain, 240);
  const nearDx = sampleChainOffset(chain, 290);
  const farDx = sampleChainOffset(chain, 520);

  assert.equal(chain.nodes[0].dx, 0);
  assert.equal(chain.nodes[chain.nodes.length - 1].dx, 0);
  assert.ok(centerDx < -30, `Expected strong negative pull, got ${centerDx}`);
  assert.ok(Math.abs(nearDx) < Math.abs(centerDx), 'Neighbor should deflect less than grab point');
  assert.ok(Math.abs(farDx) < 3, `Far node should barely move, got ${farDx}`);
});

test('extreme drag stays tautly clamped instead of losing stretch', () => {
  const chain = createTinselChain(600);
  for (let i = 0; i < 50; i++) {
    stepTinselChain(chain, 0.016, { y: 300, rawDx: 280 });
  }
  const heldDx = sampleChainOffset(chain, 300);
  assert.ok(
    heldDx > TINSEL_MAX_PULL_PX * 0.85 && heldDx <= TINSEL_MAX_PULL_PX + 0.5,
    `Expected taut clamped hold near ${TINSEL_MAX_PULL_PX}, got ${heldDx}`
  );
});

test('releasing drag springs back and eventually becomes inactive', () => {
  const chain = createTinselChain(480);
  for (let i = 0; i < 20; i++) {
    stepTinselChain(chain, 0.016, { y: 240, rawDx: 42 });
  }
  assert.equal(isChainActive(chain), true);

  for (let i = 0; i < 240; i++) {
    stepTinselChain(chain, 0.016, null);
  }
  assert.ok(Math.abs(sampleChainOffset(chain, 240)) < 0.2);
  assert.equal(isChainActive(chain), false);

  settleChain(chain);
  assert.equal(sampleChainOffset(chain, 240), 0);
});

test('gentle pluck impulse stays subtle and local', () => {
  const chain = createTinselChain(600);
  applyPluckImpulse(chain, 300, 999, 68);

  stepTinselChain(chain, 0.016, null);
  const centerDx = sampleChainOffset(chain, 300);
  assert.ok(centerDx > 0 && centerDx < 3, `Expected subtle hint deflection, got ${centerDx}`);
  assert.ok(chain.nodes.every((n) => Math.abs(n.vx) <= TINSEL_PLUCK_MAX_IMPULSE));
  assert.equal(sampleChainOffset(chain, 48), 0);
  assert.equal(sampleChainOffset(chain, 552), 0);
});

test('softClampPull asymptotically bounds maximum deflection', () => {
  const clampedHuge = softClampPull(500);
  const clampedNeg = softClampPull(-500);
  assert.ok(clampedHuge > 0 && clampedHuge <= TINSEL_MAX_PULL_PX);
  assert.ok(clampedNeg < 0 && clampedNeg >= -TINSEL_MAX_PULL_PX);
  assert.equal(softClampPull(0), 0);
});

test('tinsel uses dense 3-layer strands and layered stars', () => {
  const layers = new Set(FOIL_STRANDS.map((s) => s.layer));
  assert.deepEqual(layers, new Set(['under', 'mid', 'wisp']));
  assert.ok(FOIL_STRANDS.length >= 220);
  assert.ok(FOIL_STARS.some((s) => s.front) && FOIL_STARS.some((s) => !s.front));
});

test('foil sparkles fall with gravity and expire after maxLife', () => {
  let stepSeed = 0.4;
  const rng = () => {
    stepSeed = (stepSeed * 9301 + 49297) % 233280;
    return stepSeed / 233280;
  };
  let sparkles = createSparkles(-12, 200, 5, -80, rng);
  assert.equal(sparkles.length, 5);

  const initialY = sparkles[0].y;
  for (let i = 0; i < 30; i++) {
    sparkles = stepSparkles(sparkles, 0.03);
  }
  assert.ok(sparkles.length > 0);
  assert.ok(sparkles[0].y > initialY, 'Sparkles should fall downward under gravity');

  for (let i = 0; i < 60; i++) {
    sparkles = stepSparkles(sparkles, 0.035);
  }
  assert.equal(sparkles.length, 0, 'All sparkles should expire after maxLife');
});

test('didSegmentCrossStrip detects fast cursor flicks across the tinsel edge', () => {
  assert.equal(didSegmentCrossStrip(150, 210, 180, 14), true);
  assert.equal(didSegmentCrossStrip(210, 150, 180, 14), true);
  assert.equal(didSegmentCrossStrip(176, 182, 180, 14), true);
  assert.equal(didSegmentCrossStrip(100, 140, 180, 14), false);
});

test('tinsel wear reaches tear threshold after 3s of shaking and cools down when calm', () => {
  const tear = createTinselTearState();
  let ready = false;
  for (let i = 0; i < 50; i++) {
    ready = stepTinselWear(tear, 0.04, true);
  }
  assert.equal(ready, false);
  assert.ok(tear.wearSeconds > 1.9 && tear.wearSeconds < TINSEL_TEAR_HOLD_SECONDS);

  // Brief calm pause cools slightly without wiping progress
  stepTinselWear(tear, 0.05, false);
  assert.ok(tear.wearSeconds > 1.85);

  for (let i = 0; i < 35; i++) {
    ready = stepTinselWear(tear, 0.04, true);
  }
  assert.equal(ready, true);
});

test('computeTearGap keeps the top silver bow and bottom margin intact', () => {
  const topGap = computeTearGap(900, 10);
  assert.ok(topGap.gapTopY >= 34);
  assert.equal(topGap.gapBottomY - topGap.gapTopY, TINSEL_TEAR_PIECE_HEIGHT_PX);

  const bottomGap = computeTearGap(900, 895);
  assert.ok(bottomGap.gapBottomY <= 872);
  assert.equal(bottomGap.gapBottomY - bottomGap.gapTopY, TINSEL_TEAR_PIECE_HEIGHT_PX);
});

test('loose torn piece follows cursor while carried, falls under gravity, and lands cleanly', () => {
  const piece = createLoosePiece('p1', 'left', 180, 260, true);
  assert.equal(piece.phase, 'carried');

  stepLoosePiece(piece, 0.016, 260, 320, 1280, 800);
  assert.equal(piece.nodes[0].x, 260);
  assert.equal(piece.nodes[0].y, 320);

  piece.phase = 'falling';
  let landed = false;
  for (let i = 0; i < 240; i++) {
    if (stepLoosePiece(piece, 0.02, 260, 320, 1280, 800)) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(piece.phase, 'resting');
  assert.ok(piece.landedY >= 780 && piece.landedY <= 800);
  assert.ok(piece.landedX >= 32 && piece.landedX <= 1248);
});

test('grumpy shoveler tinsel cleanup lines rotate deterministically', () => {
  const a = getShovelerTinselCleanLine(0);
  const b = getShovelerTinselCleanLine(1);
  assert.notEqual(a, b);
  assert.equal(getShovelerTinselCleanLine(SHOVELER_TINSEL_CLEAN_LINES.length), a);

  const s0 = getShovelerTinselCleanLine(0, 'strip');
  assert.equal(s0, SHOVELER_TINSEL_STRIP_LINES[0]);
  assert.equal(getShovelerTinselCleanLine(SHOVELER_TINSEL_STRIP_LINES.length, 'strip'), s0);

  const r0 = getShovelerTinselCleanLine(0, 'removed');
  assert.equal(r0, SHOVELER_TINSEL_REMOVED_LINES[0]);
  assert.ok(r0.toLowerCase().includes('holiday'));
  assert.equal(getShovelerTinselCleanLine(SHOVELER_TINSEL_REMOVED_LINES.length, 'removed'), r0);
});

test('vertically dropped loose piece reliably tips over and lands instead of stacking', () => {
  const piece = createLoosePiece('v1', 'right', 640, 200, false, 148, 10, 0);
  // Force strictly vertical initial stack with zero horizontal velocity
  for (let i = 0; i < piece.nodes.length; i++) {
    piece.nodes[i].x = 640;
    piece.nodes[i].px = 640;
  }
  piece.phase = 'falling';
  let landed = false;
  let prevNodes = piece.nodes.map((n) => ({ x: n.x, y: n.y }));
  let maxSnap = 0;
  for (let i = 0; i < 240; i++) {
    const justLanded = stepLoosePiece(piece, 0.02, 640, 200, 1280, 720);
    if (justLanded) {
      for (let k = 0; k < piece.nodes.length; k++) {
        const d = Math.hypot(piece.nodes[k].x - prevNodes[k].x, piece.nodes[k].y - prevNodes[k].y);
        if (d > maxSnap) maxSnap = d;
      }
      landed = true;
      break;
    }
    prevNodes = piece.nodes.map((n) => ({ x: n.x, y: n.y }));
  }
  assert.equal(landed, true);
  assert.equal(piece.phase, 'resting');
  assert.ok(maxSnap < 14, `Expected continuous landing without snap, got max node jump ${maxSnap}`);
});

test('upper and lower edges peel progressively and detach at top bow or bottom edge', () => {
  const upper = createPeeledTail('upper', 240);
  let detachedUpper = false;
  for (let i = 0; i < 80; i++) {
    const res = stepPeeledTail(upper, 900, 0.016, { x: -40, y: 240 + i * 6 });
    if (res.detachedNow) {
      detachedUpper = true;
      break;
    }
  }
  assert.equal(detachedUpper, true);
  assert.ok(upper.peeledLength > 180);

  const lower = createPeeledTail('lower', 680);
  let detachedLower = false;
  for (let i = 0; i < 80; i++) {
    const res = stepPeeledTail(lower, 900, 0.016, { x: 40, y: 680 - i * 6 });
    if (res.detachedNow) {
      detachedLower = true;
      break;
    }
  }
  assert.equal(detachedLower, true);
});

test('partially peeled tail hangs and eventually settles asleep when released', () => {
  const tail = createPeeledTail('upper', 260, 190);
  assert.equal(tail.peeledLength, 70);
  tail.active = true;
  tail.nodes[tail.nodes.length - 1].x = -30;
  for (let i = 0; i < 260; i++) {
    stepPeeledTail(tail, 900, 0.02, null);
  }
  assert.equal(tail.active, false);
});

test('grabbing seam node (grabNodeIdx=1) peels without teleporting dangling tip upward', () => {
  const tail = createPeeledTail('upper', 320, 220);
  const initialTipY = tail.nodes[tail.nodes.length - 1].y;
  assert.ok(initialTipY > 300);

  // Pull horizontally/slightly down from the glue seam
  const res = stepPeeledTail(tail, 900, 0.016, { x: -36, y: 226 }, 1);
  assert.equal(res.peeledMore, true);
  // Hanging bottom tip stays down near initialTipY instead of teleporting up to y=226!
  const afterTipY = tail.nodes[tail.nodes.length - 1].y;
  assert.ok(afterTipY > 280, `Expected dangling tip to remain hanging below, got ${afterTipY}`);
});

test('bow launch flies outward and exits viewport bounds', () => {
  const bow = launchBowFlight('left', 180, 40, -100);
  assert.equal(bow.active, true);
  assert.ok(bow.vx < 0);
  assert.ok(bow.vy < 0);
  for (let i = 0; i < 160; i++) {
    stepBowFlight(bow, 0.02, 1280, 720);
  }
  assert.equal(bow.active, false);
  assert.equal(bow.offscreen, true);
});

test('isPersistedSideDamaged identifies intact vs peeled/removed sides', () => {
  assert.equal(isPersistedSideDamaged(undefined), false);
  assert.equal(isPersistedSideDamaged({ origGapTopY: 200, upperAnchorY: 200 }), false);
  assert.equal(isPersistedSideDamaged({ origGapTopY: 200, upperAnchorY: 160 }), true);
  assert.equal(isPersistedSideDamaged({ origGapBottomY: 348, lowerAnchorY: 390 }), true);
  assert.equal(isPersistedSideDamaged({ upperDetached: true }), true);
  assert.equal(isPersistedSideDamaged({ removed: true }), true);
});

test('findLoosePieceHit hits resting pieces at closest node and skips carried or fading pieces', () => {
  const piece = createLoosePiece('r1', 'left', 200, 700, false, 148, 10, 0);
  // Still carried -> must not hit
  assert.equal(findLoosePieceHit([piece], 200, 700), null);

  // Lay flat at floor y = 789
  piece.phase = 'resting';
  for (let i = 0; i < piece.nodes.length; i++) {
    piece.nodes[i].x = 180 + i * 12;
    piece.nodes[i].y = 789;
  }

  const hitMid = findLoosePieceHit([piece], 180 + 4 * 12, 784);
  assert.ok(hitMid !== null);
  assert.equal(hitMid.piece.id, 'r1');
  assert.equal(hitMid.nodeIdx, 4);

  // Far away -> miss
  assert.equal(findLoosePieceHit([piece], 600, 400), null);

  // Fading out (already swept) -> must not hit
  piece.fadingOut = true;
  assert.equal(findLoosePieceHit([piece], 180 + 4 * 12, 789), null);
});

test('pickupLoosePiece re-anchors grabbed middle node and re-lands at new X', () => {
  const piece = createLoosePiece('drag1', 'left', 200, 200, false, 148, 10, 0);
  piece.phase = 'resting';
  for (let i = 0; i < piece.nodes.length; i++) {
    piece.nodes[i].x = 160 + i * 10;
    piece.nodes[i].y = 789;
    piece.nodes[i].px = 160 + i * 10;
    piece.nodes[i].py = 789;
  }

  pickupLoosePiece(piece, 480, 520, 4);
  assert.equal(piece.phase, 'carried');
  assert.equal(piece.stickyCursor, false);
  assert.equal(piece.grabNodeIdx, 4);
  assert.equal(piece.nodes[4].x, 480);
  assert.equal(piece.nodes[4].y, 520);

  for (let i = 0; i < 20; i++) {
    stepLoosePiece(piece, 0.02, 520, 480, 1280, 800);
  }
  assert.equal(piece.nodes[4].x, 520);
  assert.equal(piece.nodes[4].y, 480);
  // Both ends drape below the middle held node
  assert.ok(piece.nodes[0].y > piece.nodes[4].y);
  assert.ok(piece.nodes[piece.nodes.length - 1].y > piece.nodes[4].y);

  piece.phase = 'falling';
  let reLanded = false;
  for (let i = 0; i < 200; i++) {
    if (stepLoosePiece(piece, 0.02, 520, 480, 1280, 800)) {
      reLanded = true;
      break;
    }
  }
  assert.equal(reLanded, true);
  assert.ok(Math.abs(piece.landedX - 520) < 90);
});

test('shoveler tinsel zones stay strictly bounded and timers pause during errands', () => {
  assert.equal(getTinselZone(100, 1280), 'left');
  assert.equal(getTinselZone(639, 1280), 'left');
  assert.equal(getTinselZone(640, 1280), 'right');
  assert.equal(getTinselZone(1200, 1280), 'right');

  assert.equal(clampTinselTargetX('left', 900, 1280), 636);
  assert.equal(clampTinselTargetX('left', 5, 1280), 24);
  assert.equal(clampTinselTargetX('right', 100, 1280), 644);
  assert.equal(clampTinselTargetX('right', 1275, 1280), 1256);

  assert.equal(
    shouldPauseShovelerTimer({
      leftHasTinselJob: false,
      rightHasTinselJob: false,
      leftReturningFromTinsel: false,
      rightReturningFromTinsel: false,
      pendingJobsCount: 0,
    }),
    false
  );
  assert.equal(
    shouldPauseShovelerTimer({
      leftHasTinselJob: true,
      rightHasTinselJob: false,
      leftReturningFromTinsel: false,
      rightReturningFromTinsel: false,
      pendingJobsCount: 0,
    }),
    true
  );
  assert.equal(
    shouldPauseShovelerTimer({
      leftHasTinselJob: false,
      rightHasTinselJob: false,
      leftReturningFromTinsel: false,
      rightReturningFromTinsel: true,
      pendingJobsCount: 0,
    }),
    true
  );
  assert.equal(
    shouldPauseShovelerTimer({
      leftHasTinselJob: false,
      rightHasTinselJob: false,
      leftReturningFromTinsel: false,
      rightReturningFromTinsel: false,
      pendingJobsCount: 1,
    }),
    true
  );
});

test('shoveler snatch, relieved, and dumped-on-me lines rotate deterministically', () => {
  const sn0 = getShovelerTinselSnatchLine(0);
  const sn1 = getShovelerTinselSnatchLine(1);
  assert.notEqual(sn0, sn1);
  assert.equal(getShovelerTinselSnatchLine(SHOVELER_TINSEL_SNATCH_LINES.length), sn0);
  assert.ok(SHOVELER_TINSEL_SNATCH_LINES.some((l) => /what/i.test(l)));
  assert.ok(SHOVELER_TINSEL_SNATCH_LINES.some((l) => /come on/i.test(l)));

  const rel0 = getShovelerTinselRelievedLine(0);
  assert.equal(getShovelerTinselRelievedLine(SHOVELER_TINSEL_RELIEVED_LINES.length), rel0);
  assert.ok(SHOVELER_TINSEL_RELIEVED_LINES.some((l) => /ha!/i.test(l)));

  const dump0 = getShovelerTinselDumpedOnMeLine(0);
  assert.notEqual(dump0, getShovelerTinselDumpedOnMeLine(1));
  assert.equal(getShovelerTinselDumpedOnMeLine(SHOVELER_TINSEL_DUMPED_ON_ME_LINES.length), dump0);
});

test('isDragActivelyStretching rejects plain clicks and only allows tearing during active pull', () => {
  assert.equal(isDragActivelyStretching(null), false);
  // Plain click on outer edge without dragging
  assert.equal(
    isDragActivelyStretching({ side: 'left', y: 200, rawDx: -40, hasStretched: false }),
    false
  );
  // Drag started, but below minimum stretch distance
  assert.equal(
    isDragActivelyStretching({
      side: 'left',
      y: 200,
      rawDx: -(TINSEL_STRETCH_TEAR_MIN_PX - 1),
      hasStretched: true,
    }),
    false
  );
  // Active stretch past threshold
  assert.equal(
    isDragActivelyStretching({
      side: 'right',
      y: 200,
      rawDx: TINSEL_STRETCH_TEAR_MIN_PX + 12,
      hasStretched: true,
    }),
    true
  );
});

test('pickNextZoneTinselJobIndex and isTinselBetween route shovelers through all zone pieces in one pass', () => {
  const pending = [{ x: 520 }, { x: 900 }, { x: 240 }, { x: 1100 }];
  // Left shoveler at x=180 picks x=240 (nearest in left zone, ignoring right zone)
  assert.equal(pickNextZoneTinselJobIndex(pending, 'left', 180, 1280), 2);
  // Left shoveler at x=480 picks x=520
  assert.equal(pickNextZoneTinselJobIndex(pending, 'left', 480, 1280), 0);
  // Right shoveler at x=1200 picks x=1100
  assert.equal(pickNextZoneTinselJobIndex(pending, 'right', 1200, 1280), 3);
  // None in right zone when all pending are left
  assert.equal(pickNextZoneTinselJobIndex([{ x: 100 }], 'right', 1000, 1280), -1);

  // On-the-way detection in both travel directions
  assert.equal(isTinselBetween(100, 500, 260), true);
  assert.equal(isTinselBetween(100, 500, 560), false);
  assert.equal(isTinselBetween(1100, 700, 900), true);
  assert.equal(isTinselBetween(1100, 700, 1180), false);
});

test('busy-snow, betrayed, and justice lines rotate deterministically', () => {
  const b0 = getShovelerTinselBusySnowLine(0);
  const b1 = getShovelerTinselBusySnowLine(1);
  assert.notEqual(b0, b1);
  assert.equal(getShovelerTinselBusySnowLine(SHOVELER_TINSEL_BUSY_SNOW_LINES.length), b0);
  assert.ok(SHOVELER_TINSEL_BUSY_SNOW_LINES.some((l) => /snow/i.test(l)));

  const bt0 = getShovelerTinselBetrayedLine(0);
  assert.equal(getShovelerTinselBetrayedLine(SHOVELER_TINSEL_BETRAYED_LINES.length), bt0);
  assert.ok(SHOVELER_TINSEL_BETRAYED_LINES.some((l) => /friends/i.test(l)));

  const j0 = getShovelerTinselJusticeLine(0);
  assert.equal(getShovelerTinselJusticeLine(SHOVELER_TINSEL_JUSTICE_LINES.length), j0);
  assert.ok(SHOVELER_TINSEL_JUSTICE_LINES.some((l) => /justice/i.test(l)));
});

test('recordTinselToss triggers rage-quit on 10th toss within 60s and expires older tosses', () => {
  let timestamps: number[] = [];
  let triggered = false;

  // Record 9 tosses inside 60s window
  for (let i = 0; i < SHOVELER_RAGE_QUIT_TOSS_LIMIT - 1; i++) {
    const res = recordTinselToss(timestamps, 10_000 + i * 2_000);
    timestamps = res.timestamps;
    triggered = res.triggered;
    assert.equal(triggered, false);
  }
  assert.equal(timestamps.length, 9);

  // Wait > 60s so all previous tosses expire — should NOT trigger
  const afterWindow = recordTinselToss(timestamps, 100_000);
  assert.equal(afterWindow.triggered, false);
  assert.equal(afterWindow.timestamps.length, 1);

  // Now push 9 more rapid tosses -> 10th total triggers and resets timestamps
  timestamps = afterWindow.timestamps;
  for (let i = 0; i < SHOVELER_RAGE_QUIT_TOSS_LIMIT - 2; i++) {
    const res = recordTinselToss(timestamps, 101_000 + i * 1_000);
    timestamps = res.timestamps;
    assert.equal(res.triggered, false);
  }
  const tenth = recordTinselToss(timestamps, 110_000);
  assert.equal(tenth.triggered, true);
  assert.equal(tenth.timestamps.length, 0);

  // Timer stays paused while rage-quit cooldown is active
  assert.equal(
    shouldPauseShovelerTimer({
      leftHasTinselJob: false,
      rightHasTinselJob: false,
      leftReturningFromTinsel: false,
      rightReturningFromTinsel: false,
      pendingJobsCount: 0,
      rageQuitCooldownActive: true,
    }),
    true
  );
});

test('loose piece lands flat on a DOM shelf ledge instead of falling through to the floor', () => {
  const shelf: TinselLedge = { id: 'hero-banner', left: 300, right: 900, top: 280 };
  const piece = createLoosePiece('shelf-flat', 'left', 600, 100, false, 148, 10, 0);
  piece.phase = 'falling';

  let landed = false;
  for (let i = 0; i < 240; i++) {
    if (stepLoosePiece(piece, 0.02, 600, 100, 1280, 800, [shelf])) {
      landed = true;
      break;
    }
  }
  assert.equal(landed, true);
  assert.equal(piece.phase, 'resting');
  assert.equal(piece.restingSurface, 'ledge');
  assert.equal(piece.restingLedgeId, 'hero-banner');
  assert.ok(Math.abs(piece.landedY - shelf.top) <= 1);
  assert.ok(piece.nodes.every((nd) => nd.y <= shelf.top + 4));
});

test('loose piece drapes stably over a shelf edge when balanced, but slips off when unbalanced', () => {
  const shelf: TinselLedge = { id: 'search-well', left: 260, right: 600, top: 240 };

  // Balanced: 7 nodes resting across the shelf right edge, 3 nodes hanging off into empty air
  const balanced = createLoosePiece('drape-balanced', 'right', 600, 240, false, 144, 10, 0);
  balanced.phase = 'falling';
  const seg = balanced.segmentLen;
  for (let i = 0; i < balanced.nodes.length; i++) {
    const x = 600 - 6 * seg + i * seg;
    const y = 236;
    balanced.nodes[i].x = x;
    balanced.nodes[i].px = x;
    balanced.nodes[i].y = y;
    balanced.nodes[i].py = y;
  }

  let balancedLanded = false;
  for (let i = 0; i < 260; i++) {
    if (stepLoosePiece(balanced, 0.02, 600, 236, 1280, 800, [shelf])) {
      balancedLanded = true;
      break;
    }
  }
  assert.equal(balancedLanded, true);
  assert.equal(balanced.restingSurface, 'ledge');
  assert.equal(balanced.restingLedgeId, 'search-well');
  const hangingNodes = balanced.nodes.filter((nd) => nd.y > shelf.top + 8);
  assert.ok(hangingNodes.length >= 2, `Expected hanging overhang off edge, got ${hangingNodes.length}`);

  // Unbalanced: only 1 node barely touching shelf edge, 9 nodes hanging over the void -> slips off to floor
  const unbalanced = createLoosePiece('drape-slip', 'right', 600, 240, false, 144, 10, 0);
  unbalanced.phase = 'falling';
  for (let i = 0; i < unbalanced.nodes.length; i++) {
    const x = 594 + i * seg * 0.4;
    const y = i === 0 ? 238 : 238 + i * seg * 0.9;
    unbalanced.nodes[i].x = x;
    unbalanced.nodes[i].px = x;
    unbalanced.nodes[i].y = y;
    unbalanced.nodes[i].py = y;
  }

  let slipLanded = false;
  for (let i = 0; i < 360; i++) {
    if (stepLoosePiece(unbalanced, 0.02, 600, 238, 1280, 800, [shelf])) {
      slipLanded = true;
      break;
    }
  }
  assert.equal(slipLanded, true);
  assert.equal(unbalanced.restingSurface, 'floor');
  assert.equal(unbalanced.restingLedgeId, null);
  assert.ok(unbalanced.landedY >= 780);
});

test('carried piece pulled downward below a shelf passes cleanly without getting snagged', () => {
  const shelf: TinselLedge = { id: 'portal-top', left: 200, right: 1000, top: 200 };
  const piece = createLoosePiece('carry-pass', 'left', 500, 180, false, 148, 10, 0);
  assert.equal(piece.phase, 'carried');

  // Pull cursor rapidly down below shelf.top + 26
  for (let i = 0; i < 40; i++) {
    const cursorY = 180 + i * 6;
    stepLoosePiece(piece, 0.02, 500, cursorY, 1280, 800, [shelf]);
  }
  assert.ok(piece.nodes[0].y > 380);
  assert.ok(
    piece.nodes.every((nd) => nd.y > shelf.top + 20),
    'Expected entire dragged ribbon to pass cleanly below the shelf'
  );
});

test('stepPeeledTail obeys smooth dt-scaled maximum peeling speed', () => {
  const tail = createPeeledTail('upper', 400);
  const dt = 0.016;
  const res = stepPeeledTail(tail, 900, dt, { x: -250, y: 800 });
  assert.equal(res.peeledMore, true);
  assert.ok(
    tail.peeledLength <= TINSEL_PEEL_MAX_SPEED_PX_PER_SEC * dt + 0.05,
    `Expected gradual peel <= ${TINSEL_PEEL_MAX_SPEED_PX_PER_SEC * dt}, got ${tail.peeledLength}`
  );
});

test('shelf-resting piece stays pinned to its ledge when scrolled above top or below floorY', () => {
  const shelf: TinselLedge = { id: 'hero-banner', left: 300, right: 900, top: 280 };
  const piece = createLoosePiece('shelf-scroll', 'left', 600, 140, false, 148, 10, 0);
  piece.phase = 'falling';

  for (let i = 0; i < 240; i++) {
    if (stepLoosePiece(piece, 0.02, 600, 140, 1280, 800, [shelf])) break;
  }
  assert.equal(piece.phase, 'resting');
  assert.equal(piece.restingSurface, 'ledge');
  assert.equal(piece.restingLedgeId, 'hero-banner');

  // Reset restAgeSeconds < 0.75 to exercise the active settling branch while scrolling offscreen
  piece.restAgeSeconds = 0.1;

  // Scroll shelf above the top of viewport (top = -120)
  const dyUp = -120 - shelf.top;
  shelf.top = -120;
  for (const nd of piece.nodes) {
    nd.y += dyUp;
    nd.py += dyUp;
  }
  stepLoosePiece(piece, 0.016, 600, 140, 1280, 800, [shelf]);
  assert.ok(
    piece.nodes.filter((nd) => Math.abs(nd.y - -120) <= 1).length >= 5 &&
      piece.nodes.every((nd) => nd.y <= -120 + 30 && nd.y >= -155),
    `Expected shelf piece scrolled above top to stay on top=-120, got ${piece.nodes.map((n) => n.y.toFixed(1)).join(',')}`
  );

  // Scroll shelf below viewport floor (top = 920 > floorY=789)
  const dyDown = 920 - shelf.top;
  shelf.top = 920;
  for (const nd of piece.nodes) {
    nd.y += dyDown;
    nd.py += dyDown;
  }
  stepLoosePiece(piece, 0.016, 600, 140, 1280, 800, [shelf]);
  assert.ok(
    piece.nodes.filter((nd) => Math.abs(nd.y - 920) <= 1).length >= 5 &&
      piece.nodes.every((nd) => nd.y <= 920 + 30 && nd.y >= 885),
    `Expected shelf piece scrolled below floorY to stay on top=920, got ${piece.nodes.map((n) => n.y.toFixed(1)).join(',')}`
  );
});

test('loose piece slips off shelf when >60% hangs over edge, even if already resting', () => {
  const shelf: TinselLedge = { id: 'search-well', left: 260, right: 600, top: 240 };

  // 1) Falling with 70% (7/10 nodes) overhanging off the right edge -> must slide off to floor
  const heavyOverhang = createLoosePiece('overhang-70', 'right', 600, 240, false, 144, 10, 0);
  heavyOverhang.phase = 'falling';
  const seg = heavyOverhang.segmentLen;
  for (let i = 0; i < heavyOverhang.nodes.length; i++) {
    // Nodes 0..2 on shelf (30%), nodes 3..9 past shelf right edge (70%)
    const x = i <= 2 ? 600 - (2 - i) * seg : 604 + (i - 3) * seg * 0.2;
    const y = i <= 2 ? 239 : 244 + (i - 3) * seg * 0.9;
    heavyOverhang.nodes[i].x = x;
    heavyOverhang.nodes[i].px = x;
    heavyOverhang.nodes[i].y = y;
    heavyOverhang.nodes[i].py = y;
  }

  let heavyLanded = false;
  for (let i = 0; i < 360; i++) {
    if (stepLoosePiece(heavyOverhang, 0.02, 600, 239, 1280, 800, [shelf])) {
      heavyLanded = true;
      break;
    }
  }
  assert.equal(heavyLanded, true);
  assert.equal(heavyOverhang.restingSurface, 'floor');
  assert.equal(heavyOverhang.restingLedgeId, null);

  // 2) Already-resting piece on shelf with >60% overhang wakes up and slips off to floor
  const wokenPiece = createLoosePiece('overhang-wake', 'right', 600, 240, false, 144, 10, 0);
  wokenPiece.phase = 'resting';
  wokenPiece.restingSurface = 'ledge';
  wokenPiece.restingLedgeId = 'search-well';
  wokenPiece.restAgeSeconds = 1.2;
  for (let i = 0; i < wokenPiece.nodes.length; i++) {
    const x = i <= 2 ? 598 - (2 - i) * seg : 605 + (i - 3) * seg * 0.15;
    const y = i <= 2 ? 240 : 246 + (i - 3) * seg * 0.9;
    wokenPiece.nodes[i].x = x;
    wokenPiece.nodes[i].px = x;
    wokenPiece.nodes[i].y = y;
    wokenPiece.nodes[i].py = y;
  }

  // First step must immediately wake it back into falling
  stepLoosePiece(wokenPiece, 0.02, 600, 240, 1280, 800, [shelf]);
  assert.equal(wokenPiece.phase, 'falling');
  assert.equal(wokenPiece.restingSurface, null);

  let wokenLanded = false;
  for (let i = 0; i < 360; i++) {
    if (stepLoosePiece(wokenPiece, 0.02, 600, 240, 1280, 800, [shelf])) {
      wokenLanded = true;
      break;
    }
  }
  assert.equal(wokenLanded, true);
  assert.equal(wokenPiece.restingSurface, 'floor');
  assert.equal(wokenPiece.restingLedgeId, null);

  // 3) Balanced 60% overhang (40% / 4 nodes squarely on shelf, 60% / 6 nodes hanging) holds cleanly
  const balanced60 = createLoosePiece('overhang-60-hold', 'right', 600, 240, false, 144, 10, 0);
  balanced60.phase = 'falling';
  for (let i = 0; i < balanced60.nodes.length; i++) {
    const x = i <= 3 ? 592 - (3 - i) * seg : 606 + (i - 4) * seg * 0.15;
    const y = i <= 3 ? 239 : 245 + (i - 4) * seg * 0.9;
    balanced60.nodes[i].x = x;
    balanced60.nodes[i].px = x;
    balanced60.nodes[i].y = y;
    balanced60.nodes[i].py = y;
  }
  let holdLanded = false;
  for (let i = 0; i < 200; i++) {
    if (stepLoosePiece(balanced60, 0.02, 600, 239, 1280, 800, [shelf])) {
      holdLanded = true;
      break;
    }
  }
  assert.equal(holdLanded, true);
  assert.equal(balanced60.restingSurface, 'ledge');
  assert.equal(balanced60.restingLedgeId, 'search-well');
});

test('shelf tinsel spreads smoothly across full ledge width and preserves proportions on resize', () => {
  const shelf: TinselLedge = { id: 'search-well', left: 200, right: 800, top: 240 };
  const piece = createLoosePiece('shelf-root', 'left', 460, 240, false, 120, 10, 0);
  piece.phase = 'resting';
  piece.restingSurface = 'ledge';
  piece.restingLedgeId = 'search-well';
  for (let i = 0; i < piece.nodes.length; i++) {
    piece.nodes[i].x = 460 + i * 12;
    piece.nodes[i].y = 240;
  }

  const strip = createShelfTinselFromPiece(piece, shelf);
  assert.equal(strip.ledgeId, 'search-well');
  assert.equal(strip.sourceSide, 'left');
  assert.equal(strip.width, 600);
  assert.equal(strip.spreading, true);
  assert.ok(strip.gluedLeft > 200 && strip.gluedRight < 420);

  // Partial spread advances monotonically toward [0, width]
  const midActive = stepShelfTinselSpread(strip, TINSEL_SHELF_SPREAD_SECONDS * 0.4);
  assert.equal(midActive, true);
  assert.ok(strip.gluedLeft < 260);
  assert.ok(strip.gluedRight > 368);

  // Complete spread cleanly
  for (let i = 0; i < 40; i++) {
    stepShelfTinselSpread(strip, 0.03);
  }
  assert.equal(strip.spreading, false);
  assert.equal(strip.gluedLeft, 0);
  assert.equal(strip.gluedRight, 600);

  // Proportional resize preserves relative anchors
  strip.leftTail = createShelfPeeledTail('left', strip.width, 150);
  stepShelfTinselSpread(strip, 0.016);
  resizeShelfTinsel(strip, 900);
  assert.equal(strip.width, 900);
  assert.ok(Math.abs((strip.leftTail?.anchorOffset ?? 0) - 225) < 1);
});

test('shelf tinsel peels progressively from left and right edges and detaches at small glued span', () => {
  const width = 420;
  const leftTail = createShelfPeeledTail('left', width, 0);
  let leftDetached = false;
  for (let i = 0; i < 160; i++) {
    const res = stepShelfPeeledTail(leftTail, width, width, 0.02, {
      x: 60 + i * 12,
      y: 120,
    });
    if (res.detachedNow) {
      leftDetached = true;
      break;
    }
  }
  assert.equal(leftDetached, true);
  assert.ok(width - leftTail.anchorOffset <= TINSEL_SHELF_DETACH_SPAN_PX + 0.5);

  // Right-edge seam peel (grabNodeIdx = 1) peels smoothly inside shelf width and respects left boundary
  const rightTail = createShelfPeeledTail('right', width, width);
  const partialLeftBoundary = 180;
  let rightDetached = false;
  for (let i = 0; i < 160; i++) {
    const res = stepShelfPeeledTail(
      rightTail,
      width,
      partialLeftBoundary,
      0.02,
      {
        x: Math.max(0, width - 60 - i * 8),
        y: 90,
      },
      1
    );
    if (res.detachedNow) {
      rightDetached = true;
      break;
    }
  }
  assert.equal(rightDetached, true);
  assert.ok(rightTail.anchorOffset - partialLeftBoundary <= TINSEL_SHELF_DETACH_SPAN_PX + 0.5);
});

test('shelf tinsel simple pull deflection is 3x smaller than standard side tinsel pull', () => {
  const sideChain = createTinselChain(600);
  const shelfChain = createTinselChain(600);
  for (let i = 0; i < 45; i++) {
    stepTinselChain(sideChain, 0.016, { y: 300, rawDx: 120 });
    stepTinselChain(shelfChain, 0.016, {
      y: 300,
      rawDx: 120,
      maxPull: TINSEL_SHELF_MAX_PULL_PX,
    });
  }
  const sideDx = sampleChainOffset(sideChain, 300);
  const shelfDx = sampleChainOffset(shelfChain, 300);
  assert.ok(shelfDx > 0 && shelfDx <= TINSEL_SHELF_MAX_PULL_PX + 0.5);
  assert.ok(
    Math.abs(shelfDx * 3 - sideDx) < 1.5,
    `Expected shelf stretch (~${(sideDx / 3).toFixed(2)}) to be 1/3 of side stretch (${sideDx.toFixed(2)}), got ${shelfDx.toFixed(2)}`
  );
});




