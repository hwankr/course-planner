import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import test from 'node:test';

// 라우트는 소스 텍스트로 확인한다 (이 저장소의 라우트 테스트 방식 — getServerSession 은 Next 요청 밖에서 부를 수 없다).
// 라우트는 인증 · 입력 검증 · 서비스 호출 · 응답만 한다. 규칙은 서비스 테스트와 규칙 테스트가 덮는다.

const source = (path: string) => readFile(resolve(process.cwd(), path), 'utf8');
const NEW_ROUTE = 'src/app/api/plans/[id]/current-semester/route.ts';
const STATUS_ROUTE = 'src/app/api/plans/[id]/courses/status/route.ts';
const ONBOARDING_ROUTE = 'src/app/api/onboarding/complete/route.ts';

test('the current-semester route starts with the @api-separable block', async () => {
  const text = await source(NEW_ROUTE);
  assert.match(
    text,
    /^\/\*\*\n \* @api-separable\n \* @endpoint PATCH \/api\/plans\/:id\/current-semester[^\n]*\n \* @service planService\.setCurrentSemester\n \* @migration-notes Express 변환 시: app\.patch\('\/api\/plans\/:id\/current-semester', \.\.\.\)\n \*\//
  );
  assert.match(text, /export async function PATCH\(request: Request, \{ params \}: RouteParams\)/);
  assert.doesNotMatch(text, /export async function (GET|POST|PUT|DELETE)/);
});

