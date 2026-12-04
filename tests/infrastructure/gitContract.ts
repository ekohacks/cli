import { expect, it } from 'vitest';
import type { CommitSpec, GitWrapper } from '../../src/infrastructure/git.ts';

// The behaviour every GitWrapper must honour, real or null (observatory ADR 0023, rule
// three). `make` builds a wrapper over a repository in the given state: the real side makes
// a throwaway repository with a bare origin and puts it in that state; the null is handed
// the state and must answer as that repository would, including after its own writes. What
// the null cannot see is a file another wrapper or the shell wrote, so whether a commit has
// anything to commit is the real side's own test, not the contract's.
export interface RepoState {
  branch?: string;
  dirty?: boolean;
  behindOrigin?: boolean;
  existingBranches?: string[];
  versionOnMain?: string;
  // Commits made in order on a branch `work` cut from main, which tracks `version.txt`.
  commits?: CommitSpec[];
}
export type MakeGit = (state: RepoState) => Promise<GitWrapper>;

export function gitContract(make: MakeGit): void {
  it('answers the current branch', async () => {
    const git = await make({ branch: 'release/v0.5.0' });

    expect(await git.currentBranch()).toBe('release/v0.5.0');
  });

  it('answers a clean working tree as clean and an edited one as not', async () => {
    expect(await (await make({})).workingTreeClean()).toBe(true);
    expect(await (await make({ dirty: true })).workingTreeClean()).toBe(false);
  });

  it('answers whether main is in sync with origin', async () => {
    expect(await (await make({})).mainInSyncWithOrigin()).toBe(true);
    expect(await (await make({ behindOrigin: true })).mainInSyncWithOrigin()).toBe(false);
  });

  it('answers the version main carries on origin', async () => {
    const git = await make({ versionOnMain: '0.4.1' });

    expect(await git.versionOnMain()).toBe('0.4.1');
  });

  it('answers whether a branch exists', async () => {
    const git = await make({ existingBranches: ['release/v0.5.0'] });

    expect(await git.branchExists('release/v0.5.0')).toBe(true);
    expect(await git.branchExists('release/v9.9.9')).toBe(false);
  });

  it('creates a branch, which is then the current one and exists, and records it', async () => {
    const git = await make({});
    const actions = git.trackActions();

    await git.createBranch('release/v0.5.0');

    expect(await git.currentBranch()).toBe('release/v0.5.0');
    expect(await git.branchExists('release/v0.5.0')).toBe(true);
    expect(actions.data).toEqual([{ action: 'createBranch', branch: 'release/v0.5.0' }]);
  });

  it('commits everything on an edited tree, which is then clean, and records it', async () => {
    const git = await make({ dirty: true });
    const actions = git.trackActions();

    await git.commitAll('chore: release 0.5.0');

    expect(await git.workingTreeClean()).toBe(true);
    expect(actions.data).toEqual([{ action: 'commitAll', message: 'chore: release 0.5.0' }]);
  });

  it('lists the commits in a range oldest first, with each path and how it changed', async () => {
    const git = await make({
      commits: [
        { subject: 'test(steps): a red step', write: { 'tests/steps.test.ts': 'red\n' } },
        {
          subject: 'feat(steps): its green',
          write: { 'src/steps.ts': 'green\n', 'version.txt': '0.5.0\n' },
        },
        {
          subject: 'refactor(steps): a move and a removal',
          rename: { 'src/steps.ts': 'src/logic/steps.ts' },
          remove: ['version.txt'],
        },
      ],
    });

    const commits = await git.commitsInRange('main..HEAD');

    expect(commits).toEqual([
      {
        hash: expect.stringMatching(/^[0-9a-f]{40}$/),
        subject: 'test(steps): a red step',
        files: [{ path: 'tests/steps.test.ts', change: 'added' }],
      },
      {
        hash: expect.stringMatching(/^[0-9a-f]{40}$/),
        subject: 'feat(steps): its green',
        files: [
          { path: 'src/steps.ts', change: 'added' },
          { path: 'version.txt', change: 'modified' },
        ],
      },
      {
        hash: expect.stringMatching(/^[0-9a-f]{40}$/),
        subject: 'refactor(steps): a move and a removal',
        files: [
          { path: 'src/logic/steps.ts', change: 'renamed' },
          { path: 'version.txt', change: 'deleted' },
        ],
      },
    ]);
  });

  it('pushes the current branch to origin and records it', async () => {
    const git = await make({});
    const actions = git.trackActions();

    await git.createBranch('release/v0.5.0');
    await git.push();

    expect(actions.data).toEqual([
      { action: 'createBranch', branch: 'release/v0.5.0' },
      { action: 'push' },
    ]);
  });
}
