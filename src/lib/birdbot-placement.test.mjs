import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUBBLE_RANK,
  GRID_CLEARANCE,
  LANDING_CLEARANCE,
  MINI_LAUNCHER_SIZES,
  PERCH_GRACE_PX,
  PERCH_SCALES,
  findMiniLauncher,
  findPerch,
  homePoint,
  isLandingClear,
  isTolerablePerch,
  nearestClearPoint,
  perchPointsFrom,
  rectsOverlap,
  shouldReplaceBubble,
} from './birdbot-placement.mjs';

const VIEWPORT = { viewportWidth: 1280, viewportHeight: 800, birdSize: 96 };
const MARGINS = { horizontal: 16, top: 124, bottom: 108 };

/** How many pixels of the bird box are covered by the given rectangles. */
function overlapArea(point, size, rects) {
  return rects.reduce((area, rect) => {
    const width = Math.max(0, Math.min(point.x + size, rect.right) - Math.max(point.x, rect.left));
    const height = Math.max(0, Math.min(point.y + size, rect.bottom) - Math.max(point.y, rect.top));
    return area + width * height;
  }, 0);
}

test('a landing keeps a wider berth around controls than around content', () => {
  const bird = 96;
  const control = { left: 0, top: 0, right: 400, bottom: 200 };
  const content = { left: 0, top: 300, right: 400, bottom: 500 };
  assert.equal(isLandingClear({ x: 600, y: 400 }, bird, [control], [content]), true);
  // A 10px gap to a button is not enough...
  assert.equal(isLandingClear({ x: 410, y: 0 }, bird, [control], []), false);
  assert.equal(isLandingClear({ x: 412, y: 0 }, bird, [control], []), true);
  // ...but the same gap beside a product card is legal.
  assert.equal(isLandingClear({ x: 406, y: 300 }, bird, [], [content]), true);
  assert.equal(isLandingClear({ x: 405, y: 300 }, bird, [], [content]), false);
  assert.ok(LANDING_CLEARANCE.control > LANDING_CLEARANCE.content);
});

test('the bird may not come to rest on a product card', () => {
  const card = { left: 200, top: 200, right: 500, bottom: 500 };
  assert.equal(rectsOverlap({ x: 300, y: 300 }, 96, [card]), true);
  assert.equal(isLandingClear({ x: 300, y: 300 }, 96, [], [card]), false);
  // A card that has scrolled completely out of view no longer blocks anything.
  assert.equal(isLandingClear({ x: 300, y: 300 }, 96, [], []), true);
});

test('clear-point search leaves a blocked product area for an empty gutter', () => {
  const card = { left: 200, top: 200, right: 900, bottom: 600 };
  const point = nearestClearPoint({ x: 320, y: 320 }, {
    ...VIEWPORT,
    margins: MARGINS,
    contentRects: [card],
  });
  assert.ok(point, 'a dense page must still yield a clear point');
  assert.equal(isLandingClear(point, VIEWPORT.birdSize, [], [card]), true);
  assert.ok(point.x >= MARGINS.horizontal);
  assert.ok(point.x + VIEWPORT.birdSize <= VIEWPORT.viewportWidth - MARGINS.horizontal);
  assert.ok(point.y >= MARGINS.top);
  assert.ok(point.y + VIEWPORT.birdSize <= VIEWPORT.viewportHeight - MARGINS.bottom);
});

test('clear-point search stays inside one grid step of the request when the page is open', () => {
  const requested = { x: 300, y: 300 };
  const point = nearestClearPoint(requested, { ...VIEWPORT, margins: MARGINS });
  const step = Math.max(44, VIEWPORT.birdSize * 0.8);
  assert.ok(Math.abs(point.x - requested.x) <= step);
  assert.ok(Math.abs(point.y - requested.y) <= step);
});

