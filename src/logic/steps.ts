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

export const stepsCheck = (commits: Commit[]): StepsReport => {
  void commits;
  return { lines: [] };
};
