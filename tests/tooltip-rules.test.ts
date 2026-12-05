import assert from 'node:assert/strict';
import test from 'node:test';

import {
  initialTooltipState,
  isTooltipWaiting,
  TOOLTIP_RULES,
  tooltipReducer,
  visibleTooltip,
  type TooltipAction,
  type TooltipRuleEvent,
  type TooltipState,
} from '../src/components/ui/tooltipRules';

const run = (state: TooltipState, ...actions: TooltipAction[]) => actions.reduce(tooltipReducer, state);
const input = (event: TooltipRuleEvent, focusInside = false): TooltipAction => ({ type: 'input', event, focusInside });
const mouseMove: TooltipAction = { type: 'mouse-inside', buttons: 0 };

const idle = initialTooltipState();
const pending = run(idle, mouseMove);
const hover = run(pending, { type: 'hover-ready' });
const focus = run(idle, { type: 'focus' });
const external = initialTooltipState({ open: true });
const holdWaiting = run(idle, { type: 'touch-start', single: true });
const holdShown = run(holdWaiting, { type: 'hold-ready' });

const EVENTS: TooltipRuleEvent[] = ['leave', 'press', 'escape', 'scroll', 'resize', 'superseded', 'gone'];

test('the rule table matches the agreed input rules cell by cell', () => {
  const expected: Record<TooltipRuleEvent, string[]> = {
    leave: ['cancel', 'close-unless-focus', 'keep', 'keep', 'keep'],
    press: ['cancel', 'close', 'close', 'keep', 'keep'],
    escape: ['cancel', 'close', 'close', 'keep', 'keep'],
    scroll: ['cancel', 'close', 'follow', 'follow', 'follow'],
    resize: ['cancel', 'close', 'close', 'close-block', 'close-block'],
    superseded: ['cancel', 'close', 'close', 'close-block', 'close-block'],
    gone: ['cancel', 'close', 'close', 'close-block', 'close-block'],
  };
  for (const event of EVENTS) {
    const row = TOOLTIP_RULES[event];
    assert.deepEqual([row.pending, row.hover, row.focus, row['touch-external'], row['touch-hold']], expected[event], event);
  }
});

test('the starting states show what they should', () => {
  assert.equal(visibleTooltip(idle), null);
  assert.equal(visibleTooltip(pending), null);
  assert.ok(isTooltipWaiting(pending));
  assert.equal(visibleTooltip(hover), 'hover');
  assert.equal(visibleTooltip(focus), 'focus');
  assert.equal(visibleTooltip(external), 'touch');
  assert.equal(visibleTooltip(holdWaiting), null);
  assert.ok(isTooltipWaiting(holdWaiting));
  assert.equal(visibleTooltip(holdShown), 'touch');
});

test('a pending mouse tooltip is cancelled by every input in the table and never shows afterwards', () => {
  for (const event of EVENTS) {
    const after = run(pending, input(event));
    assert.equal(after.hoverPending, false, event);
    assert.equal(visibleTooltip(run(after, { type: 'hover-ready' })), null, event);
  }
  assert.equal(run(pending, { type: 'sync', open: false, disabled: true }).hoverPending, false);
});

test('Escape with the mouse pointer outside the anchor leaves the first mouse visit free (M1)', () => {
  const escaped = run(focus, input('escape'));
  assert.equal(visibleTooltip(escaped), null);
  assert.equal(escaped.hoverSpent, false);
  const shown = run(escaped, mouseMove, { type: 'hover-ready' });
  assert.equal(visibleTooltip(shown), 'hover');
});

test('pressing or Escape with the pointer inside spends the visit until the pointer leaves', () => {
  for (const event of ['press', 'escape'] as const) {
    const spent = run(hover, input(event));
    assert.equal(visibleTooltip(spent), null, event);
    assert.equal(spent.hoverSpent, true, event);
    assert.equal(run(spent, mouseMove).hoverPending, false, `${event}: no re-arm on the same visit`);
    const back = run(spent, input('leave'), mouseMove);
    assert.equal(back.hoverPending, true, `${event}: next visit arms again`);
  }
  assert.equal(run(idle, input('press')).hoverSpent, false, 'a press elsewhere does not spend');
});

test('moving with a button held never arms the mouse tooltip', () => {
  assert.equal(run(idle, { type: 'mouse-inside', buttons: 1 }).hoverPending, false);
});

test('a shown mouse tooltip becomes a keyboard tooltip on leave only when focus-visible stays inside', () => {
  assert.equal(visibleTooltip(run(hover, input('leave', true))), 'focus');
  assert.equal(visibleTooltip(run(hover, input('leave', false))), null);
});

