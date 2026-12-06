import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { RequirementForm } from '../src/components/features/RequirementForm';
import {
  CREDIT_FIELDS,
  CREDIT_GROUP_TITLES,
  creditFieldAccessibleName,
  creditFieldGroups,
  creditFieldMessageName,
  creditFieldMessages,
  creditSumOverTotalMessage,
  type CreditFieldKey,
} from '../src/lib/creditFieldNames';
import { validatePriorCredits } from '../src/lib/priorCredits';
import type { MajorType } from '../src/types';

// 졸업 요건 학점 칸의 이름표: 표 자체, 초기 설정 2단계 · 요건 수정 폼이 이 표로 그리는지, 칸을 가리키는 문구, 옛 이름이 남지 않았는지

const root = path.resolve(__dirname, '..');
const MAJOR_TYPES: MajorType[] = ['single', 'double', 'minor'];

/** 사용자 결정 ('요건 수정' 쪽으로 통일): 저장 키 → [묶음 제목, 칸 이름] */
const EXPECTED: Record<CreditFieldKey, [string, string]> = {
  totalCredits: ['졸업 기준', '졸업학점'],
  generalCredits: ['졸업 기준', '교양학점'],
  primaryMajorCredits: ['졸업 기준', '전공학점'],
  primaryMajorRequiredMin: ['졸업 기준', '전공핵심 (최소)'],
  secondaryMajorCredits: ['복수전공', '복수전공 학점'],
  secondaryMajorRequiredMin: ['복수전공', '복수전공핵심 (최소)'],
  minorCredits: ['부전공', '부전공 학점'],
  minorRequiredMin: ['부전공', '부전공핵심 (최소)'],
  minorPrimaryMajorMin: ['부전공', '주전공 최소 학점'],
  earnedTotalCredits: ['기이수 학점', '졸업학점'],
  earnedGeneralCredits: ['기이수 학점', '교양학점'],
  earnedPrimaryMajorCredits: ['기이수 학점', '전공학점'],
  earnedPrimaryMajorRequiredCredits: ['기이수 학점', '전공핵심'],
  earnedSecondaryMajorCredits: ['기이수 학점', '복수전공 학점'],
  earnedSecondaryMajorRequiredCredits: ['기이수 학점', '복수전공핵심'],
  earnedMinorCredits: ['기이수 학점', '부전공 학점'],
  earnedMinorRequiredCredits: ['기이수 학점', '부전공핵심'],
};

test('이름표: 17개 칸의 묶음 제목 · 칸 이름이 정해 둔 표와 글자 그대로 같다', () => {
  const actual = Object.fromEntries(
    Object.entries(CREDIT_FIELDS).map(([key, entry]) => [key, [CREDIT_GROUP_TITLES[entry.group], entry.label]])
  );
  assert.deepEqual(actual, EXPECTED);
});

const FIELD_KEYS = Object.keys(CREDIT_FIELDS) as CreditFieldKey[];

/** BRIEF 0절의 합니다체 끝맺음 */
const FORMAL_ENDINGS = /습니다|합니다|됩니다|입니다|십시오|시겠습니까/;

test('접근성 이름: 묶음까지 담아 17개 모두 다르다 (한 폼에 같은 칸 이름이 둘 있어도 겹치지 않게)', () => {
  const names = FIELD_KEYS.map(creditFieldAccessibleName);
  assert.equal(new Set(names).size, names.length, '겹치는 이름');
  assert.deepEqual(names, [
    '졸업 기준 졸업학점',
    '졸업 기준 교양학점',
    '졸업 기준 전공학점',
    '졸업 기준 전공핵심 (최소)',
    '복수전공 학점',
    '복수전공핵심 (최소)',
    '부전공 학점',
    '부전공핵심 (최소)',
    '부전공 주전공 최소 학점',
    '기이수 졸업학점',
    '기이수 교양학점',
    '기이수 전공학점',
    '기이수 전공핵심',
    '기이수 복수전공 학점',
    '기이수 복수전공핵심',
    '기이수 부전공 학점',
    '기이수 부전공핵심',
  ]);
});

