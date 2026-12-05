import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Select, selectCommitResult } from '../src/components/ui/Select';

// 공용 Select 의 onConfirm (T4-fix1 F3): 직접 고르면 지금 값을 다시 골라도 알린다. onChange 는 값이 바뀔 때만.

const option = (value: string, disabled = false) => ({ value, disabled });

test('selectCommitResult: an explicit pick of the current value confirms without a change event', () => {
  assert.deepEqual(selectCommitResult(option('2-fall'), '2-fall', true), { change: false, confirm: '2-fall' });
});

test('selectCommitResult: an explicit pick of another value changes and confirms', () => {
  assert.deepEqual(selectCommitResult(option('1-fall'), '2-fall', true), { change: true, confirm: '1-fall' });
});

test('selectCommitResult: leaving with Tab (not explicit) changes the value if needed but never confirms', () => {
  assert.deepEqual(selectCommitResult(option('2-fall'), '2-fall', false), { change: false, confirm: null });
  assert.deepEqual(selectCommitResult(option('1-fall'), '2-fall', false), { change: true, confirm: null });
});

test('selectCommitResult: a disabled or missing option does nothing', () => {
  assert.deepEqual(selectCommitResult(option('1-fall', true), '2-fall', true), { change: false, confirm: null });
  assert.deepEqual(selectCommitResult(undefined, '2-fall', true), { change: false, confirm: null });
});

test('Select: onConfirm is not passed down to the hidden <select>; without it the markup is unchanged', () => {
  const render = (extra: Record<string, unknown>) =>
    renderToStaticMarkup(
      createElement(
        Select,
        { id: 'pick', label: '수강 중인 학기', value: '2-fall', onChange: () => {}, ...extra },
        createElement('option', { value: '1-fall' }, '1학년 2학기'),
        createElement('option', { value: '2-fall' }, '2학년 2학기')
      )
    );
  const withConfirm = render({ onConfirm: () => {} });
  assert.doesNotMatch(withConfirm, /onconfirm/i);
  assert.equal(withConfirm, render({}));
});