test('vertical drift is weighted so a clear spot beside the request wins over a distant lane', () => {
  // A tiny 240x300 page with only two free grid points: A above the request and
  // B diagonally beside it. A is closer in raw pixels, B is closer once the
  // documented 2.5x vertical weight is applied. The content rects below cover
  // every other grid point.
  const viewport = {
    viewportWidth: 240,
    viewportHeight: 300,
    birdSize: 40,
    margins: { horizontal: 10, top: 50, bottom: 40 },
  };
  const contentRects = [
    { left: 0, top: 0, right: 240, bottom: 92 },
    { left: 0, top: 94, right: 100, bottom: 135 },
    { left: 0, top: 130, right: 94, bottom: 300 },
    { left: 200, top: 85, right: 240, bottom: 300 },
    { left: 150, top: 140, right: 160, bottom: 300 },
    { left: 90, top: 181, right: 160, bottom: 300 },
  ];
  const request = { x: 142, y: 128 };
  const above = { x: 142, y: 94 };
  const beside = { x: 98, y: 138 };
  // A is closer in raw pixels...
  assert.ok(Math.hypot(above.x - request.x, above.y - request.y) < Math.hypot(beside.x - request.x, beside.y - request.y));
  const point = nearestClearPoint(request, { ...viewport, contentRects });
  // ...but the vertical weight makes the beside spot the calmer choice.
  assert.deepEqual(point, beside);
  // The grid fallback uses its own tighter margins, so it is checked against them.
  assert.equal(rectsOverlap(beside, viewport.birdSize, contentRects, GRID_CLEARANCE.content), false);
});

test('a fully packed page still keeps the bird off controls, not just off cards', () => {
  const wall = { left: 0, top: 0, right: 1280, bottom: 800 };
  const widget = { left: 200, top: 200, right: 900, bottom: 600 };
  const point = nearestClearPoint({ x: 500, y: 400 }, {
    ...VIEWPORT,
    margins: MARGINS,
    controlRects: [widget],
    contentRects: [wall],
  });
  assert.ok(point, 'the documented fallback still returns a perch');
  assert.equal(rectsOverlap(point, VIEWPORT.birdSize, [widget], GRID_CLEARANCE.control), false);
});

test('home sits in the bottom-right corner when nothing is there', () => {
  assert.deepEqual(homePoint({ ...VIEWPORT, margins: MARGINS }), {
    x: 1280 - 96 - 18,
    y: 800 - 96 - 112,
  });
});

test('home climbs the right edge before it slides along the bottom', () => {
  const widget = { left: 1100, top: 520, right: 1280, bottom: 800 };
  const point = homePoint({ ...VIEWPORT, margins: MARGINS, controlRects: [widget] });
  assert.equal(point.x, 1280 - 96 - 18, 'the upgraded home stays on the right edge');
  assert.ok(point.y < 800 - 96 - 112, 'the blocked corner forces the bird upward');
  assert.equal(isLandingClear(point, 96, [widget], []), true);
});

test('home slides along the bottom edge when the whole right column is taken', () => {
  const dock = { left: 1100, top: 0, right: 1280, bottom: 800 };
  const point = homePoint({ ...VIEWPORT, margins: MARGINS, controlRects: [dock] });
  assert.equal(point.y, 800 - 96 - 112, 'the upgraded home stays on the bottom edge');
  assert.ok(point.x < 1280 - 96 - 18);
  assert.equal(isLandingClear(point, 96, [dock], []), true);
});

test('a page with no free pixel falls back to the documented home corner', () => {
  const wall = { left: 0, top: 0, right: 1280, bottom: 800 };
  const point = homePoint({ ...VIEWPORT, margins: MARGINS, contentRects: [wall] });
  assert.deepEqual(point, { x: 1280 - 96 - 18, y: 800 - 96 - 112 });
});

