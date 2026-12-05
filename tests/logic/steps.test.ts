import { describe, expect, it } from 'vitest';
import type { Commit } from '../../src/infrastructure/git.ts';
import { stepsCheck, stepsLines } from '../../src/logic/steps.ts';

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

  it('fails a green commit with no red before it, and each red pays for one green', () => {
    const src = (path: string): Commit['files'] => [{ path, change: 'modified' }];
    const spec = (path: string): Commit['files'] => [{ path, change: 'added' }];
    const report = stepsCheck([
      commit('feat(alias): eko, a short alias', src('src/cli.ts')),
      commit('test(gate): a continued line is one line', spec('tests/logic/gate.test.ts')),
      commit('chore(gate): format:check reads tracked files', src('package.json')),
      commit('feat(gate): join continued lines', src('src/logic/gate.ts')),
      commit('fix(gate): and a second green on the same red', src('src/logic/gate.ts')),
    ]);

    expect(report.lines.map(({ kind, verdict, reason }) => ({ kind, verdict, reason }))).toEqual([
      {
        kind: 'green',
        verdict: 'fail',
        reason: 'a green step with no red before it: production nobody specified first',
      },
      { kind: 'red', verdict: 'pass', reason: undefined },
      { kind: 'neutral', verdict: 'pass', reason: undefined },
      { kind: 'green', verdict: 'pass', reason: undefined },
      {
        kind: 'green',
        verdict: 'fail',
        reason: 'a green step with no red before it: production nobody specified first',
      },
    ]);
  });

  it('names the reds still waiting at the end, and a branch is ready only with none and no failure', () => {
    const spec: Commit['files'] = [{ path: 'tests/logic/steps.test.ts', change: 'modified' }];
    const code: Commit['files'] = [{ path: 'src/logic/steps.ts', change: 'modified' }];
    const endsOnRed = stepsCheck([
      commit('test(steps): rule (e)', spec),
      commit('feat(steps): rule (e)', code),
      commit('test(steps): rule (f)', spec),
    ]);
    const endsOnGreen = stepsCheck([
      commit('test(steps): rule (e)', spec),
      commit('feat(steps): rule (e)', code),
    ]);
    const failsOnTheWay = stepsCheck([commit('feat(steps): nobody specified this', code)]);

    expect(endsOnRed.waiting.map(({ subject }) => subject)).toEqual(['test(steps): rule (f)']);
    expect(endsOnRed.lines.at(-1)?.verdict).toBe('pass');
    expect(endsOnGreen.waiting).toEqual([]);
    expect([endsOnRed.ready, endsOnGreen.ready, failsOnTheWay.ready]).toEqual([false, true, false]);
  });

  it('fails a refactor that adds a test file, and lets one move tests and production', () => {
    const report = stepsCheck([
      commit('refactor(git): one parser for real and null', [
        { path: 'src/infrastructure/git.ts', change: 'modified' },
        { path: 'src/infrastructure/gitLog.ts', change: 'added' },
        { path: 'tests/infrastructure/gitContract.ts', change: 'modified' },
        { path: 'tests/infrastructure/gitLog.test.ts', change: 'renamed' },
      ]),
      commit('refactor(steps): split the rules', [
        { path: 'src/logic/steps.ts', change: 'modified' },
        { path: 'tests/logic/stepsRules.test.ts', change: 'added' },
      ]),
    ]);

    expect(report.lines.map(({ verdict, reason }) => ({ verdict, reason }))).toEqual([
      { verdict: 'pass', reason: undefined },
      {
        verdict: 'fail',
        reason:
          'a refactor that adds a test: tests/logic/stepsRules.test.ts; a new test is a red step',
      },
    ]);
  });

  it('prints one line per commit, a reason under any that is not ok, then whether to push', () => {
    const at = (hash: string, subject: string, files: Commit['files']): Commit => ({
      hash: hash.padEnd(40, '0'),
      subject,
      files,
    });
    const report = stepsCheck([
      at('ad8b657', 'test(gate): the specification', [
        { path: 'src/logic/gate.ts', change: 'added' },
        { path: 'tests/logic/gate.test.ts', change: 'added' },
      ]),
      at('d3006ec', 'feat(gate): gate check', [{ path: 'src/logic/gate.ts', change: 'modified' }]),
      at('83a3333', 'chore(gate): tracked files only', [
        { path: 'package.json', change: 'modified' },
      ]),
      at('fece0c2', 'feat(contracts): the nulls', [
        { path: 'tests/infrastructure/gitContract.ts', change: 'modified' },
      ]),
      at('e7f6f89', 'test(gate): a continued line', [
        { path: 'tests/logic/gate.test.ts', change: 'modified' },
      ]),
    ]);

    expect(stepsLines(report)).toEqual([
      '  NOTE  red      ad8b657 test(gate): the specification',
      '        a red step that touches production: src/logic/gate.ts; check it is only a stub',
      '  ok    green    d3006ec feat(gate): gate check',
      '  ok    neutral  83a3333 chore(gate): tracked files only',
      '  FAIL  green    fece0c2 feat(contracts): the nulls',
      '        a green step with no red before it: production nobody specified first',
      '  ok    red      e7f6f89 test(gate): a continued line',
      '',
      '  not ready to push: e7f6f89 waits for its green; 1 step fails',
    ]);
    expect(stepsLines(stepsCheck([]))).toEqual(['', '  ready to push']);
  });
});
