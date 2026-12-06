import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import GraduationGuidePage from '../src/app/(dashboard)/help/graduation-guide/page';
import { metadata } from '../src/app/(dashboard)/help/graduation-guide/layout';
import { guideCreditMapping } from '../src/app/(dashboard)/help/_components/guideCreditMapping';
import { guideFigures } from '../src/app/(dashboard)/help/_components/guideFigures';
import { CREDIT_FIELDS, CREDIT_GROUP_TITLES } from '../src/lib/creditFieldNames';

// 졸업요건 조회 가이드(/help/graduation-guide): 사진 목록 ↔ PNG, 단계 ↔ 사진 강조, 찾아가는 길 ↔ 단계 순서,
// 포털 이름 ↔ 사진에 보이는 글자, 앱 칸 이름 ↔ 이름표(초기 설정 · 요건 수정이 함께 쓴다)

const root = path.resolve(__dirname, '..');
const html = renderToStaticMarkup(createElement(GraduationGuidePage));

type FigureName = keyof typeof guideFigures;

/** 사진마다 있어야 하는 강조 번호 — 사진 바로 뒤 단계 목록과 짝이다 */
const expectedMarks: Record<FigureName, number[]> = {
  'yu-homepage-portal': [1],
  'yu-portal-system': [1],
  'yu-audit-menu': [1, 2],
  'yu-audit-tables': [1, 2],
};

/**
 * 포털 사진에 실제로 보이는 이름 (사진을 바꾸면 함께 고친다).
 * 본문 · 표가 포털 이름으로 쓴 글자는 모두 이 안에 있어야 한다 — 사진에 없는 메뉴 · 표 이름을 만들지 않는다.
 */
const portalNames: Record<string, string> = {
  포털: 'yu-homepage-portal 위쪽 띠',
  로그인: 'yu-homepage-portal 위쪽 띠',
  종합정보시스템: 'yu-portal-system 메뉴 띠 첫 칸',
  학적관리: 'yu-audit-menu 메뉴 제목',
  졸업모의사정: 'yu-audit-menu 학적관리 아래 목록',
  주전공: 'yu-audit-tables 왼쪽 표 제목',
  구분: 'yu-audit-tables 주전공 표 첫 열',
  졸업기준: 'yu-audit-tables 두 표의 열',
  취득학점: 'yu-audit-tables 두 표의 열',
  졸업학점: 'yu-audit-tables 주전공 표 행',
  교양학점: 'yu-audit-tables 주전공 표 행',
  전공학점: 'yu-audit-tables 주전공 표 행',
  '이수구분별 졸업가능학점 및 취득학점': 'yu-audit-tables 오른쪽 표 제목',
  전공핵심: 'yu-audit-tables 이수구분별 표 행',
};

const BADGES = ['tl', 'tr', 'bl', 'br', 'l', 'r', 't', 'b'];

