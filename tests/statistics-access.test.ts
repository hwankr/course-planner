import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// 익명 수강계획 API 는 회원 전용이고 학과는 세션의 값만 쓴다. 학과 통계 API 는 비회원도 학과를 골라 본다.
// 라우트는 소스 텍스트로 확인한다 (이 저장소의 라우트 테스트 방식 — getServerSession 은 Next 요청 밖에서 부를 수 없다).
// 주석 속 글자에 속지 않도록 주석을 지운 코드로 확인한다 (위치는 그대로 — 지운 자리는 공백).

const LIST_ROUTE = 'src/app/api/statistics/anonymous-plans/route.ts';
const DETAIL_ROUTE = 'src/app/api/statistics/anonymous-plans/[anonymousId]/route.ts';
const DEPARTMENT_ROUTE = 'src/app/api/statistics/department/route.ts';
const HOOK = 'src/hooks/useStatistics.ts';
const PAGE = 'src/app/(dashboard)/statistics/page.tsx';
const ALL_PLANS_MODAL = 'src/components/features/AllPlansModal.tsx';
const PLAN_MODAL = 'src/components/features/AnonymousPlanModal.tsx';

const read = (path: string) => readFile(resolve(process.cwd(), path), 'utf8');

function parse(path: string, text: string) {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, path.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
}

/** 주석만 공백으로 바꾼 코드 (JSX 글자는 주석이 아니다) */
async function code(path: string) {
  const text = await read(path);
  const file = parse(path, text);
  const chars = text.split('');
  const blank = (ranges: ts.CommentRange[] | undefined) => {
    for (const range of ranges ?? []) {
      for (let i = range.pos; i < range.end; i++) if (chars[i] !== '\n' && chars[i] !== '\r') chars[i] = ' ';
    }
  };
  const visit = (node: ts.Node) => {
    if (node.kind !== ts.SyntaxKind.JsxText) {
      blank(ts.getLeadingCommentRanges(text, node.pos));
      blank(ts.getTrailingCommentRanges(text, node.end));
    }
    node.getChildren(file).forEach(visit);
  };
  visit(file);
  return chars.join('');
}

/** 머리 주석 블록 (주석 그 자체를 확인할 때만) */
async function header(path: string) {
  const text = await read(path);
  const match = /^\/\*\*[\s\S]*?\*\//.exec(text);
  assert.ok(match, `${path}: @api-separable 머리 주석`);
  return match[0];
}

function inOrder(text: string, patterns: RegExp[]) {
  let from = 0;
  for (const pattern of patterns) {
    const match = pattern.exec(text.slice(from));
    assert.ok(match, `missing or out of order: ${pattern}`);
    from += match.index + match[0].length;
  }
}

const UNAUTHORIZED = /const session = await getServerSession\(authOptions\);\s*if \(!session\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: '로그인이 필요해요\.' \},\s*\{ status: 401 \}\s*\);\s*\}/;
const SESSION_DEPARTMENT = /const departmentId = session\.user\.department;/;
const DEPARTMENT_NOT_SET = /if \(!departmentId\) \{\s*return NextResponse\.json\(\s*\{\s*success: false,\s*error: '학과를 설정해주세요\.',\s*code: 'DEPARTMENT_NOT_SET',\s*redirectTo: '\/profile',\s*\},\s*\{ status: 400 \}\s*\);\s*\}/;

