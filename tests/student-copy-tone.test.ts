import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import ts from 'typescript';

// 학생이 보는 화면과 거기에 뜨는 오류 · 알림 메시지는 해요체다.
// 대상 파일의 문자열 · 템플릿 · JSX 글자에 합니다체 끝맺음(~습니다 · ~합니다 · ~됩니다 · ~입니다 · ~십시오 · ~시겠습니까 …)이 들어오면 실패한다.
// 주석, console.* 인자, 타입만 있는 선언(type · interface · declare · 타입 자리)은 보지 않는다. '~하세요 · ~해 주세요 · ~인가요?'는 해요체라 통과한다.

const root = path.resolve(__dirname, '..');

/**
 * 대상 — 학생이 보는 화면과 거기에 뜨는 글이 있는 곳(스펙 T4 A 의 목록).
 * 화면 · 컴포넌트 · 훅 · 스토어, 메타데이터(루트 layout 의 title/description, manifest 의 앱 이름 · 설명),
 * 오류 · 알림 메시지가 나오는 src/lib · 관리자용이 아닌 API 라우트 · 서비스 · 모델.
 */
const TARGET_FILES = ['src/app/page.tsx', 'src/app/layout.tsx', 'src/app/manifest.ts', 'src/app/error.tsx', 'src/app/global-error.tsx', 'src/app/not-found.tsx'];
const TARGET_DIRS = ['src/app/_components/', 'src/app/(auth)/', 'src/app/(dashboard)/', 'src/app/api/', 'src/components/', 'src/hooks/', 'src/stores/', 'src/lib/', 'src/services/', 'src/models/'];

/** 대상 폴더 안이지만 대상이 아닌 곳 */
const EXCLUDED_IN_TARGET: { prefix: string; reason: string }[] = [
  { prefix: 'src/app/(dashboard)/admin/', reason: '관리자 화면(스펙 A 대상 아님)' },
  { prefix: 'src/app/api/admin/', reason: '관리자 API(스펙 A 대상 아님)' },
  { prefix: 'src/lib/db/', reason: 'DB 연결 코드 — 학생 화면에 뜨는 글이 없다(BRIEF 가 고치지 못하게 막은 곳)' },
];

/** src 안의 나머지 — 화면에 뜨는 글이 없는 곳. 새 파일 · 폴더가 생기면 대상인지 정해 위 목록이나 여기에 넣는다 */
const NOT_TARGET: { prefix: string; reason: string }[] = [
  { prefix: 'src/app/(legal)/', reason: '이용약관 · 개인정보처리방침(스펙 A 대상 아님)' },
  { prefix: 'src/types/', reason: '타입 선언 — 실행 코드에 남지 않는다' },
  { prefix: 'src/scripts/', reason: '시드 스크립트 — 화면이 아님' },
  { prefix: 'src/middleware.ts', reason: '경로 보호 — 글자를 보여 주지 않는다' },
  { prefix: 'src/instrumentation.ts', reason: '서버 계측 · 로그' },
  { prefix: 'src/instrumentation-client.ts', reason: '브라우저 계측(Sentry)' },
];

const inScope = (name: string) =>
  (TARGET_FILES.includes(name) || TARGET_DIRS.some((dir) => name.startsWith(dir))) && !EXCLUDED_IN_TARGET.some((x) => name.startsWith(x.prefix));

/** 받침이 ㅂ 인 음절 + 니다/니까/시다/시오 — 습니다 · 합니다 · 됩니다 · 입니다 · 갑니다 · 시겠습니까 · 합시다 · 십시오 */
function formalEndings(text: string): string[] {
  const found: string[] = [];
  const chars = [...text];
  for (let i = 0; i < chars.length - 2; i += 1) {
    const code = chars[i].codePointAt(0)!;
    const bieup = code >= 0xac00 && code <= 0xd7a3 && (code - 0xac00) % 28 === 17;
    const next = chars[i + 1] + chars[i + 2];
    if (bieup && ['니다', '니까', '시다', '시오'].includes(next)) found.push(chars.slice(Math.max(0, i - 4), i + 3).join(''));
  }
  return found;
}

