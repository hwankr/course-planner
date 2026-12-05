import assert from 'node:assert/strict';
import test from 'node:test';

import { courseTooltipDuringDrag, TOUCH_TOOLTIP_DRAG_LIMIT } from '../src/components/ui/tooltipDrag';

const idle = { dragActive: false, isDragging: false, touch: false, draggedAway: false };

test('without a drag every course tooltip works as usual', () => {
  assert.deepEqual(courseTooltipDuringDrag(idle), { open: false, disabled: false });
});

test('while any drag is active, every other course has its tooltip turned off (M5)', () => {
  for (const touch of [false, true]) {
    for (const draggedAway of [false, true]) {
      assert.deepEqual(
        courseTooltipDuringDrag({ dragActive: true, isDragging: false, touch, draggedAway }),
        { open: false, disabled: true },
        `touch=${touch} draggedAway=${draggedAway}`
      );
    }
  }
});

test('a course dragged with the mouse shows no tooltip of its own', () => {
  assert.deepEqual(
    courseTooltipDuringDrag({ dragActive: true, isDragging: true, touch: false, draggedAway: false }),
    { open: false, disabled: true }
  );
});

test('a course lifted by touch shows only its own long-press tooltip until it is dragged away', () => {
  assert.deepEqual(
    courseTooltipDuringDrag({ dragActive: true, isDragging: true, touch: true, draggedAway: false }),
    { open: true, disabled: false }
  );
  assert.deepEqual(
    courseTooltipDuringDrag({ dragActive: true, isDragging: true, touch: true, draggedAway: true }),
    { open: false, disabled: true },
    'after moving past the limit it stays off (focus or hover on it cannot bring one back) until the drag ends'
  );
});

test('the drag-away limit stays at 10px', () => {
  assert.equal(TOUCH_TOOLTIP_DRAG_LIMIT, 10);
});