for (const [path, service, call] of [
  [LIST_ROUTE, 'getAnonymousPlans', /await statisticsService\.getAnonymousPlans\(\s*departmentId,\s*page,\s*limit\s*\)/],
  [DETAIL_ROUTE, 'getAnonymousPlanDetail', /await statisticsService\.getAnonymousPlanDetail\(\s*anonymousId,\s*departmentId\s*\)/],
] as const) {
  test(`${path}: no session → 401 before anything else, then department → 400, then the service`, async () => {
    const text = await code(path);
    inOrder(text, [UNAUTHORIZED, SESSION_DEPARTMENT, DEPARTMENT_NOT_SET, call]);
    // 서비스 호출은 하나뿐이고, 세션 검사보다 앞에 아무것도 부르지 않는다
    assert.equal(text.match(/statisticsService\.\w+\(/g)?.length, 1);
    assert.ok(text.indexOf(`statisticsService.${service}(`) > text.search(UNAUTHORIZED));
    const beforeSession = text.slice(text.indexOf('export async function GET'), text.search(UNAUTHORIZED));
    assert.doesNotMatch(beforeSession, /await (?!getServerSession)/);
    // 세션이 있다고 확인한 뒤에는 선택적 접근이 필요 없다 (없는 세션으로 흘러가는 길이 없다)
    assert.doesNotMatch(text, /session\?\./);
  });

  test(`${path}: reads no departmentId from the query — only the session's department`, async () => {
    const text = await code(path);
    assert.doesNotMatch(text, /['"`]departmentId['"`]/);
    assert.doesNotMatch(text, /searchParams\.get\(\s*['"`]department/);
    assert.equal(text.match(/const departmentId = /g)?.length, 1);
    const head = await header(path);
    assert.match(head, /\n \* @access authenticated\n/);
    assert.match(head, /@migration-notes [^\n]*인증 미들웨어 필수[^\n]*토큰의 department/);
    assert.doesNotMatch(head, /public|optional|게스트/);
  });
}

test('the list route keeps its page · limit query', async () => {
  const text = await code(LIST_ROUTE);
  assert.match(text, /const page = Math\.max\(1, parseInt\(searchParams\.get\('page'\) \|\| '1', 10\)\);/);
  assert.match(text, /const limit = Math\.min\(20, Math\.max\(1, parseInt\(searchParams\.get\('limit'\) \|\| '10', 10\)\)\);/);
});

test('the department statistics route stays public: departmentId query or the session, one argument to the service', async () => {
  const text = await code(DEPARTMENT_ROUTE);
  assert.doesNotMatch(text, /status: 401/);
  assert.doesNotMatch(text, /if \(!session\)/);
  inOrder(text, [
    /const session = await getServerSession\(authOptions\);/,
    /const departmentId = searchParams\.get\('departmentId'\) \|\| session\?\.user\?\.department;/,
    DEPARTMENT_NOT_SET,
    /const stats = await statisticsService\.getDepartmentCourseStats\(departmentId\);/,
  ]);
});

test('the statistics service takes no requester to exclude', async () => {
  const text = await code('src/services/statistics.service.ts');
  assert.match(text, /async function getDepartmentCourseStats\(\s*departmentId: string\s*\)/);
  assert.match(text, /async function getAnonymousPlans\(\s*departmentId: string,\s*page: number,\s*limit: number\s*\)/);
  assert.doesNotMatch(await read('src/services/statistics.service.ts'), /exclude/i);
});

test('plan query keys carry no department', async () => {
  const { statisticsKeys } = await import('../src/hooks/useStatistics');
  assert.deepEqual(statisticsKeys.plans(1, 3), ['statistics', 'plans', { page: 1, limit: 3 }]);
  assert.deepEqual(statisticsKeys.plans(), ['statistics', 'plans', { page: 1, limit: 10 }]);
  assert.deepEqual(statisticsKeys.allPlans(9), ['statistics', 'plans', 'infinite', 9]);
  assert.deepEqual(statisticsKeys.planDetail('abc'), ['statistics', 'plan', 'abc']);
  // 404 때 무효화하는 'plans' 접두어가 첫 쪽 목록과 전체 보기를 모두 덮는다
  for (const key of [statisticsKeys.plans(1, 3), statisticsKeys.allPlans(9)]) {
    assert.deepEqual(key.slice(0, 2), ['statistics', 'plans']);
  }
  // 학과 통계 키는 그대로 학과를 갖는다
  assert.deepEqual(statisticsKeys.department('d1'), ['statistics', 'department', 'd1']);
});

test('plan requests from the hook carry no department, and 401 is not retried', async () => {
  const text = await code(HOOK);
  const file = parse(HOOK, text);
  const fn = (name: string) => {
    const node = file.statements.find((s): s is ts.FunctionDeclaration => ts.isFunctionDeclaration(s) && s.name?.text === name);
    assert.ok(node, name);
    return node.getText(file);
  };
  for (const name of ['fetchAnonymousPlans', 'fetchAnonymousPlanDetail', 'useAnonymousPlans', 'useAllAnonymousPlans', 'useAnonymousPlanDetail']) {
    assert.doesNotMatch(fn(name), /department/i, name);
  }
  const list = fn('fetchAnonymousPlans');
  assert.match(list, /const params = new URLSearchParams\(\{ page: String\(page\), limit: String\(limit\) \}\);/);
  assert.doesNotMatch(list, /params\.(append|set)\(/);
  assert.match(list, /fetch\(\s*`\/api\/statistics\/anonymous-plans\?\$\{params\.toString\(\)\}`\s*\)/);
  assert.match(list, /error\.status = response\.status;/);
  assert.match(fn('fetchAnonymousPlanDetail'), /fetch\(\s*`\/api\/statistics\/anonymous-plans\/\$\{anonymousId\}`\s*\)/);
  // 상세의 401 · 404 분기와 404 때의 목록 무효화는 이 상태 값을 본다
  assert.match(fn('fetchAnonymousPlanDetail'), /error\.status = response\.status;/);

  // 훅이 실제로 쓰는 키가 키 모음에 이어져 있다 (404 무효화의 'plans' 접두어가 목록 · 전체 보기를 덮는다)
  const firstQueryKey = (name: string) => fn(name).match(/queryKey: [^\n]*/)?.[0];
  assert.equal(firstQueryKey('useAnonymousPlans'), 'queryKey: statisticsKeys.plans(page, limit),');
  assert.equal(firstQueryKey('useAllAnonymousPlans'), 'queryKey: statisticsKeys.allPlans(limit),');
  assert.equal(firstQueryKey('useAnonymousPlanDetail'), "queryKey: statisticsKeys.planDetail(anonymousId || ''),");

  assert.match(fn('useAnonymousPlans'), /^export function useAnonymousPlans\(page: number = 1, limit: number = 10, enabled: boolean = true\)/);
  assert.match(fn('useAllAnonymousPlans'), /^export function useAllAnonymousPlans\(enabled: boolean = true\)/);
  assert.match(fn('useAnonymousPlanDetail'), /^export function useAnonymousPlanDetail\(anonymousId: string \| null\)/);
  assert.match(fn('useAnonymousPlans'), /retry: retryUnlessStatus\(401\),/);
  assert.match(fn('useAllAnonymousPlans'), /retry: retryUnlessStatus\(401\),/);
  assert.match(fn('useAnonymousPlanDetail'), /retry: retryUnlessStatus\(401, 404\),/);
  assert.match(fn('useAnonymousPlanDetail'), /if \(error\?\.status === 404\) \{\s*queryClient\.invalidateQueries\(\{ queryKey: \[\.\.\.statisticsKeys\.all, 'plans'\] \}\);/);
  assert.match(text, /const retryUnlessStatus = \(\.\.\.statuses: number\[\]\) =>\s*\(failureCount: number, error: StatisticsError\) =>\s*!statuses\.includes\(error\?\.status \?\? 0\) && failureCount < 3;/);
});

test('the statistics page asks for anonymous plans only as a confirmed member and passes no department to the dialogs', async () => {
  const page = await code(PAGE);
  assert.match(page, /const \{ isGuest, isAuthenticated, isLoading: authLoading, loginWithGoogle \} = useAuth\(\);/);
  assert.match(page, /const isMember = isAuthenticated && !isGuest;/);
  assert.match(page, /\} = useAnonymousPlans\(1, 3, isMember\);/);
  assert.match(page, /const plansNeedLogin = isGuest \|\| \(!authLoading && !isAuthenticated\) \|\| \(plansError && plansErrorObj\?\.status === 401\);/);
  // 로그인 안내 → 뼈대(세션 확인 중 · 불러오는 중) → 오류 → 빈 상태 순서
  inOrder(page, [/\{plansNeedLogin \? \(/, /\) : authLoading \|\| plansLoading \? \(/, /\) : plansError \? \(/, /\) : plans\.length === 0 \? \(/]);
  assert.match(page, /\{isMember && selectedPlanId && \(\s*<AnonymousPlanModal/);
  assert.match(page, /\{isMember && isAllPlansModalOpen && \(\s*<AllPlansModal/);
  // 학과 id 는 학과 통계 요청에만
  assert.equal(page.match(/effectiveDepartmentId/g)?.length, 2);
  assert.match(page, /useDepartmentStats\(effectiveDepartmentId\)/);
  for (const path of [PAGE, ALL_PLANS_MODAL, PLAN_MODAL]) {
    const text = await code(path);
    assert.doesNotMatch(text, /departmentId=\{/, path);
  }
  for (const path of [ALL_PLANS_MODAL, PLAN_MODAL]) {
    assert.doesNotMatch(await code(path), /departmentId/, path);
  }
  assert.match(await code(ALL_PLANS_MODAL), /useAllAnonymousPlans\(isOpen\)/);
  assert.match(await code(PLAN_MODAL), /useAnonymousPlanDetail\(isOpen \? anonymousId : null\)/);
});