const parse = (file: string, source: string) =>
  ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

function fullText(node: ts.Node, sf: ts.SourceFile): string {
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((s) => '${' + s.expression.getText(sf) + '}' + s.literal.text).join('');
  }
  if (ts.isJsxText(node)) return node.text.replace(/\s+/g, ' ').trim();
  return (node as ts.StringLiteral).text;
}

function insideConsole(node: ts.Node): boolean {
  for (let cur = node.parent; cur; cur = cur.parent) {
    if (ts.isCallExpression(cur) && /^console\./.test(cur.expression.getText())) return true;
  }
  return false;
}

/** 타입만 있는 선언 — JavaScript 로 바뀌면 사라져 화면에 뜰 수 없다 */
function typeOnly(node: ts.Node): boolean {
  if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) || ts.isTypeNode(node)) return true;
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === ts.SyntaxKind.DeclareKeyword);
}

/** 파일 하나에서 합니다체 끝맺음이 든 글자 (주석 · console · 타입만 있는 선언 제외) */
function formalTexts(file: string, source: string): { line: number; text: string; endings: string[] }[] {
  if (file.endsWith('.d.ts')) return [];
  const sf = parse(file, source);
  const found: { line: number; text: string; endings: string[] }[] = [];
  const visit = (node: ts.Node) => {
    if (typeOnly(node)) return;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isJsxText(node)) {
      const text = fullText(node, sf);
      const endings = formalEndings(text);
      if (endings.length && !insideConsole(node)) found.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text, endings });
    } else if (ts.isTemplateExpression(node)) {
      const pieces = [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('\u0000');
      if (formalEndings(pieces).length && !insideConsole(node)) {
        const text = fullText(node, sf);
        found.push({ line: sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1, text, endings: formalEndings(pieces) });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/* ---------- 테스트 ---------- */

async function sourceFiles(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await sourceFiles(full)));
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const rel = (file: string) => path.relative(root, file).split(path.sep).join('/');

test('끝맺음 검사: 합니다체는 잡고, 해요체 · 명령 · 물음 · 주석 · console · 타입만 있는 선언은 통과시킨다', () => {
  for (const formal of ['저장되었습니다.', '로그인이 필요합니다.', '삭제됩니다', '잘못된 요청입니다.', '다시 시도하십시오.', '삭제하시겠습니까?', '이미 있습니다', '함께 갑니다', '시작합시다']) {
    assert.ok(formalEndings(formal).length > 0, `${formal} 를 잡아야 한다`);
  }
  for (const polite of ['저장됐어요.', '로그인이 필요해요.', '다시 시도해 주세요.', '입력하세요.', '이 계획이 맞나요?', '학기인가요?', '삭제할까요?', '저장하는 중...', '다음']) {
    assert.deepEqual(formalEndings(polite), [], `${polite} 는 해요체다`);
  }
  const sample = [
    "// 주석의 '저장되었습니다' 는 보지 않는다",
    "/** 이것도 주석입니다 */",
    "console.error('로그는 보지 않습니다');",
    "const a = '저장되었습니다.';",
    'const b = `과목 ${n}개가 있습니다.`;',
    'const c = <p title="삭제하시겠습니까?">계획을 불러오지 못했습니다.</p>;',
    "const d = '다시 시도해 주세요.';",
    "type Note = '검증이 끝났습니다.';",
    "interface Shape { label: '삭제됩니다'; }",
    "declare const notice: '저장되었습니다';",
    "const e = value as '확인했습니다';",
    "const f: { kind: '완료했습니다' } = make('만들었습니다.');",
  ].join('\n');
  assert.deepEqual(
    formalTexts('sample.tsx', sample).map((f) => [f.line, f.text]),
    [
      [4, '저장되었습니다.'],
      [5, '과목 ${n}개가 있습니다.'],
      [6, '삭제하시겠습니까?'],
      [6, '계획을 불러오지 못했습니다.'],
      [12, '만들었습니다.'],
    ]
  );
  assert.deepEqual(formalTexts('sample.d.ts', "export type T = '끝났습니다';"), []);
});

test('학생이 보는 화면 · 메시지(스펙 A 의 대상 경로)의 글자에 합니다체 끝맺음이 없다', async () => {
  const all = (await sourceFiles(path.join(root, 'src'))).map((file) => ({ file, name: rel(file) }));
  // src 의 모든 파일이 대상이거나, 대상이 아닌 이유가 적힌 곳에 있다 — 새 폴더의 학생 문구를 놓치지 않게
  const unknown = all.filter(({ name }) => !inScope(name) && !EXCLUDED_IN_TARGET.some((x) => name.startsWith(x.prefix)) && !NOT_TARGET.some((x) => name.startsWith(x.prefix)));
  assert.deepEqual(unknown.map(({ name }) => name), [], '대상인지 정하지 않은 파일 — TARGET_* 나 NOT_TARGET 에 넣는다');

  const files = all.filter(({ name }) => inScope(name));
  for (const dir of [...TARGET_DIRS, ...TARGET_FILES]) {
    assert.ok(files.some(({ name }) => name.startsWith(dir)), `${dir} 를 훑지 않았다`);
  }
  assert.ok(files.length > 200, `훑은 파일이 너무 적다: ${files.length}`);

  // 예외 없음 — 화면에 뜨지 않는 내부 오류도 해요체로 쓴다
  const problems: string[] = [];
  for (const { file, name } of files) {
    for (const found of formalTexts(name, await readFile(file, 'utf8'))) {
      problems.push(`${name}:${found.line} "${found.text}" (${found.endings.join(', ')})`);
    }
  }
  assert.deepEqual(problems, [], `합니다체 끝맺음이 남아 있다 — 해요체로 바꾼다:\n${problems.join('\n')}`);
});

test('가입 라우트가 비교하는 글자와 서비스가 던지는 글자가 같다 (이미 등록된 이메일 → 400 과 그 문구)', async () => {
  const literalIn = (source: string, file: string, pick: (node: ts.Node) => string | null) => {
    const sf = parse(file, source);
    const found: string[] = [];
    const visit = (node: ts.Node) => {
      const hit = pick(node);
      if (hit !== null) found.push(hit);
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return found;
  };
  const route = await readFile(path.join(root, 'src/app/api/auth/register/route.ts'), 'utf8');
  const service = await readFile(path.join(root, 'src/services/user.service.ts'), 'utf8');
  const compared = literalIn(route, 'route.ts', (node) =>
    ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsEqualsEqualsToken && node.left.getText() === 'error.message' && ts.isStringLiteral(node.right)
      ? node.right.text
      : null
  );
  assert.equal(compared.length, 1, '가입 라우트의 error.message 비교는 하나다');
  // userService.create 안에서 이미 있는 사용자일 때 던지는 글자
  const thrown = literalIn(service, 'user.service.ts', (node) => {
    if (!ts.isFunctionDeclaration(node) || node.name?.text !== 'create') return null;
    const texts: string[] = [];
    const walk = (n: ts.Node) => {
      if (ts.isThrowStatement(n) && n.expression && ts.isNewExpression(n.expression) && n.expression.arguments?.[0] && ts.isStringLiteral(n.expression.arguments[0])) texts.push(n.expression.arguments[0].text);
      ts.forEachChild(n, walk);
    };
    walk(node);
    return texts.join('|');
  });
  assert.deepEqual(thrown, [compared[0]], '서비스가 던지는 글자와 라우트가 비교하는 글자가 다르다');
  assert.match(route, /error\.message === '[^']+'\) \{\s*return NextResponse\.json\(\s*\{ success: false, error: error\.message \},\s*\{ status: 400 \}/);
});