async function pngSize(file: string) {
  const header = await readFile(file);
  assert.equal(header.subarray(1, 4).toString('ascii'), 'PNG', `${file} 는 PNG 가 아니다`);
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

/** 렌더한 HTML 의 글자 (태그 제거 · 엔티티 일부 복원) */
function textOf(fragment: string) {
  return fragment
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

test('사진 목록의 크기가 실제 PNG 와 같고, 400KB 이하이며, 강조가 사진 안에 있다', async () => {
  for (const [name, figure] of Object.entries(guideFigures)) {
    assert.equal(figure.src, `/help/${name}.png`);
    const file = path.join(root, 'public', figure.src);
    assert.deepEqual(await pngSize(file), { width: figure.width, height: figure.height }, `${name} 크기`);
    assert.ok((await stat(file)).size <= 400 * 1024, `${name} 가 400KB 를 넘는다`);
    for (const mark of figure.marks) {
      assert.ok(mark.x >= 0 && mark.y >= 0 && mark.w > 0 && mark.h > 0, `${name} 강조 ${mark.n}`);
      assert.ok(mark.x + mark.w <= 100.01 && mark.y + mark.h <= 100.01, `${name} 강조 ${mark.n} 이 사진 밖이다`);
      assert.ok(BADGES.includes(mark.badge), `${name} 강조 ${mark.n} 번호 칸 자리 '${mark.badge}'`);
    }
  }
});

test('포털 사진(yu-*.png)은 모두 사진 목록에 있고, 목록의 사진은 모두 가이드에 한 번씩 쓰인다', async () => {
  const files = (await readdir(path.join(root, 'public/help'))).filter((file) => file.startsWith('yu-') && file.endsWith('.png'));
  assert.deepEqual(files.map((file) => file.replace(/\.png$/, '')).sort(), Object.keys(guideFigures).sort());
  for (const name of Object.keys(guideFigures)) {
    const count = html.split(`%2Fhelp%2F${name}.png`).length - 1;
    assert.ok(count > 0, `${name} 가 가이드에 없다`);
    assert.equal([...html.matchAll(/<figure[^>]*>(.*?)<\/figure>/g)].filter((m) => m[1].includes(`%2Fhelp%2F${name}.png`)).length, 1);
  }
});

/** 단계 목록의 행(li)마다 번호 칸이 맨 앞에 정확히 하나 — 번호 없는 행도 행으로 센다 */
function rowNumbers(list: string) {
  const rows = [...list.matchAll(/<li\b[^>]*>(.*?)<\/li>/g)].map((m) => m[1]);
  assert.equal(rows.length, (list.match(/<li\b/g) ?? []).length, '단계 목록의 행을 모두 읽지 못했다');
  return rows.map((row, index) => {
    const badges = [...row.matchAll(/<span aria-hidden="true"[^>]*>(\d+)<\/span>/g)];
    assert.equal(badges.length, 1, `단계 목록 ${index + 1}번째 행의 번호 칸이 ${badges.length}개다`);
    assert.ok(row.startsWith(badges[0][0]), `단계 목록 ${index + 1}번째 행이 번호 칸으로 시작하지 않는다`);
    return Number(badges[0][1]);
  });
}

test('사진마다 강조 번호가 정해 둔 번호와 같고, 사진 바로 뒤(사이에 다른 요소 없이)의 단계 목록이 그 번호를 설명한다', () => {
  assert.deepEqual(Object.keys(guideFigures).sort(), Object.keys(expectedMarks).sort(), '사진 목록');
  for (const name of Object.keys(expectedMarks) as FigureName[]) {
    assert.deepEqual(guideFigures[name].marks.map((mark) => mark.n), expectedMarks[name], `${name} 강조 번호`);
  }
  // 사진이 먼저, 번호 설명이 그 아래 — 렌더한 HTML 은 형제 사이에 공백이 없어 '</figure><ol' 이 바로 뒤 형제다
  const figures = [...html.matchAll(/<figure[^>]*>(.*?)<\/figure>(?:<ol start="(\d+)"[^>]*>(.*?)<\/ol>)?/g)];
  const checked: string[] = [];
  for (const figure of figures) {
    const name = (Object.keys(expectedMarks) as FigureName[]).find((n) => figure[1].includes(`%2Fhelp%2F${n}.png`));
    assert.ok(name, '가이드의 그림은 모두 사진 목록에 있어야 한다');
    assert.ok(!html.slice(0, figure.index).endsWith('</ol>'), `${name} 바로 앞에 단계 목록이 있다 — 사진이 먼저, 단계는 사진 아래`);
    assert.ok(figure[2], `${name} 바로 뒤에 단계 목록이 없다`);
    // 단계 수와 강조 수가 같다 — 단계 하나가 사진의 한 곳을 가리킨다 (화면에 그린 번호 칸 글자로, 번호 없는 행도 행으로 센다)
    const numbers = rowNumbers(figure[3]);
    assert.equal(Number(figure[2]), numbers[0], `${name} 단계 목록의 start`);
    assert.deepEqual(numbers, expectedMarks[name], `${name} 바로 뒤 단계 (${numbers})`);
    // 단계가 말하는 포털 이름은 모두 이 사진에 보이는 이름이다 — 단계가 다른 사진 밑으로 가면 실패한다
    const said = [...figure[3].matchAll(/<b data-portal-name=""[^>]*>([^<]+)<\/b>/g)].map((m) => m[1]);
    assert.ok(said.length > 0, `${name} 단계가 포털 이름을 말하지 않는다`);
    assert.deepEqual(
      said.filter((portal) => !portalNames[portal]?.startsWith(`${name} `)),
      [],
      `${name} 바로 뒤 단계가 이 사진에 없는 이름을 말한다`
    );
    checked.push(name);
  }
  assert.deepEqual(checked, Object.keys(expectedMarks), '사진 순서');
  // 단계 목록은 모두 사진 짝이다 (사진 없이 떨어진 단계 목록이 없다)
  assert.equal([...html.matchAll(/<ol start="\d+"/g)].length, figures.length, '단계 목록 수 = 사진 수');
});

test('찾아가는 길의 차례가 단계에서 누르는 차례와 같다', () => {
  const pathList = html.match(/<ol aria-label="찾아가는 길"[^>]*>(.*?)<\/ol>/);
  assert.ok(pathList, '찾아가는 길 목록이 없다');
  const pathItems = [...pathList[1].matchAll(/<li[^>]*>(.*?)<\/li>/g)].map((m) => textOf(m[1]));
  assert.deepEqual(pathItems, ['홈페이지', '포털', '종합정보시스템', '학적관리', '졸업모의사정']);
  // 단계 목록에서 굵게 쓴 포털 이름 중 길에 있는 것만, 나오는 차례대로
  const stepLists = [...html.matchAll(/<ol start="\d+"[^>]*>(.*?)<\/ol>/g)].map((m) => m[1]).join('');
  const clicked = [...stepLists.matchAll(/<b data-portal-name=""[^>]*>([^<]+)<\/b>/g)]
    .map((m) => m[1])
    .filter((name) => pathItems.includes(name));
  assert.deepEqual(clicked, pathItems.slice(1));
  // 첫 단계 제목이 길의 시작(홈페이지)이다
  assert.match(html, /id="homepage-portal-title"[^>]*>.*?홈페이지/);
});

test('포털 이름으로 쓴 글자는 모두 사진에 보이는 이름이다', () => {
  const used = [...html.matchAll(/data-portal-name=""[^>]*>([^<]+)</g)].map((m) => m[1]);
  assert.ok(used.length > 0);
  const unknown = [...new Set(used)].filter((name) => !(name in portalNames));
  assert.deepEqual(unknown, [], '사진 목록(portalNames)에 없는 포털 이름');
});

/** 화면 파일에서 사람이 볼 수 있는 글자 후보: 문자열 리터럴 · 템플릿 리터럴 조각 · JSX 글자(줄마다). 주석은 파서가 버린다 */
function sourceTexts(file: string, source: string) {
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const texts = new Set<string>();
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) texts.add(node.text.trim());
    else if (ts.isTemplateExpression(node)) {
      texts.add(node.head.text.trim());
      for (const span of node.templateSpans) texts.add(span.literal.text.trim());
    } else if (ts.isJsxText(node)) {
      for (const line of node.text.split('\n')) texts.add(line.trim());
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return texts;
}

async function textsOf(file: string) {
  return sourceTexts(file, await readFile(path.join(root, file), 'utf8'));
}

const ONBOARDING = 'src/app/(dashboard)/onboarding/page.tsx';
const FORM = 'src/components/features/RequirementForm.tsx';
const SUMMARY = 'src/components/features/RequirementsSummary.tsx';

test('본문이 굵게 인용한 앱 이름은 그 화면의 소스에 글자 그대로 있다', async () => {
  const nameSources: Record<string, string[]> = {
    '초기 설정': [ONBOARDING],
    '졸업 요건 설정': [ONBOARDING],
    '수강 계획': ['src/app/(dashboard)/menu/_lib/navigation.ts'],
    '요건 수정': [SUMMARY],
    '직접 입력': [SUMMARY],
    '기이수에 반영된 마지막 학기': [FORM],
  };
  const names = [...new Set([...html.matchAll(/<b class="font-semibold text-ink">([^<]+)<\/b>/g)].map((m) => m[1]))];
  assert.deepEqual([...names].sort(), Object.keys(nameSources).sort(), '인용한 이름 목록이 표와 다르다');
  const missing: string[] = [];
  for (const name of names) {
    for (const file of nameSources[name]) if (!(await textsOf(file)).has(name)) missing.push(`${name} @ ${file}`);
  }
  assert.deepEqual(missing, []);
});

test('포털 값 → 앱 칸 표는 앱 열 하나이고, 앱 이름은 이름표의 묶음 제목 · 칸 이름 그대로 표에 보인다', () => {
  // 앱 이름은 초기 설정 2단계와 요건 수정 폼이 함께 쓰는 이름표에서 온다 (두 화면이 이름표로 그리는 것은 tests/credit-field-names.test.ts)
  const fieldOf: Record<string, Record<string, keyof typeof CREDIT_FIELDS>> = {
    졸업기준: { 졸업학점: 'totalCredits', 교양학점: 'generalCredits', 전공학점: 'primaryMajorCredits', 전공핵심: 'primaryMajorRequiredMin' },
    취득학점: {
      졸업학점: 'earnedTotalCredits',
      교양학점: 'earnedGeneralCredits',
      전공학점: 'earnedPrimaryMajorCredits',
      전공핵심: 'earnedPrimaryMajorRequiredCredits',
    },
  };
  assert.deepEqual(
    guideCreditMapping.map((group) => [group.portal, group.app]),
    [
      ['졸업기준', CREDIT_GROUP_TITLES.requirement],
      ['취득학점', CREDIT_GROUP_TITLES.earned],
    ],
  );
  for (const group of guideCreditMapping) {
    assert.equal(group.app, CREDIT_GROUP_TITLES[group.group]);
    assert.deepEqual(
      group.rows.map((row) => [row.portal, row.field, row.app]),
      group.rows.map((row) => [row.portal, fieldOf[group.portal][row.portal], CREDIT_FIELDS[fieldOf[group.portal][row.portal]].label]),
      `${group.portal} 묶음의 행 → 앱 칸`,
    );
    for (const row of group.rows) assert.equal(CREDIT_FIELDS[row.field].group, group.group, `${row.field} 는 ${group.app} 묶음의 칸이다`);
  }
  // 글자로도: 졸업 기준의 전공핵심은 '(최소)'가 붙는다
  assert.deepEqual(
    guideCreditMapping.map((group) => group.rows.map((row) => row.app)),
    [
      ['졸업학점', '교양학점', '전공학점', '전공핵심 (최소)'],
      ['졸업학점', '교양학점', '전공학점', '전공핵심'],
    ],
  );

  // 렌더한 표: 머리 한 줄(포털 · 앱) + 데이터 행마다 (번호 · 포털 · 앱). 열은 둘이다
  const tables = [...html.matchAll(/<table[^>]*>(.*?)<\/table>/g)].map((m) => m[1]);
  assert.equal(tables.length, guideCreditMapping.length);
  guideCreditMapping.forEach((group, index) => {
    const trs = [...tables[index].matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => m[1]);
    assert.deepEqual(trs.map(textOf), [
      `포털 ${group.portal} 앱 ${group.app}`,
      ...group.rows.map((row) => `${row.mark} ${row.portal} ${row.app}`),
    ]);
    for (const tr of trs) assert.equal(tr.match(/<t[hd][\s>]/g)?.length, 2, '열은 포털 · 앱 둘');
    assert.equal(tables[index].match(/<col\b/g)?.length, 2);
  });
});

test('표의 번호는 행 이름마다 그 값이 있는 포털 표의 사진 강조 번호다 (주전공 ① · 이수구분별 ②)', () => {
  // 졸업모의사정 사진: ① 주전공 표(졸업학점 · 교양학점 · 전공학점), ② 이수구분별 표(전공핵심). 표 데이터와 따로 적는다
  const expected: Record<string, number> = { 졸업학점: 1, 교양학점: 1, 전공학점: 1, 전공핵심: 2 };
  assert.deepEqual(guideFigures['yu-audit-tables'].marks.map((mark) => mark.n), [1, 2]);
  const tables = [...html.matchAll(/<table[^>]*>(.*?)<\/table>/g)].map((m) => m[1]);
  assert.equal(tables.length, guideCreditMapping.length);
  guideCreditMapping.forEach((group, index) => {
    const data = Object.fromEntries(group.rows.map((row) => [row.portal, row.mark]));
    assert.deepEqual(data, expected, `${group.portal} 묶음의 행별 번호`);
    // 화면에 그린 번호도 행 이름마다 (번호 칸 바로 뒤가 그 행의 포털 이름)
    const rendered = Object.fromEntries(
      [...tables[index].matchAll(/data-mark-number="(\d+)"[^>]*>\d+<\/span><span data-portal-name=""[^>]*>([^<]+)</g)].map((m) => [
        m[2],
        Number(m[1]),
      ]),
    );
    assert.deepEqual(rendered, expected, `${group.portal} 묶음 표에 보이는 행별 번호`);
  });
});

test('값을 넣는 곳은 요건이 있을 때(요건 수정 · 모바일 연필 버튼)와 비어 있을 때(직접 입력)를 모두 말한다', async () => {
  const step = html.match(/<section id="audit-check"[^>]*>(.*?)<\/section>/)?.[1] ?? '';
  const quoted = [...step.matchAll(/<b class="font-semibold text-ink">([^<]+)<\/b>/g)].map((m) => m[1]);
  for (const name of ['졸업 요건 설정', '요건 수정', '직접 입력', '기이수에 반영된 마지막 학기']) {
    assert.ok(quoted.includes(name), `STEP 4 가 '${name}' 를 말하지 않는다`);
  }
  // 모바일의 '요건 수정'은 글자 없는 연필 아이콘 버튼이다 — /help 본문과 같은 말로 부른다
  const summary = await readFile(path.join(root, SUMMARY), 'utf8');
  assert.match(summary, /aria-label="요건 수정"[\s\S]{0,400}<PenLine/);
  const helpBody = await readFile(path.join(root, 'src/app/(dashboard)/help/page.tsx'), 'utf8');
  assert.ok(helpBody.includes('모바일은 연필 모양 버튼이에요'));
  assert.ok(textOf(step).includes('모바일은 연필 모양 버튼이에요'));
  // '직접 입력'과 '요건 수정'은 같은 입력 폼을 연다 (그래서 표의 '요건 수정' 열이 두 경우 모두에 맞다)
  assert.equal(summary.match(/<RequirementForm\b/g)?.length, 1);
  // '기이수에 반영된 마지막 학기'는 요건 수정 폼에만 있고 초기 설정에는 없다 (그래서 그 문장은 '요건 수정'을 가리킨다)
  assert.ok((await textsOf(FORM)).has('기이수에 반영된 마지막 학기'));
  assert.ok(!(await readFile(path.join(root, ONBOARDING), 'utf8')).includes('기이수에 반영된 마지막 학기'));
});

test('홈페이지 링크는 새 탭으로 열고, 돌아가기 · 입력하러 가기 링크가 있다', () => {
  const homepage = html.match(/<a href="https:\/\/www\.yu\.ac\.kr\/main\/index\.do"([^>]*)>(.*?)<\/a>/);
  assert.ok(homepage, '홈페이지 링크가 없다');
  assert.match(homepage[1], /target="_blank"/);
  assert.match(homepage[1], /rel="noopener noreferrer"/);
  assert.match(homepage[1], /min-h-11/);
  assert.match(homepage[2], /새 탭/);
  assert.match(html, /<a[^>]*href="\/help"[^>]*>.*?도움말로 돌아가기<\/a>/);
  assert.match(html, /<a[^>]*href="\/planner"[^>]*>졸업 요건 입력하러 가기/);
});

test('섹션마다 제목과 짝이 맞고 id 가 겹치지 않는다', () => {
  const ids = [...html.matchAll(/<section id="([^"]+)" aria-labelledby="\1-title"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['homepage-portal', 'portal-system', 'audit-menu', 'audit-check']);
  for (const id of ids) assert.ok(html.includes(`id="${id}-title" tabindex="-1"`), `${id} 제목`);
});

test('본문 · 설명 문구는 해요체다 (~합니다 · ~하세요 없음)', () => {
  assert.doesNotMatch(textOf(html), /니다[.\s]|하세요/);
  assert.doesNotMatch(String(metadata.description), /니다|하세요/);
});

test('가이드 사진은 모두 확대 화면에서 원본의 2배까지 키우고(zoomMax 2), 강조에 흰 테를 두른다', async () => {
  const file = 'src/app/(dashboard)/help/graduation-guide/page.tsx';
  const source = await readFile(path.join(root, file), 'utf8');
  const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const figures: { zoomMax?: string; halo: boolean }[] = [];
  const visit = (node: ts.Node) => {
    if ((ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) && node.tagName.getText() === 'HelpFigure') {
      const attrs = node.attributes.properties.filter(ts.isJsxAttribute);
      const zoomMax = attrs.find((a) => a.name.getText() === 'zoomMax')?.initializer;
      figures.push({
        zoomMax: zoomMax && ts.isJsxExpression(zoomMax) ? zoomMax.expression?.getText() : undefined,
        halo: attrs.some((a) => a.name.getText() === 'halo' && a.initializer === undefined),
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  assert.equal(figures.length, Object.keys(guideFigures).length);
  assert.deepEqual(figures, figures.map(() => ({ zoomMax: '2', halo: true })));
});