test('the current-semester route checks the session, the id and ownership before parsing the body', async () => {
  const text = await source(NEW_ROUTE);
  const order = [
    /const session = await getServerSession\(authOptions\);\s*if \(!session\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: '로그인이 필요해요\.' \},\s*\{ status: 401 \}/,
    /if \(!isValidObjectId\(id\)\) return invalidIdResponse\('계획 ID'\);/,
    /const existingPlan = await planService\.findById\(id\);\s*if \(!existingPlan\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: '계획을 찾을 수 없어요\.' \},\s*\{ status: 404 \}/,
    /if \(existingPlan\.user\.toString\(\) !== session\.user\.id\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: '접근 권한이 없어요\.' \},\s*\{ status: 403 \}/,
    /const currentSemester = currentSemesterSchema\.parse\(body\);/,
    /const updatedPlan = await planService\.setCurrentSemester\(id, currentSemester\);/,
    /return NextResponse\.json\(\{\s*success: true,\s*data: updatedPlan,/,
  ];
  let from = 0;
  for (const pattern of order) {
    const match = pattern.exec(text.slice(from));
    assert.ok(match, `missing or out of order: ${pattern}`);
    from += match.index + match[0].length;
  }
  // 서비스가 null 이면 404
  assert.match(text, /if \(!updatedPlan\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: '계획을 찾을 수 없어요\.' \},\s*\{ status: 404 \}/);
});

test('the current-semester route validates the body as a CurrentSemester and maps input errors to 400', async () => {
  const text = await source(NEW_ROUTE);
  assert.match(text, /z\.discriminatedUnion\(\s*'kind',/);
  assert.match(text, /kind: z\.literal\('semester'\),\s*year: z\.number\([^)]*\)\.int\([^)]*\)\.min\(1, [^)]*\)\.max\(6, [^)]*\),\s*term: z\.enum\(\['spring', 'fall'\]/);
  assert.match(text, /z\.object\(\{ kind: z\.literal\('done'\) \}\)/);
  // JSON 이 아닌 본문도 400
  assert.match(text, /await request\.json\(\)\.catch\(\(\) => undefined\)/);
  assert.match(text, /if \(error instanceof PlanInputError\) \{\s*return NextResponse\.json\(\{ success: false, error: error\.message \}, \{ status: 400 \}\);/);
  assert.match(text, /if \(error instanceof z\.ZodError\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: error\.issues\[0\]\?\.message \|\| INVALID_CURRENT_SEMESTER \},\s*\{ status: 400 \}/);
  assert.match(text, /Sentry\.captureException\(error\);\s*return NextResponse\.json\(\s*\{ success: false, error: '[^']+' \},\s*\{ status: 500 \}/);
  // 라우트에 규칙이 없다
  assert.doesNotMatch(text, /applyCurrentSemester|statusFor|semesterPosition|\.save\(/);
});

test('the course status route returns PlanInputError as 400 with its message', async () => {
  const text = await source(STATUS_ROUTE);
  assert.match(text, /import \{ PlanInputError \} from '@\/services\/plan\.service';/);
  const catchBlock = text.slice(text.indexOf('} catch (error) {'));
  const planInput = catchBlock.search(/if \(error instanceof PlanInputError\) \{\s*return NextResponse\.json\(\{ success: false, error: error\.message \}, \{ status: 400 \}\);/);
  const sentry = catchBlock.indexOf('Sentry.captureException(error);');
  assert.ok(planInput >= 0, 'PlanInputError branch');
  assert.ok(planInput < sentry, 'before the 500 fallback');
  // 서비스 호출은 그대로
  assert.match(text, /planService\.updateCourseStatus\(\s*id, year, term, courseId, status, grade\s*\)/);
});

test('the onboarding route accepts an optional currentSemester and passes the parsed body to the service', async () => {
  const text = await source(ONBOARDING_ROUTE);
  assert.match(text, /const currentSemesterSchema = z\.discriminatedUnion\(\s*'kind',/);
  assert.match(text, /\n  currentSemester: currentSemesterSchema\.optional\(\),\n\}\)/);
  assert.match(text, /onboardingService\.completeOnboarding\(\s*session\.user\.id,\s*parsed\.data\s*\)/);
});

test('the guest import prompt runs runGuestPlanImport (its behaviour is run in current-semester-import.test.ts) and keeps the finish steps', async () => {
  const text = await source('src/components/providers/GuestPlanImportPrompt.tsx');
  const importPlan = text.slice(text.indexOf('const importPlan = async () => {'), text.indexOf('if (!open) return null;'));
  const order = [
    /sessionStorage\.setItem\(progressKey, JSON\.stringify\(progress\)\)/,
    /const current = await runGuestPlanImport\(\{/,
    /queryClient\.setQueryData\(planKeys\.detail\('my'\), current\);/,
    /clearGuest\(\);/,
    /개 과목을 가져왔어요\./,
  ];
  let from = 0;
  for (const pattern of order) {
    const match = pattern.exec(importPlan.slice(from));
    assert.ok(match, `missing or out of order: ${pattern}`);
    from += match.index + match[0].length;
  }
  // 실패 안내 문구는 그대로
  assert.match(importPlan, /\$\{counts\.imported\}개 과목 처리 후 중단됐어요\. \$\{cause instanceof Error \? cause\.message : '다시 시도해주세요\.'\} 비회원 원본은 보관되며 다시 가져올 수 있어요\./);
});

// ============================================
// 성적 (grade) — 상태 변경 라우트의 입력 검증
// ============================================

/** 라우트 소스의 updateStatusSchema 를 그대로 꺼내 실행한다 (라우트 파일은 Next 요청 밖에서 불러 쓸 수 없다) */
async function statusRouteSchema() {
  const [text, { z }, grades] = await Promise.all([source(STATUS_ROUTE), import('zod'), import('../src/lib/grades')]);
  const start = text.indexOf('const updateStatusSchema = ');
  const end = text.indexOf('\n});', start);
  assert.ok(start >= 0 && end > start, 'updateStatusSchema');
  const expression = text.slice(start + 'const updateStatusSchema = '.length, end + '\n})'.length);
  return new Function('z', 'GRADES', 'GRADE_INVALID', `return ${expression};`)(z, grades.GRADES, grades.GRADE_INVALID) as import('zod').ZodType;
}

test('the course status route validates grade as one of GRADES, nullable and optional, with the user message', async () => {
  const text = await source(STATUS_ROUTE);
  assert.match(text, /import \{ GRADES, GRADE_INVALID \} from '@\/lib\/grades';/);
  assert.match(text, /\n  grade: z\.enum\(GRADES, GRADE_INVALID\)\.nullable\(\)\.optional\(\),\r?\n\}\);/);
  // 검증한 grade 를 그대로 서비스에 넘기고(null = 지움, 없음 = 그대로), 검증 실패는 첫 메시지로 400
  assert.match(text, /const \{ year, term, courseId, status, grade \} = updateStatusSchema\.parse\(body\);/);
  assert.match(text, /if \(error instanceof z\.ZodError\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: error\.issues\[0\]\.message \},\s*\{ status: 400 \}/);
  // 라우트에 성적 규칙이 없다 (상태와 맞는지는 서비스가 본다)
  assert.doesNotMatch(text, /gradeOnStatusChange|statusForGrade|effectiveGrade|\.save\(/);

  const schema = await statusRouteSchema();
  const base = { year: 1, term: 'spring', courseId: '64c000000000000000000100', status: 'completed' };
  for (const grade of ['Z', 'A', 'a+', '', ' A+', 4.5, true, {}]) {
    const result = schema.safeParse({ ...base, grade });
    assert.equal(result.success, false, JSON.stringify(grade));
    assert.equal(result.error?.issues[0]?.message, '성적 값이 올바르지 않아요.', JSON.stringify(grade));
  }
  // 값 · null 은 그대로 서비스로, 없으면 키도 없다 (상태와 맞지 않는 성적도 여기서는 통과 — 서비스가 거절한다)
  for (const grade of ['A+', 'A0', 'B+', 'B0', 'C+', 'C0', 'D+', 'D0', 'F', 'P', 'NP', null]) {
    assert.deepEqual(schema.parse({ ...base, grade }), { ...base, grade }, String(grade));
  }
  assert.deepEqual(schema.parse(base), base);
  assert.equal('grade' in (schema.parse(base) as object), false);
});
