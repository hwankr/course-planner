import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { saveFailureMessage, saveFailureReason } from '../src/lib/saveFailure';

// 저장 실패 알림('저장되지 않음: …')의 사유: 브라우저가 던진 영문 오류는 화면에 내지 않는다.

const FALLBACK = '과목이 저장되지 않았어요. 다시 시도해주세요.';
const NETWORK = '네트워크 연결을 확인해주세요.';

test('a request that never reached the server tells the user to check the connection', () => {
  // 브라우저마다 문구가 다르다 (Chrome · Safari · Firefox)
  for (const text of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.']) {
    assert.equal(saveFailureReason(new TypeError(text)), NETWORK);
    assert.equal(saveFailureMessage(new TypeError(text), FALLBACK), `저장되지 않음: ${NETWORK}`);
  }
});

test('a reason written by the server or the hooks is shown as it is', () => {
  const reason = '한 학기에 최대 10개 과목까지 추가할 수 있어요.';
  assert.equal(saveFailureReason(new Error(reason)), reason);
  assert.equal(saveFailureMessage(new Error(reason), FALLBACK), `저장되지 않음: ${reason}`);
});

test('other runtime errors and non-errors fall back to the plain message', () => {
  const unreadable = (() => {
    try {
      return JSON.parse('<!DOCTYPE html>');
    } catch (error) {
      return error;
    }
  })();
  assert.ok(unreadable instanceof SyntaxError);
  for (const error of [unreadable, new RangeError('Maximum call stack size exceeded'), new Error(''), 'Failed to fetch', null, undefined, { message: 'x' }]) {
    assert.equal(saveFailureReason(error), null);
    assert.equal(saveFailureMessage(error, FALLBACK), FALLBACK);
  }
});

test('every save-failure toast in the planner goes through the helper', () => {
  const read = (file: string) => readFileSync(path.resolve(__dirname, '..', file), 'utf8');
  const count = (source: string, text: string) => source.split(text).length - 1;
  const page = read('src/app/(dashboard)/planner/page.tsx');
  const catalog = read('src/components/features/CourseCatalog.tsx');

  // 수강 중인 학기 · 끌어다 넣기 · + 로 넣기 · 과목 상태, 기본 블록 만들기
  assert.equal(count(page, 'saveFailureMessage(error, '), 4);
  assert.equal(count(catalog, 'saveFailureMessage(error, '), 1);
  for (const source of [page, catalog]) {
    assert.doesNotMatch(source, /저장되지 않음: \$\{/);
  }
});
