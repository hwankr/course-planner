import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import HelpPage from '../src/app/(dashboard)/help/page';
import { helpFigures } from '../src/app/(dashboard)/help/_components/helpFigures';
import { helpSections } from '../src/app/(dashboard)/help/_components/helpSections';

// 도움말(/help): 그림 목록 파일 ↔ PNG, 목차 ↔ 섹션, 단계 번호 ↔ 강조 번호, 화면 이름 ↔ 그 화면의 소스

const root = path.resolve(__dirname, '..');
const helpImageDir = path.join(root, 'public/help');
const html = renderToStaticMarkup(createElement(HelpPage));

type FigureName = keyof typeof helpFigures;

/** 그림마다 있어야 하는 강조 번호 — 본문 단계와 짝이다. 데스크톱 · 모바일 그림은 같은 번호를 쓴다 */
const expectedMarks: Record<FigureName, number[]> = {
  'onboarding-step1': [1, 2, 3, 4],
  'onboarding-step1-mobile': [1, 2, 3, 4],
  'plan-add': [1, 2],
  'plan-add-mobile': [1, 2],
  'plan-status': [1, 2],
  'plan-status-mobile': [1, 2],
  'requirements-summary': [1],
  'requirements-summary-mobile': [1],
  'statistics-popular': [],
  'statistics-popular-mobile': [],
};

const BADGES = ['tl', 'tr', 'bl', 'br', 'l', 'r', 't', 'b'];

async function pngSize(file: string) {
  const header = await readFile(file);
  assert.equal(header.subarray(1, 4).toString('ascii'), 'PNG', `${file} 는 PNG 가 아니다`);
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) };
}

test('그림 목록 파일의 크기가 실제 PNG 와 같고, 400KB 이하이며, 강조가 그림 안에 있다', async () => {
  for (const [name, figure] of Object.entries(helpFigures)) {
    assert.equal(figure.src, `/help/${name}.png`);
    const file = path.join(root, 'public', figure.src);
    const size = await pngSize(file);
    assert.deepEqual(size, { width: figure.width, height: figure.height }, `${name} 크기`);
    assert.ok((await stat(file)).size <= 400 * 1024, `${name} 가 400KB 를 넘는다`);
    for (const mark of figure.marks) {
      assert.ok(mark.x >= 0 && mark.y >= 0 && mark.w > 0 && mark.h > 0, `${name} 강조 ${mark.n}`);
      assert.ok(mark.x + mark.w <= 100.01 && mark.y + mark.h <= 100.01, `${name} 강조 ${mark.n} 이 그림 밖이다`);
      assert.ok(BADGES.includes(mark.badge), `${name} 강조 ${mark.n} 번호 칸 자리 '${mark.badge}'`);
    }
  }
});

test('그림마다 강조 번호가 정해 둔 번호와 같다 (데스크톱 · 모바일 모두)', () => {
  assert.deepEqual(Object.keys(helpFigures).sort(), Object.keys(expectedMarks).sort(), '그림 목록');
  for (const name of Object.keys(expectedMarks) as FigureName[]) {
    assert.deepEqual(
      helpFigures[name].marks.map((mark) => mark.n),
      expectedMarks[name],
      `${name} 강조 번호`
    );
  }
});

test('앱 캡처 PNG 는 모두 그림 목록에 있고(포털 사진 yu-* 제외), 모든 그림이 데스크톱 · 모바일 짝으로 도움말에 쓰인다', async () => {
  const files = (await readdir(helpImageDir)).filter((file) => file.endsWith('.png') && !file.startsWith('yu-'));
  assert.deepEqual(files.map((file) => file.replace(/\.png$/, '')).sort(), Object.keys(helpFigures).sort());
  const figures = [...html.matchAll(/<figure[^>]*>(.*?)<\/figure>/g)].map((m) => m[1]);
  for (const name of Object.keys(helpFigures).filter((n) => !n.endsWith('-mobile'))) {
    const figure = figures.find((f) => f.includes(`%2Fhelp%2F${name}.png`));
    assert.ok(figure, `${name} 가 도움말에 없다`);
    assert.ok(figure.includes(`%2Fhelp%2F${name}-mobile.png`), `${name} 그림에 모바일 그림이 없다`);
  }
});