test('768x1024 shop wall: the old home fallback parks the full shell on a card', () => {
  // The reported tablet case: product cards cover the whole grid area, so no
  // edge scan finds a full-size perch. This asserts the regression fixture
  // really reproduces the bug before the pose-shrinking fix is exercised.
  const viewport = {
    viewportWidth: 768,
    viewportHeight: 1024,
    birdSize: 96,
    margins: { horizontal: 16, top: 124, bottom: 108 },
  };
  const contentRects = [{ left: 16, top: 132, right: 752, bottom: 1010 }];
  const controlRects = [
    { left: 0, top: 0, right: 768, bottom: 96 },
    { left: 0, top: 992, right: 768, bottom: 1024 },
  ];
  const fullHome = homePoint({ ...viewport, controlRects, contentRects });
  assert.equal(
    isLandingClear(fullHome, 96, controlRects, contentRects),
    false,
    'the fixture must reproduce the card overlap at full size',
  );

  const perch = findPerch({ ...viewport, controlRects, contentRects });
  // Every pose overlaps the card block, so the bird hides. It must never be
  // drawn on the catalogue, not even in the smallest pose.
  assert.equal(perch.hidden, true);
  assert.equal(perch.scale, PERCH_SCALES[PERCH_SCALES.length - 1]);
  assert.equal(perch.birdSize, 48);
  // The old fallback really did overlap: this fixture still reproduces it.
  assert.ok(overlapArea(fullHome, 96, contentRects) > 0);
});

test('a packed page hides the bird instead of resting on a card', () => {
  // Every pixel is catalogue content and a WhatsApp-style widget covers the
  // home corner. No pose is legal, so the shell must be hidden.
  const viewport = {
    viewportWidth: 768,
    viewportHeight: 1024,
    birdSize: 96,
    margins: { horizontal: 16, top: 124, bottom: 108 },
  };
  const contentRects = [{ left: 0, top: 0, right: 768, bottom: 1024 }];
  const controlRects = [{ left: 640, top: 880, right: 752, bottom: 992 }];
  const perch = findPerch({ ...viewport, controlRects, contentRects });
  assert.equal(perch.hidden, true);
  assert.equal(perch.scale, PERCH_SCALES[PERCH_SCALES.length - 1]);
});

test('432px: the bird never perches on a product card', () => {
  // Measured mobile catalogue: two card columns with a 14px gutter, cards
  // starting at y=404, and a floating WhatsApp control in the right gutter.
  const contentRects = [
    { left: 20, top: 404, right: 201, bottom: 823 },
    { left: 215, top: 404, right: 415, bottom: 823 },
  ];
  const controlRects = [{ left: 352, top: 700, right: 424, bottom: 760 }];
  const perch = findPerch({
    viewportWidth: 432,
    viewportHeight: 523,
    birdSize: 84,
    margins: { horizontal: 16, top: 112, bottom: 108 },
    controlRects,
    contentRects,
    corner: 'bottom-left',
  });
  assert.equal(perch.hidden, false, 'the free band above the cards is a legal perch');
  assert.equal(rectsOverlap(perch.point, perch.birdSize, contentRects, 0), false);
  assert.equal(rectsOverlap(perch.point, perch.birdSize, controlRects, 0), false);
  assert.ok(perch.point.y + perch.birdSize <= 404, 'and it sits fully above the card top');
});

test('432px packed catalogue: hidden, never overlapping', () => {
  const contentRects = [
    { left: 0, top: 0, right: 216, bottom: 523 },
    { left: 216, top: 0, right: 432, bottom: 523 },
  ];
  const perch = findPerch({
    viewportWidth: 432,
    viewportHeight: 523,
    birdSize: 84,
    margins: { horizontal: 16, top: 112, bottom: 108 },
    contentRects,
    corner: 'bottom-left',
  });
  assert.equal(perch.hidden, true);
  assert.equal(perch.birdSize, Math.round(84 * PERCH_SCALES[PERCH_SCALES.length - 1]));
});

test('768x1024 catalogue keeps a legal, card-free perch', () => {
  const contentRects = [{ left: 0, top: 132, right: 768, bottom: 700 }];
  const controlRects = [
    { left: 0, top: 0, right: 768, bottom: 96 },
    { left: 0, top: 992, right: 768, bottom: 1024 },
    { left: 664, top: 872, right: 752, bottom: 960 },
  ];
  const perch = findPerch({
    viewportWidth: 768,
    viewportHeight: 1024,
    birdSize: 96,
    margins: { horizontal: 16, top: 124, bottom: 108 },
    controlRects,
    contentRects,
  });
  assert.equal(perch.hidden, false);
  assert.equal(rectsOverlap(perch.point, perch.birdSize, contentRects, 0), false);
  assert.equal(rectsOverlap(perch.point, perch.birdSize, controlRects, 0), false);
  assert.ok(perch.point.y > 700, 'below the catalogue block');
});