test('문구용 이름: 졸업 기준 · 복수전공 · 부전공 칸은 칸 이름만, 기이수 칸은 \'기이수 \' + 칸 이름 — 17개 모두 다르고, 조사 을 · 은 · 과 가 맞는 받침으로 끝난다', () => {
  const names = FIELD_KEYS.map(creditFieldMessageName);
  assert.equal(new Set(names).size, names.length, '겹치는 이름');
  assert.deepEqual(names, [
    '졸업학점',
    '교양학점',
    '전공학점',
    '전공핵심 (최소)',
    '복수전공 학점',
    '복수전공핵심 (최소)',
    '부전공 학점',
    '부전공핵심 (최소)',
    '주전공 최소 학점',
    '기이수 졸업학점',
    '기이수 교양학점',
    '기이수 전공학점',
    '기이수 전공핵심',
    '기이수 복수전공 학점',
    '기이수 복수전공핵심',
    '기이수 부전공 학점',
    '기이수 부전공핵심',
  ]);
  for (const field of FIELD_KEYS) {
    const { group, label } = CREDIT_FIELDS[field];
    assert.equal(creditFieldMessageName(field), group === 'earned' ? `기이수 ${label}` : label, `${field} 문구용 이름`);
  }
  for (const name of names) {
    // 괄호 앞 낱말의 마지막 글자가 조사를 정한다
    const last = name.replace(/\s*\([^)]*\)$/, '').at(-1)!;
    const code = last.charCodeAt(0) - 0xac00;
    assert.ok(code >= 0 && code < 11172 && code % 28 !== 0, `${name}: 받침이 없어 '을 · 은'이 틀린다`);
  }
});

test('전공 유형별 묶음 · 칸 순서 (두 화면이 이 순서로 그린다)', () => {
  const view = (majorType: MajorType) => creditFieldGroups(majorType).map((g) => [g.title, g.fields]);
  const requirement = ['졸업 기준', ['totalCredits', 'generalCredits', 'primaryMajorCredits', 'primaryMajorRequiredMin']];
  const earned = ['earnedTotalCredits', 'earnedGeneralCredits', 'earnedPrimaryMajorCredits', 'earnedPrimaryMajorRequiredCredits'];
  assert.deepEqual(view('single'), [requirement, ['기이수 학점', earned]]);
  assert.deepEqual(view('double'), [
    requirement,
    ['복수전공', ['secondaryMajorCredits', 'secondaryMajorRequiredMin']],
    ['기이수 학점', [...earned, 'earnedSecondaryMajorCredits', 'earnedSecondaryMajorRequiredCredits']],
  ]);
  assert.deepEqual(view('minor'), [
    requirement,
    ['부전공', ['minorCredits', 'minorRequiredMin', 'minorPrimaryMajorMin']],
    ['기이수 학점', [...earned, 'earnedMinorCredits', 'earnedMinorRequiredCredits']],
  ]);
  for (const majorType of MAJOR_TYPES) {
    for (const group of creditFieldGroups(majorType)) {
      for (const field of group.fields) assert.equal(CREDIT_FIELDS[field].group, group.group, `${field} 의 묶음`);
    }
  }
});

/** 렌더한 폼의 묶음(section) → 숫자 칸마다 [보이는 라벨, 접근성 이름(aria-label)] */
function formFields(html: string) {
  return [...html.matchAll(/<section[^>]*>(.*?)<\/section>/g)]
    .map((m) => m[1])
    .filter((section) => section.includes('type="number"'))
    .map((section) => {
      const title = section.match(/<h3[^>]*>([^<]+)<\/h3>/)?.[1];
      const labels = Object.fromEntries([...section.matchAll(/<label for="([^"]+)"[^>]*>([^<]+)<\/label>/g)].map((l) => [l[1], l[2]]));
      const inputs = [...section.matchAll(/<input([^>]*)>/g)]
        .map((i) => i[1])
        .filter((attrs) => attrs.includes('type="number"'))
        .map((attrs) => {
          const id = attrs.match(/ id="([^"]+)"/)?.[1] ?? '';
          return [labels[id], attrs.match(/aria-label="([^"]+)"/)?.[1]];
        });
      return [title, inputs];
    });
}

