import { describe, expect, it } from 'vitest';
import type { Commit } from '../../src/infrastructure/git.ts';
import { stepsCheck } from '../../src/logic/steps.ts';

const commit = (subject: string, files: Commit['files'] = []): Commit => ({
  hash: subject.length.toString(16).padStart(40, '0'),
  subject,
  files,
});

describe('stepsCheck', () => {
  it('gives every commit a kind from the type in its subject', () => {
    const report = stepsCheck([
      commit('test(gate): a backslash-continued line is one line'),
      commit('feat(gate): join backslash-continued lines'),
      commit('fix!: ship stops when main does not carry the version'),
      commit('refactor(git): one parser for real and null'),
      commit('chore: release 0.8.0'),
      commit('docs(stories): story 17'),
      commit('style: prettier'),
      commit('ci: run the gate'),
      commit('build: emit to dist'),
    ]);

    expect(report.lines.map(({ subject, kind }) => [subject.split(':')[0], kind])).toEqual([
      ['test(gate)', 'red'],
      ['feat(gate)', 'green'],
      ['fix!', 'green'],
      ['refactor(git)', 'neutral'],
      ['chore', 'neutral'],
      ['docs(stories)', 'neutral'],
      ['style', 'neutral'],
      ['ci', 'neutral'],
      ['build', 'neutral'],
    ]);
  });
});