test('목차 항목과 섹션 id · 제목이 하나도 빠짐없이 같은 순서로 짝이 맞다', () => {
  const sectionIds = [...html.matchAll(/<section id="([^"]+)" aria-labelledby="\1-title"/g)].map((m) => m[1]);
  const tocIds = [...html.matchAll(/<a href="#([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(sectionIds, helpSections.map((section) => section.id));
  assert.deepEqual(tocIds, sectionIds);
  for (const section of helpSections) {
    assert.ok(html.includes(`id="${section.id}-title" tabindex="-1"`), `${section.id} 제목에 포커스할 수 있어야 한다`);
    assert.match(html, new RegExp(`id="${section.id}-title"[^>]*>${section.label}</h2>`));
  }
});

test('강조가 있는 그림 바로 앞의 단계 목록에 그 그림의 강조 번호가 모두 있다', () => {
  // 문서 순서대로 단계 목록(시작 번호 · 개수)과 그림을 읽는다
  const tokens = [...html.matchAll(/<ol start="(\d+)"[^>]*>(.*?)<\/ol>|<figure[^>]*>(.*?)<\/figure>/g)];
  let lastSteps: number[] = [];
  const checked: string[] = [];
  for (const token of tokens) {
    if (token[1]) {
      const start = Number(token[1]);
      const count = (token[2].match(/<li/g) ?? []).length;
      lastSteps = Array.from({ length: count }, (_, index) => start + index);
      continue;
    }
    const names = (Object.keys(expectedMarks) as FigureName[]).filter((name) =>
      token[3].includes(`%2Fhelp%2F${name}.png`)
    );
    for (const name of names) {
      for (const n of expectedMarks[name]) {
        assert.ok(lastSteps.includes(n), `${name} 강조 ${n} 에 맞는 단계가 바로 앞에 없다 (${lastSteps})`);
      }
      if (expectedMarks[name].length > 0) checked.push(name);
    }
  }
  assert.deepEqual(
    checked.sort(),
    (Object.keys(expectedMarks) as FigureName[]).filter((name) => expectedMarks[name].length > 0).sort(),
    '강조가 있는 그림을 모두 확인해야 한다'
  );
});

/**
 * 본문이 굵게 인용한 화면 이름 → 그 이름이 실제로 보이는 화면의 소스 (모두에 있어야 한다).
 * 소스를 TypeScript 로 파싱해 문자열 리터럴 · 템플릿 리터럴 조각 · JSX 글자에서만 찾는다 — 주석에 남은 옛 이름은 세지 않는다.
 * 그 글자 전체(JSX 글자는 줄 하나 전체)가 이름과 같아야 한다(긴 이름의 일부로 들어 있는 것은 세지 않는다).
 */
const ONBOARDING = 'src/app/(dashboard)/onboarding/page.tsx';
const PLANNER = 'src/app/(dashboard)/planner/page.tsx';
const ROADMAP = 'src/app/(dashboard)/planner/_components/PlannerRoadmap.tsx';
const MOBILE_VIEW = 'src/app/(dashboard)/planner/_components/MobileSemesterView.tsx';
const CATALOG = 'src/components/features/CourseCatalog.tsx';
const SUMMARY = 'src/components/features/RequirementsSummary.tsx';
const BANNER = 'src/components/features/CurrentSemesterBanner.tsx';
/** 초기 설정 · 요건 수정의 칸 묶음 제목 · 칸 이름은 이름표 모듈에 있다 (두 화면이 이 모듈로 그리는 것은 tests/credit-field-names.test.ts 가 확인한다) */
const CREDIT_NAMES = 'src/lib/creditFieldNames.ts';
const nameSources: Record<string, string[]> = {
  '초기 설정': [ONBOARDING],
  학과: [ONBOARDING],
  입학연도: [ONBOARDING],
  '수강 중인 학기': [ONBOARDING, PLANNER],
  '복수전공 / 부전공': [ONBOARDING],
  다음: [ONBOARDING],
  '졸업 요건 설정': [ONBOARDING],
  '기준 연도': [ONBOARDING],
  '졸업 기준': [CREDIT_NAMES],
  '기이수 학점': [CREDIT_NAMES],
  완료: [ONBOARDING],
  '요건 수정': [SUMMARY],
  '수강 계획': ['src/app/(dashboard)/menu/_lib/navigation.ts'],
  '학기 추가': [ROADMAP, MOBILE_VIEW],
  '전체 학기 보기': [PLANNER],
  '과목 리스트': [CATALOG],
  '과목 추가': [MOBILE_VIEW],
  추가됨: [CATALOG],
  '실행 취소': [PLANNER],
  공통: [CATALOG],
  '커스텀 과목 만들기': [CATALOG],
  '학기 삭제': ['src/components/features/SemesterColumn.tsx'],
  내보내기: [PLANNER],
  'PNG 이미지': [PLANNER],
  'PDF 문서': [PLANNER],
  '수강 중인 학기를 골라 주세요': [BANNER],
  '이대로 시작': [BANNER],
  미이수: ['src/components/ui/StatusChip.tsx'],
  '계획 반영 시': [SUMMARY],
  '익명 수강계획 열람': ['src/app/(dashboard)/statistics/page.tsx'],
  '전공 설정': ['src/app/(dashboard)/profile/page.tsx'],
  가져오기: ['src/components/providers/GuestPlanImportPrompt.tsx'],
};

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

test('본문이 인용한 화면 이름은 모두 그 화면의 소스에 글자 그대로 있다 (주석 제외)', async () => {
  const names = [...new Set([...html.matchAll(/<b class="font-semibold text-ink">([^<]+)<\/b>/g)].map((m) => m[1]))];
  assert.deepEqual([...names].sort(), Object.keys(nameSources).sort(), '인용한 이름 목록이 표와 다르다');
  const missing: string[] = [];
  for (const name of names) {
    for (const file of nameSources[name]) {
      const source = await readFile(path.join(root, file), 'utf8');
      if (!sourceTexts(file, source).has(name)) missing.push(`${name} @ ${file}`);
    }
  }
  assert.deepEqual(missing, [], '그 화면의 소스(문자열 · JSX 글자)에 없는 이름');
});

test('본문 문구는 해요체다 (~합니다 · ~하세요 없음)', () => {
  const text = html.replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(text, /니다[.\s]|하세요/);
});
