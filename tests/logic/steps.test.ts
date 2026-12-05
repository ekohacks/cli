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

  it('names the production files a red commit touches as a note, not a failure', () => {
    const report = stepsCheck([
      commit('test(gate): the specification of gate check', [
        { path: 'stories/16-gate-check.md', change: 'added' },
        { path: 'src/logic/gate.ts', change: 'added' },
        { path: 'tests/logic/gate.test.ts', change: 'added' },
      ]),
      commit('test(gate): a backslash-continued line is one line', [
        { path: 'tests/logic/gate.test.ts', change: 'modified' },
        { path: 'src/logic/beside.test.ts', change: 'added' },
      ]),
    ]);

    expect(report.lines.map(({ verdict, reason }) => ({ verdict, reason }))).toEqual([
      {
        verdict: 'note',
        reason: 'a red step that touches production: src/logic/gate.ts; check it is only a stub',
      },
      { verdict: 'pass', reason: undefined },
    ]);
  });

  it('fails a green commit that touches a test, naming the tests', () => {
    const report = stepsCheck([
      commit('test(contracts): one list of behaviour per wrapper', [
        { path: 'tests/infrastructure/gitContract.ts', change: 'added' },
      ]),
      commit('feat(contracts): the nulls answer as the real ones do', [
        { path: 'src/infrastructure/git.ts', change: 'modified' },
        { path: 'tests/infrastructure/git.integration.test.ts', change: 'modified' },
        { path: 'tests/infrastructure/gitContract.ts', change: 'modified' },
      ]),
      commit('test(ship): resume at the gate', [
        { path: 'tests/logic/ship.test.ts', change: 'modified' },
      ]),
      commit('fix(ship): resume at the gate', [
        { path: 'src/logic/ship.ts', change: 'modified' },
        { path: 'stories/10-ship-resume.md', change: 'modified' },
      ]),
    ]);

    expect(report.lines.map(({ verdict, reason }) => ({ verdict, reason }))).toEqual([
      { verdict: 'pass', reason: undefined },
      {
        verdict: 'fail',
        reason:
          'a green step that touches tests: tests/infrastructure/git.integration.test.ts, tests/infrastructure/gitContract.ts; a test is specified in its own red step',
      },
      { verdict: 'pass', reason: undefined },
      { verdict: 'pass', reason: undefined },
    ]);
  });
});
