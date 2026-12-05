import type { Commit } from '../infrastructure/git.ts';

export type StepKind = 'red' | 'green' | 'neutral';
export type StepVerdict = 'pass' | 'note' | 'fail';

export interface StepLine {
  hash: string;
  subject: string;
  kind: StepKind;
  verdict: StepVerdict;
  reason?: string;
}

export interface StepsReport {
  lines: StepLine[];
  waiting: StepLine[];
  ready: boolean;
}

// The Conventional Commits type opens the subject, before any scope or `!`: a test is the
// red step, a feature or fix the green one, and everything else moves no step.
const typeOf = (subject: string): string | undefined => /^[a-z]+/.exec(subject)?.[0];

const kindOf = (subject: string): StepKind => {
  const type = typeOf(subject);
  if (type === 'test') return 'red';
  if (type === 'feat' || type === 'fix') return 'green';
  return 'neutral';
};

// A test lives under `tests/` or beside the code as `.test.ts`; production is the rest of
// `src/`. Stories, docs and config are neither.
const isTest = (path: string): boolean => path.startsWith('tests/') || path.endsWith('.test.ts');
const isProduction = (path: string): boolean => path.startsWith('src/') && !isTest(path);

type Judgement = Pick<StepLine, 'verdict' | 'reason'>;

// A red step may add a stub so its test type-checks, and only a reader can tell a stub from
// an implementation, so production in a red commit is named, not failed. A green step
// carries no new specification: a test it touches belongs in a red step of its own. And a
// green with no red waiting for it is production nobody specified first. A refactor may move
// tests and production together, which is what a rename does, but a test file it adds is a
// red step in disguise.
const judge = (subject: string, files: Commit['files'], redWaiting: boolean): Judgement => {
  const kind = kindOf(subject);
  const paths = files.map(({ path }) => path);
  const production = paths.filter(isProduction);
  const tests = paths.filter(isTest);
  if (kind === 'red' && production.length > 0) {
    return {
      verdict: 'note',
      reason: `a red step that touches production: ${production.join(', ')}; check it is only a stub`,
    };
  }
  if (kind === 'green' && !redWaiting) {
    return {
      verdict: 'fail',
      reason: 'a green step with no red before it: production nobody specified first',
    };
  }
  if (kind === 'green' && tests.length > 0) {
    return {
      verdict: 'fail',
      reason: `a green step that touches tests: ${tests.join(', ')}; a test is specified in its own red step`,
    };
  }
  const addedTests = files
    .filter(({ path, change }) => change === 'added' && isTest(path))
    .map(({ path }) => path);
  if (typeOf(subject) === 'refactor' && addedTests.length > 0) {
    return {
      verdict: 'fail',
      reason: `a refactor that adds a test: ${addedTests.join(', ')}; a new test is a red step`,
    };
  }
  return { verdict: 'pass' };
};

// Each red pays for one green: a red waits until the next green takes it, and a green that
// finds none waiting fails. A green takes the oldest red waiting, so what still waits at the
// end is the latest reds. A branch is ready to push with no red waiting and no failure.
export const stepsCheck = (commits: Commit[]): StepsReport => {
  let redsWaiting = 0;
  const lines = commits.map(({ hash, subject, files }) => {
    const kind = kindOf(subject);
    const line = { hash, subject, kind, ...judge(subject, files, redsWaiting > 0) };
    if (kind === 'red') redsWaiting += 1;
    if (kind === 'green' && redsWaiting > 0) redsWaiting -= 1;
    return line;
  });
  const reds = lines.filter(({ kind }) => kind === 'red');
  const waiting = reds.slice(reds.length - redsWaiting);
  const ready = waiting.length === 0 && lines.every(({ verdict }) => verdict !== 'fail');
  return { lines, waiting, ready };
};

const TAGS: Record<StepVerdict, string> = { pass: 'ok  ', note: 'NOTE', fail: 'FAIL' };
const short = (hash: string): string => hash.slice(0, 7);

// What `ekohacks steps check` prints: a line per commit, the reason indented beneath any that
// is not ok, then whether the branch is ready to push and, if not, what is in the way.
export const stepsLines = (report: StepsReport): string[] => {
  const lines = report.lines.flatMap(({ hash, subject, kind, verdict, reason }) => [
    `  ${TAGS[verdict]}  ${kind.padEnd(8)} ${short(hash)} ${subject}`,
    ...(reason === undefined ? [] : [`        ${reason}`]),
  ]);
  const fails = report.lines.filter(({ verdict }) => verdict === 'fail').length;
  const inTheWay = [
    ...report.waiting.map(({ hash }) => `${short(hash)} waits for its green`),
    ...(fails === 0 ? [] : [fails === 1 ? '1 step fails' : `${fails} steps fail`]),
  ];
  const verdict = report.ready ? '  ready to push' : `  not ready to push: ${inTheWay.join('; ')}`;
  return [...lines, '', verdict];
};