test('768x1024 packed catalogue hides rather than covering a card', () => {
  const contentRects = [{ left: 0, top: 120, right: 768, bottom: 1016 }];
  const perch = findPerch({
    viewportWidth: 768,
    viewportHeight: 1024,
    birdSize: 96,
    margins: { horizontal: 16, top: 124, bottom: 108 },
    contentRects,
  });
  assert.equal(perch.hidden, true);
});

test('a smaller pose perches legally in a lane the full shell cannot use', () => {
  // Cards leave a 100px lane: too short for the 96px shell plus clearance,
  // but the 69px pose fits, so the bird rests legally instead of shrinking in
  // place over a card.
  const viewport = {
    viewportWidth: 768,
    viewportHeight: 1024,
    birdSize: 96,
    margins: { horizontal: 16, top: 124, bottom: 108 },
  };
  const contentRects = [
    { left: 16, top: 124, right: 752, bottom: 620 },
    { left: 16, top: 720, right: 752, bottom: 1010 },
  ];
  const perch = findPerch({ ...viewport, contentRects });
  assert.ok(perch.scale < 1, `expected a reduced pose, got ${perch.scale}`);
  assert.equal(isLandingClear(perch.point, perch.birdSize, [], contentRects), true);
  assert.ok(perch.point.y > 620, 'the pose must sit below the upper card row');
  assert.ok(perch.point.y + perch.birdSize < 720, 'and above the lower card row');
});

test('an open page keeps the full-size home corner', () => {
  const perch = findPerch({ ...VIEWPORT, margins: MARGINS });
  assert.equal(perch.scale, 1);
  assert.deepEqual(perch.point, { x: 1280 - 96 - 18, y: 800 - 96 - 112 });
});

test('the home corner mirrors for RTL and respects safe-area insets', () => {
  const rtl = homePoint({ ...VIEWPORT, margins: MARGINS, corner: 'bottom-left' });
  assert.deepEqual(rtl, { x: 18, y: 800 - 96 - 112 });
  const inset = homePoint({
    ...VIEWPORT,
    margins: MARGINS,
    insets: { right: 20, bottom: 24 },
  });
  assert.deepEqual(inset, { x: 1280 - 96 - 18 - 20, y: 800 - 96 - 112 - 24 });
});

test('a page-declared perch is preferred over the home corner', () => {
  const perchRect = { left: 200, top: 500, right: 520, bottom: 720 };
  const [point] = perchPointsFrom([perchRect], 96);
  assert.deepEqual(point, { x: 520 - 96 - 10, y: 720 - 96 - 10 });
  // The safe bottom margin wins over the perch's own padding.
  assert.deepEqual(homePoint({ ...VIEWPORT, margins: MARGINS, preferred: [point] }), {
    x: 520 - 96 - 10,
    y: 800 - 96 - 108,
  });
  // RTL perches hug their left edge instead.
  const [rtlPoint] = perchPointsFrom([perchRect], 96, 'bottom-left');
  assert.deepEqual(rtlPoint, { x: 210, y: 720 - 96 - 10 });
  // A perch smaller than the bird is only a hint and is ignored.
  assert.deepEqual(perchPointsFrom([{ left: 0, top: 0, right: 20, bottom: 20 }], 96), []);
});

test("a perch tolerates the shell's transparent padding but never a control", () => {
  const point = { x: 100, y: 400 };
  assert.equal(PERCH_GRACE_PX, 18);
  // Content starting 17px inside the visual shell (96px) only grazes the pad.
  assert.equal(isTolerablePerch(point, 96, [], [
    { left: 179, top: 200, right: 400, bottom: 600 },
  ]), true);
  // One pixel deeper is a real overlap and must move the bird.
  assert.equal(isTolerablePerch(point, 96, [], [
    { left: 170, top: 200, right: 400, bottom: 600 },
  ]), false);
  // The same graze on a control is never forgiven.
  assert.equal(isTolerablePerch(point, 96, [
    { left: 179, top: 200, right: 400, bottom: 600 },
  ], []), false);
});