function storedRequirement(majorType: MajorType) {
  return {
    majorType,
    totalCredits: 120,
    generalCredits: 30,
    primaryMajorCredits: 60,
    primaryMajorRequiredMin: 24,
    ...(majorType === 'double' ? { secondaryMajorCredits: 36, secondaryMajorRequiredMin: 12 } : {}),
    ...(majorType === 'minor' ? { minorCredits: 21, minorRequiredMin: 9, minorPrimaryMajorMin: 54 } : {}),
    earnedTotalCredits: 40,
    earnedGeneralCredits: 12,
    earnedPrimaryMajorCredits: 18,
    earnedPrimaryMajorRequiredCredits: 6,
  };
}

test('요건 수정 · 직접 입력 폼: 묶음 제목과 칸 이름이 이름표 순서 그대로이고, 접근성 이름은 묶음까지 담아 겹치지 않는다', () => {
  for (const majorType of MAJOR_TYPES) {
    // 요건 수정(값 있음)과 직접 입력(값 없음)은 같은 폼이다
    for (const initialData of [storedRequirement(majorType), undefined]) {
      const html = renderToStaticMarkup(
        createElement(RequirementForm, {
          initialData,
          onSubmit: () => {},
          onCancel: () => {},
          userMajorType: majorType,
        })
      );
      // 직접 입력(값 없음)은 처음에 단일전공으로 그린다
      const shownType = initialData ? majorType : 'single';
      const expected = creditFieldGroups(shownType).map((group) => [
        group.title,
        group.fields.map((field) => [CREDIT_FIELDS[field].label, creditFieldAccessibleName(field)]),
      ]);
      assert.deepEqual(formFields(html), expected, `${majorType} ${initialData ? '요건 수정' : '직접 입력'}`);
      const names = formFields(html).flatMap(([, inputs]) => (inputs as string[][]).map(([, name]) => name));
      assert.equal(new Set(names).size, names.length, '폼 안 접근성 이름이 겹친다');
    }
  }
});

/** 화면 파일에서 사람이 볼 수 있는 글자 후보: 문자열 리터럴 · 템플릿 리터럴 조각 · JSX 글자(줄마다). 주석은 파서가 버린다 */
function sourceTexts(file: string, source: string) {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const texts: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) texts.push(node.text.trim());
    else if (ts.isTemplateExpression(node)) {
      texts.push(node.head.text.trim());
      for (const span of node.templateSpans) texts.push(span.literal.text.trim());
    } else if (ts.isJsxText(node)) {
      for (const line of node.text.split('\n')) texts.push(line.trim());
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return texts.filter(Boolean);
}

test('초기 설정 2단계는 칸을 이름표로 그린다 (묶음 · 순서 · 라벨 · 접근성 이름) — 칸 이름을 따로 적지 않는다', async () => {
  const file = 'src/app/(dashboard)/onboarding/page.tsx';
  const source = await readFile(path.join(root, file), 'utf8');
  assert.match(source, /from '@\/lib\/creditFieldNames'/);
  assert.match(source, /const creditGroups = creditFieldGroups\(majorType\)/);
  assert.match(source, /label=\{CREDIT_FIELDS\[key\]\.label\}\s*aria-label=\{creditFieldAccessibleName\(key\)\}/);
  assert.match(source, /labelHint=\{creditFieldHint\(key\)\}/);
  assert.match(source, /<h3 className=\{GROUP_TITLE\}>\{group\.title\}<\/h3>/);
  // 이름표의 칸 이름 · 묶음 제목을 글자로 다시 적지 않는다 (적으면 다시 어긋날 수 있다)
  const names = new Set<string>([
    ...Object.values(CREDIT_FIELDS).map((entry) => entry.label),
    CREDIT_GROUP_TITLES.requirement,
    CREDIT_GROUP_TITLES.earned,
  ]);
  const copies = sourceTexts(file, source).filter((text) => names.has(text));
  assert.deepEqual(copies, []);
});

