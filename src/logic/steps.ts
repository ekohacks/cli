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
}

// The Conventional Commits type opens the subject, before any scope or `!`: a test is the
// red step, a feature or fix the green one, and everything else moves no step.
const kindOf = (subject: string): StepKind => {
  const type = /^[a-z]+/.exec(subject)?.[0];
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
// carries no new specification: a test it touches belongs in a red step of its own.
const judge = (kind: StepKind, files: Commit['files']): Judgement => {
  const paths = files.map(({ path }) => path);
  const production = paths.filter(isProduction);
  const tests = paths.filter(isTest);
  if (kind === 'red' && production.length > 0) {
    return {
      verdict: 'note',
      reason: `a red step that touches production: ${production.join(', ')}; check it is only a stub`,
    };
  }
  if (kind === 'green' && tests.length > 0) {
    return {
      verdict: 'fail',
      reason: `a green step that touches tests: ${tests.join(', ')}; a test is specified in its own red step`,
    };
  }
  return { verdict: 'pass' };
};

export const stepsCheck = (commits: Commit[]): StepsReport => ({
  lines: commits.map(({ hash, subject, files }) => {
    const kind = kindOf(subject);
    return { hash, subject, kind, ...judge(kind, files) };
  }),
});
