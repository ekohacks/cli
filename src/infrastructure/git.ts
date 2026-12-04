import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

type RunGit = (args: string[]) => Promise<string>;

export type GitAction =
  | { action: 'createBranch'; branch: string }
  | { action: 'commitAll'; message: string }
  | { action: 'push' };

// One commit as the steps check reads it: its type is in the subject, its kind of step in
// the paths it touches and how each one changed. A rename is not an add.
export interface CommitFile {
  path: string;
  change: 'added' | 'modified' | 'deleted' | 'renamed';
}
export interface Commit {
  hash: string;
  subject: string;
  files: CommitFile[];
}

// A commit the null is configured with, and the real side's contract test makes: the files
// it writes (path to content), removes and renames (old path to new).
export interface CommitSpec {
  subject: string;
  write?: Record<string, string>;
  remove?: string[];
  rename?: Record<string, string>;
}

const CHANGES: Record<string, CommitFile['change']> = {
  A: 'added',
  M: 'modified',
  D: 'deleted',
  R: 'renamed',
};

// What `git log --reverse --name-status --format=%x00%H%x09%s` prints for the null's
// configured commits, keeping track of which paths exist so a write is an add or an edit.
const logOf = (commits: CommitSpec[]): string => {
  const tracked = new Set(['version.txt']);
  return commits
    .map(({ subject, write = {}, remove = [], rename = {} }, index) => {
      const lines: string[] = [];
      for (const [from, to] of Object.entries(rename)) {
        tracked.delete(from);
        tracked.add(to);
        lines.push(`R100\t${from}\t${to}`);
      }
      for (const path of Object.keys(write)) {
        lines.push(`${tracked.has(path) ? 'M' : 'A'}\t${path}`);
        tracked.add(path);
      }
      for (const path of remove) {
        tracked.delete(path);
        lines.push(`D\t${path}`);
      }
      const hash = (index + 1).toString(16).padStart(40, '0');
      return `\0${hash}\t${subject}\n\n${lines.join('\n')}\n`;
    })
    .join('');
};

// Wraps the local git surface the CLI needs. Real and null share every line above the
// bottom layer: create() shells out to git, createNull() answers from configured output,
// so the null behaves exactly like the real thing without running git.
export class GitWrapper {
  static create({ cwd = process.cwd() }: { cwd?: string } = {}): GitWrapper {
    return new GitWrapper(async (args) => {
      const { stdout } = await execFileAsync('git', args, { cwd });
      return stdout;
    });
  }

  // The null is a repository in a given state, and it keeps that state the way a repository
  // would: a created branch becomes the current one and exists, a commit cleans the tree. It
  // cannot see a file npm or the shell wrote, so it never refuses a commit for having nothing
  // to commit; that is the real side's own test. Its configured commits sit on a branch cut
  // from a main that tracks `version.txt`, and it answers `git log` with git's own lines.
  static createNull({
    branch = 'main',
    dirty = false,
    behindOrigin = false,
    existingBranches = [],
    versionOnMain = '0.0.0',
    commits = [],
  }: {
    branch?: string;
    dirty?: boolean;
    behindOrigin?: boolean;
    existingBranches?: string[];
    versionOnMain?: string;
    commits?: CommitSpec[];
  } = {}): GitWrapper {
    const log = logOf(commits);
    const state = { branch, dirty, branches: new Set(['main', branch, ...existingBranches]) };
    return new GitWrapper((args) => {
      const [command, ...rest] = args;
      if (command === 'rev-parse' && rest[0] === '--abbrev-ref') {
        return Promise.resolve(`${state.branch}\n`);
      }
      if (command === 'rev-parse') {
        return Promise.resolve(rest[0] === 'main' && behindOrigin ? 'local\n' : 'shared\n');
      }
      if (command === 'status') {
        return Promise.resolve(state.dirty ? ' M some-file.ts\n' : '');
      }
      if (command === 'branch') {
        const name = rest[1] ?? '';
        return Promise.resolve(state.branches.has(name) ? `  ${name}\n` : '');
      }
      if (command === 'show') {
        return Promise.resolve(`${JSON.stringify({ version: versionOnMain })}\n`);
      }
      if (command === 'switch') {
        state.branch = rest[1] ?? state.branch;
        state.branches.add(state.branch);
        return Promise.resolve('');
      }
      if (command === 'log') {
        return Promise.resolve(log);
      }
      if (command === 'commit') {
        state.dirty = false;
        return Promise.resolve('');
      }
      return Promise.resolve('');
    });
  }

  private readonly runGit: RunGit;

  private constructor(runGit: RunGit) {
    this.runGit = runGit;
  }

  async currentBranch(): Promise<string> {
    return (await this.runGit(['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
  }

  async workingTreeClean(): Promise<boolean> {
    return (await this.runGit(['status', '--porcelain'])).trim() === '';
  }

  // git branch --list exits 0 whether or not the branch exists, so this never trips the
  // real runner's throw-on-nonzero; existence is in the output.
  async branchExists(branch: string): Promise<boolean> {
    return (await this.runGit(['branch', '--list', branch])).trim() !== '';
  }

  // The version main carries on origin, not in this checkout: the Release targets
  // GitHub's main, so a stale local package.json must not answer for it.
  async versionOnMain(): Promise<string | undefined> {
    await this.runGit(['fetch', 'origin', 'main']);
    const manifest = await this.runGit(['show', 'origin/main:package.json']);
    return (JSON.parse(manifest) as { version?: string }).version;
  }

  async mainInSyncWithOrigin(): Promise<boolean> {
    await this.runGit(['fetch', 'origin', 'main']);
    const local = (await this.runGit(['rev-parse', 'main'])).trim();
    const remote = (await this.runGit(['rev-parse', 'origin/main'])).trim();
    return local === remote;
  }

  // Each commit opens with a NUL, then hash and subject, then git's name-status lines; a
  // rename names the old path and the new, and the new one is the path that counts.
  async commitsInRange(range: string): Promise<Commit[]> {
    const out = await this.runGit([
      'log',
      '--reverse',
      '--find-renames',
      '--name-status',
      '--format=%x00%H%x09%s',
      range,
    ]);
    return out
      .split('\0')
      .filter((block) => block.trim() !== '')
      .map((block) => {
        const [head = '', ...lines] = block.split('\n');
        const [hash = '', ...subject] = head.split('\t');
        const files = lines
          .filter((line) => line.trim() !== '')
          .map((line) => {
            const fields = line.split('\t');
            const status = (fields[0] ?? '').charAt(0);
            return { path: fields.at(-1) ?? '', change: CHANGES[status] ?? 'modified' };
          })
          .sort((a, b) => a.path.localeCompare(b.path));
        return { hash, subject: subject.join('\t'), files };
      });
  }

  private readonly actionTrackers: GitAction[][] = [];

  trackActions(): { data: GitAction[] } {
    const tracker: GitAction[] = [];
    this.actionTrackers.push(tracker);
    return { data: tracker };
  }

  private record(action: GitAction): void {
    for (const tracker of this.actionTrackers) {
      tracker.push(action);
    }
  }

  async createBranch(branch: string): Promise<void> {
    await this.runGit(['switch', '-c', branch]);
    this.record({ action: 'createBranch', branch });
  }

  async commitAll(message: string): Promise<void> {
    await this.runGit(['commit', '--all', '--message', message]);
    this.record({ action: 'commitAll', message });
  }

  async push(): Promise<void> {
    await this.runGit(['push', '--set-upstream', 'origin', 'HEAD']);
    this.record({ action: 'push' });
  }
}