test('칸을 가리키는 문구는 문구용 이름으로 칸을 가리키고 묶음 이름을 되풀이하지 않는다 (해요체)', () => {
  // 기이수 관계 (화면 · API 공통)
  assert.deepEqual(
    validatePriorCredits({
      majorType: 'double',
      earnedTotalCredits: 10,
      earnedGeneralCredits: 12,
      earnedPrimaryMajorCredits: 6,
      earnedPrimaryMajorRequiredCredits: 9,
      earnedSecondaryMajorCredits: 2,
      earnedSecondaryMajorRequiredCredits: 5,
    }),
    {
      earnedPrimaryMajorRequiredCredits: '기이수 전공핵심은 기이수 전공학점 이하여야 해요',
      earnedSecondaryMajorRequiredCredits: '기이수 복수전공핵심은 기이수 복수전공 학점 이하여야 해요',
      earnedTotalCredits: '기이수 졸업학점은 기이수 합계 20학점(전공학점 + 복수전공 학점 + 교양학점) 이상이어야 해요',
    }
  );
  assert.deepEqual(
    validatePriorCredits({ majorType: 'minor', earnedTotalCredits: 0, earnedMinorCredits: 1, earnedMinorRequiredCredits: 3 }),
    {
      earnedMinorRequiredCredits: '기이수 부전공핵심은 기이수 부전공 학점 이하여야 해요',
      earnedTotalCredits: '기이수 졸업학점은 기이수 합계 1학점(전공학점 + 부전공 학점 + 교양학점) 이상이어야 해요',
    }
  );
  // 숫자 입력 (초기 설정 · 요건 수정 · API · 모델)
  assert.equal(creditFieldMessages.empty('totalCredits'), '졸업학점을 입력해주세요.');
  assert.equal(creditFieldMessages.empty('earnedTotalCredits'), '기이수 졸업학점을 입력해주세요.');
  assert.equal(creditFieldMessages.notInteger('earnedSecondaryMajorCredits'), '기이수 복수전공 학점은 정수로 입력해주세요.');
  assert.equal(creditFieldMessages.belowMin('primaryMajorRequiredMin', 0), '전공핵심 (최소)은 0 이상이어야 해요.');
  assert.equal(creditFieldMessages.belowMin('totalCredits', 1), '졸업학점은 1 이상이어야 해요.');
  assert.equal(creditFieldMessages.notNumber('minorPrimaryMajorMin'), '주전공 최소 학점을 숫자로 입력해주세요.');
  assert.equal(creditFieldMessages.required('generalCredits'), '교양학점은 필수예요.');
  assert.equal(creditFieldMessages.missing(['secondaryMajorCredits', 'secondaryMajorRequiredMin']), '복수전공 학점과 복수전공핵심 (최소)을 입력해주세요.');
  assert.equal(
    creditFieldMessages.missing(['minorCredits', 'minorRequiredMin', 'minorPrimaryMajorMin']),
    '부전공 학점, 부전공핵심 (최소), 주전공 최소 학점을 입력해주세요.'
  );
  // 졸업 기준 관계 (요건 수정)
  assert.equal(creditFieldMessages.notAbove('primaryMajorRequiredMin', 'primaryMajorCredits'), '전공핵심 (최소)은 전공학점 이하여야 해요');
  assert.equal(creditFieldMessages.notAbove('secondaryMajorRequiredMin', 'secondaryMajorCredits'), '복수전공핵심 (최소)은 복수전공 학점 이하여야 해요');
  assert.equal(creditFieldMessages.notAbove('minorRequiredMin', 'minorCredits'), '부전공핵심 (최소)은 부전공 학점 이하여야 해요');
  assert.equal(creditSumOverTotalMessage('single'), '전공학점 + 교양학점 합계가 졸업학점보다 많아요');
  assert.equal(creditSumOverTotalMessage('double'), '전공학점 + 복수전공 학점 + 교양학점 합계가 졸업학점보다 많아요');
  assert.equal(creditSumOverTotalMessage('minor'), '전공학점 + 부전공 학점 + 교양학점 합계가 졸업학점보다 많아요');

  // 모든 칸 · 모든 문구: 문구용 이름으로 칸을 부르고, 묶음 제목('졸업 기준' · '기이수 학점')을 되풀이하지 않으며,
  // BRIEF 0절이 막은 끝맺음(~습니다 · ~합니다 · ~됩니다 · ~입니다 · ~십시오 · ~시겠습니까)을 쓰지 않는다 ('~하세요'는 해요체라 허용)
  const all = [
    ...FIELD_KEYS.flatMap((field) => {
      const name = creditFieldMessageName(field);
      return [
        [field, name, creditFieldMessages.empty(field)],
        [field, name, creditFieldMessages.notNumber(field)],
        [field, name, creditFieldMessages.notInteger(field)],
        [field, name, creditFieldMessages.belowMin(field, 0)],
        [field, name, creditFieldMessages.required(field)],
      ];
    }),
  ];
  for (const [field, name, message] of all) {
    assert.ok(message.startsWith(`${name}`), `${field}: "${message}" 가 문구용 이름 '${name}' 으로 시작하지 않는다`);
    assert.doesNotMatch(message, /졸업 기준|기이수 학점/, `${field}: "${message}" 에 묶음 제목이 들어 있다`);
    assert.doesNotMatch(message, FORMAL_ENDINGS, `${field}: "${message}" 가 합니다체다`);
  }
  for (const message of MAJOR_TYPES.map((type) => creditSumOverTotalMessage(type))) {
    assert.doesNotMatch(message, /졸업 기준|기이수/, `"${message}" 에 묶음 이름이 들어 있다`);
    assert.doesNotMatch(message, FORMAL_ENDINGS, `"${message}" 가 합니다체다`);
  }
});