test('bubble ranks let rewards outrank greetings without flicker', () => {
  const live = { now: 1000, until: 3000 };
  // A live greeting swallows chatter...
  assert.equal(shouldReplaceBubble({
    ...live, rank: BUBBLE_RANK.chatter, currentRank: BUBBLE_RANK.greeting,
  }), false);
  // ...while a reward or a fresh greeting may replace it.
  assert.equal(shouldReplaceBubble({
    ...live, rank: BUBBLE_RANK.greeting, currentRank: BUBBLE_RANK.chatter,
  }), true);
  assert.equal(shouldReplaceBubble({
    ...live, rank: BUBBLE_RANK.greeting, currentRank: BUBBLE_RANK.greeting,
  }), true);
  // Once the current bubble expires, even chatter may take over.
  assert.equal(shouldReplaceBubble({
    now: 3000, until: 3000, rank: BUBBLE_RANK.chatter, currentRank: BUBBLE_RANK.greeting,
  }), true);
  // With nothing showing, the first line always lands.
  assert.equal(shouldReplaceBubble({}), true);
  assert.equal(shouldReplaceBubble({ now: 5, until: 0, rank: 0, currentRank: 9 }), true);
});

test('432px: the hidden bird leaves the chat chip a legal gutter', () => {
  // Two catalogue rows with a 44px seam between them. That is too short for the
  // smallest bird pose plus its clearance, so the bird hides; the chip is the
  // only way into the chat and must still land somewhere legal.
  const contentRects = [
    { left: 16, top: 120, right: 416, bottom: 280 },
    { left: 16, top: 324, right: 416, bottom: 520 },
  ];
  const controlRects = [{ left: 0, top: 0, right: 432, bottom: 96 }];
  const options = {
    viewportWidth: 432,
    viewportHeight: 523,
    margins: { horizontal: 16, top: 112, bottom: 108 },
    controlRects,
    contentRects,
    corner: 'bottom-left',
  };
  assert.equal(findPerch({ ...options, birdSize: 84 }).hidden, true);

  const chip = findMiniLauncher(options);
  assert.ok(chip, 'the chip must keep the chat reachable while the bird is hidden');
  assert.ok(chip.size <= MINI_LAUNCHER_SIZES[0], `unexpected chip size ${chip.size}`);
  assert.equal(rectsOverlap(chip.point, chip.size, contentRects, 0), false);
  assert.equal(rectsOverlap(chip.point, chip.size, controlRects, 0), false);
  assert.ok(chip.point.y >= 280 && chip.point.y + chip.size <= 324, 'the chip sits inside the seam');
});

test('432px packed catalogue: the chip is withheld rather than covering a card', () => {
  // Nothing is free, so no size is legal. The caller docks the control instead
  // of drawing it over the catalogue.
  const contentRects = [{ left: 0, top: 0, right: 432, bottom: 523 }];
  const chip = findMiniLauncher({
    viewportWidth: 432,
    viewportHeight: 523,
    margins: { horizontal: 16, top: 112, bottom: 108 },
    contentRects,
  });
  assert.equal(chip, null);
});

test('the chat chip shrinks through its poses instead of overlapping', () => {
  const contentRects = [
    { left: 0, top: 100, right: 432, bottom: 280 },
    { left: 0, top: 324, right: 432, bottom: 523 },
  ];
  const options = {
    viewportWidth: 432,
    viewportHeight: 523,
    margins: { horizontal: 16, top: 112, bottom: 108 },
    contentRects,
  };
  const chip = findMiniLauncher(options);
  assert.ok(chip);
  // The largest pose that genuinely fits wins, and it fits legally: 40px plus
  // the 12px control berth does not fit the 44px seam, the 32px pose does.
  assert.equal(chip.size, MINI_LAUNCHER_SIZES[1]);
  assert.ok(chip.size < MINI_LAUNCHER_SIZES[0], 'the chip must shrink before it gives up');
  assert.equal(rectsOverlap(chip.point, chip.size, contentRects, 0), false);
});