test('a keyboard tooltip ignores the pointer leaving and follows scrolling, but closes on blur', () => {
  assert.equal(visibleTooltip(run(focus, input('leave'))), 'focus');
  assert.equal(visibleTooltip(run(focus, input('scroll'))), 'focus');
  assert.equal(visibleTooltip(run(focus, { type: 'blur' })), null);
});

test('touch tooltips are kept by mouse presses, Escape and scrolling', () => {
  for (const state of [external, holdShown]) {
    for (const event of ['leave', 'press', 'escape', 'scroll'] as const) {
      assert.equal(visibleTooltip(run(state, input(event))), 'touch', event);
    }
  }
});

test('a displaced external tooltip stays hidden until open turns off and on again (M2)', () => {
  const displaced = run(external, input('superseded'));
  assert.equal(visibleTooltip(displaced), null);
  assert.equal(visibleTooltip(run(displaced, { type: 'sync', open: true, disabled: false })), null, 'same lift');
  const released = run(displaced, { type: 'sync', open: false, disabled: false });
  assert.equal(released.openBlocked, false);
  assert.equal(visibleTooltip(run(released, { type: 'sync', open: true, disabled: false })), 'touch', 'next lift');
});

test('a keyboard focus that arrives while open is on is not kept: open on → focus → open off shows nothing (T1-fix3 m1)', () => {
  const release = { type: 'sync', open: false, disabled: false } as const;
  const focusedWhileLifted = run(external, { type: 'focus' });
  assert.equal(visibleTooltip(focusedWhileLifted), 'touch', 'the lifted tooltip stays the only one');
  assert.equal(focusedWhileLifted.shown, null, 'the focus is not recorded as a keyboard tooltip');
  const released = run(focusedWhileLifted, release);
  assert.equal(visibleTooltip(released), null, 'nothing is left after the finger lifts');
  assert.equal(visibleTooltip(run(released, { type: 'blur' }, { type: 'focus' })), 'focus', 'a new focus after that shows again');

  const blocked = run(external, input('resize'));
  assert.equal(visibleTooltip(blocked), null);
  const focusedWhileBlocked = run(blocked, { type: 'focus' });
  assert.equal(visibleTooltip(focusedWhileBlocked), null, 'a blocked lift does not take the focus either');
  assert.equal(visibleTooltip(run(focusedWhileBlocked, release)), null, 'and nothing appears when the lift ends');
});

test('resizing closes every kind of tooltip; touch ones stay closed for the rest of that press (M3)', () => {
  assert.equal(visibleTooltip(run(hover, input('resize'))), null);
  assert.equal(visibleTooltip(run(focus, input('resize'))), null);
  assert.equal(visibleTooltip(run(external, input('resize'))), null);

  for (const state of [holdWaiting, holdShown]) {
    const resized = run(state, input('resize'));
    assert.equal(resized.hold, 'blocked');
    assert.equal(visibleTooltip(run(resized, { type: 'hold-ready' })), null, 'the timer cannot bring it back');
    const again = run(resized, { type: 'touch-end' }, { type: 'touch-start', single: true }, { type: 'hold-ready' });
    assert.equal(visibleTooltip(again), 'touch', 'lift and press again');
  }
});

test('a self-measured hold ends when the finger lifts and needs a single finger', () => {
  assert.equal(visibleTooltip(run(holdShown, { type: 'touch-end' })), null);
  assert.equal(run(idle, { type: 'touch-start', single: false }).hold, 'idle');
});

test('disabled closes everything and nothing arms while it stays on', () => {
  const off = { type: 'sync', open: false, disabled: true } as const;
  assert.equal(visibleTooltip(run(hover, off)), null);
  assert.equal(visibleTooltip(run(focus, off)), null);
  assert.equal(run(holdShown, off).hold, 'blocked');
  const disabled = run(idle, off);
  assert.equal(run(disabled, mouseMove).hoverPending, false);
  assert.equal(visibleTooltip(run(disabled, { type: 'focus' })), null);
  assert.equal(run(disabled, { type: 'touch-start', single: true }).hold, 'idle');
  const lifted = run(external, { type: 'sync', open: true, disabled: true }, { type: 'sync', open: true, disabled: false });
  assert.equal(visibleTooltip(lifted), null, 'an external tooltip closed by disabled waits for the next lift');
});

test('inputs that change nothing return the same state object', () => {
  assert.equal(tooltipReducer(hover, mouseMove), hover);
  assert.equal(tooltipReducer(idle, input('scroll')), idle);
  assert.equal(tooltipReducer(idle, { type: 'blur' }), idle);
  assert.equal(tooltipReducer(idle, { type: 'sync', open: false, disabled: false }), idle);
});
