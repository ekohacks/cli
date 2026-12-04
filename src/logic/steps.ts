import type { Commit } from '../infrastructure/git.ts';

export type StepKind = 'red' | 'green' | 'neutral';

export interface StepLine {
  hash: string;
  subject: string;
  kind: StepKind;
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

export const stepsCheck = (commits: Commit[]): StepsReport => ({
  lines: commits.map(({ hash, subject }) => ({ hash, subject, kind: kindOf(subject) })),
});