test('졸업요건 저장 API: 학점 칸마다 이름표의 숫자 · 최솟값 문구를 붙이고, 합계 초과 문구는 그 전공 유형의 칸만 말한다', async () => {
  const file = 'src/app/api/graduation-requirements/route.ts';
  const source = await readFile(path.join(root, file), 'utf8');
  for (const field of FIELD_KEYS) {
    const min = field === 'totalCredits' ? 1 : 0;
    const chain = `${field}: z.number({ error: creditFieldMessages.notNumber('${field}') }).min(${min}, creditFieldMessages.belowMin('${field}', ${min}))`;
    assert.ok(source.includes(chain), `${field} 의 숫자 · 최솟값 문구가 없다`);
  }
  // 유형을 모르는 문구(복수전공 학점 · 부전공 학점 포함)는 없앴다 — 저장하려는 값의 majorType 으로 고른다
  assert.match(source, /creditSumOverTotalMessage\(\(issue\.input as \{ majorType: MajorType \}\)\.majorType\)/);
});

async function listSources(dir: string): Promise<string[]> {
  const entries = await readdir(path.join(root, dir), { withFileTypes: true });
  const files = await Promise.all(
    entries.map((entry) => {
      const rel = path.posix.join(dir, entry.name);
      if (entry.isDirectory()) return listSources(rel);
      return /\.(ts|tsx)$/.test(entry.name) ? [rel] : [];
    })
  );
  return files.flat();
}

test('학생 화면 · 메시지 · 도움말에 옛 칸 이름이 남아 있지 않다 (관리자 화면 · 주석 제외)', async () => {
  const OLD = [
    '취득 학점',
    '최소 이수학점',
    '핵심학점',
    '핵심 최소',
    '복수전공 전공',
    '부전공 전공',
    '부전공시',
    '부전공 시 주전공',
    '주전공 최소학점',
    '주전공 학점',
    '주전공 핵심',
    '복수전공 기준',
    '부전공 기준',
    '복수전공 기이수',
    '부전공 기이수',
    '기이수 주전공',
    '복수전공 핵심',
    '부전공 핵심',
    '전공 핵심',
    '기이수 졸업학점',
    '기이수 교양학점',
    '기이수 전공학점',
    '기이수 전공핵심',
  ];
  const admin = /^src\/app\/(\(dashboard\)\/admin|api\/admin)\//;
  const found: string[] = [];
  for (const file of (await listSources('src')).filter((f) => !admin.test(f))) {
    const texts = sourceTexts(file, await readFile(path.join(root, file), 'utf8'));
    for (const text of texts) for (const old of OLD) if (text.includes(old)) found.push(`${file}: '${old}' in "${text}"`);
  }
  assert.deepEqual(found, []);
});
