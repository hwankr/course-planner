import assert from 'node:assert/strict';
import test from 'node:test';

async function loadPlacement() {
  try {
    return await import('../src/components/ui/tooltipPosition');
  } catch (error) {
    assert.fail(`tooltip placement is unavailable: ${String(error)}`);
  }
}

const viewport = { width: 1440, height: 900 };
const bubble = { width: 200, height: 52 };

test('tooltip sits above the anchor, horizontally centered, 6px away', async () => {
  const { placeTooltip, TOOLTIP_GAP } = await loadPlacement();
  const anchor = { top: 400, left: 600, width: 120, height: 48 };

  const placement = placeTooltip(anchor, bubble, viewport);

  assert.equal(placement.side, 'top');
  assert.equal(TOOLTIP_GAP, 6);
  assert.equal(placement.top + bubble.height, anchor.top - 6);
  assert.equal(placement.left + bubble.width / 2, anchor.left + anchor.width / 2);
});

test('tooltip is pushed inside the left and right edges with an 8px margin', async () => {
  const { placeTooltip, TOOLTIP_EDGE } = await loadPlacement();
  assert.equal(TOOLTIP_EDGE, 8);

  const leftEdge = placeTooltip({ top: 400, left: 2, width: 60, height: 48 }, bubble, viewport);
  assert.equal(leftEdge.left, 8);

  const rightEdge = placeTooltip({ top: 400, left: 1400, width: 38, height: 48 }, bubble, viewport);
  assert.equal(rightEdge.left, viewport.width - 8 - bubble.width);
  assert.ok(rightEdge.left + bubble.width <= viewport.width - 8);
});

test('tooltip flips below the anchor when there is no room above', async () => {
  const { placeTooltip } = await loadPlacement();
  const anchor = { top: 20, left: 600, width: 120, height: 48 };

  const placement = placeTooltip(anchor, bubble, viewport);

  assert.equal(placement.side, 'bottom');
  assert.equal(placement.top, anchor.top + anchor.height + 6);
});

test('tooltip stays above when the anchor is near the bottom of the screen', async () => {
  const { placeTooltip } = await loadPlacement();
  const anchor = { top: 840, left: 600, width: 120, height: 48 };

  const placement = placeTooltip(anchor, bubble, viewport);

  assert.equal(placement.side, 'top');
  assert.ok(placement.top + bubble.height <= viewport.height - 8);
});

test('when neither side fits, tooltip takes the roomier side and stays inside the viewport', async () => {
  const { placeTooltip } = await loadPlacement();
  const short = { width: 768, height: 120 };
  const tall = { width: 240, height: 80 };

  const nearTop = placeTooltip({ top: 30, left: 300, width: 120, height: 48 }, tall, short);
  assert.equal(nearTop.side, 'bottom');
  assert.ok(nearTop.top >= 8);
  assert.ok(nearTop.top + tall.height <= short.height - 8 || nearTop.top === 8);

  const nearBottom = placeTooltip({ top: 60, left: 300, width: 120, height: 48 }, tall, short);
  assert.equal(nearBottom.side, 'top');
  assert.ok(nearBottom.top >= 8);
});

test('tooltip on a narrow phone screen stays within the 8px margins', async () => {
  const { placeTooltip } = await loadPlacement();
  const phone = { width: 390, height: 844 };
  const wide = { width: 280, height: 70 };

  for (const left of [0, 16, 120, 200, 330]) {
    const placement = placeTooltip({ top: 400, left, width: 60, height: 56 }, wide, phone);
    assert.ok(placement.left >= 8, `left ${placement.left} for anchor ${left}`);
    assert.ok(placement.left + wide.width <= phone.width - 8, `right edge for anchor ${left}`);
  }
});

test('a bubble wider than the viewport pins to the left margin instead of a negative position', async () => {
  const { placeTooltip } = await loadPlacement();
  const placement = placeTooltip({ top: 200, left: 100, width: 60, height: 48 }, { width: 400, height: 50 }, { width: 300, height: 600 });
  assert.equal(placement.left, 8);
});

test('an anchor partly above the viewport puts the tooltip below it', async () => {
  const { placeTooltip } = await loadPlacement();
  const placement = placeTooltip({ top: -20, left: 600, width: 120, height: 48 }, bubble, viewport);
  assert.equal(placement.side, 'bottom');
  assert.equal(placement.top, -20 + 48 + 6);
});
