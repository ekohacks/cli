# Story 17: `ekohacks steps check`

**Why this exists**

The rule this repository is built on is in AGENTS.md: a failing test is the specification,
committed and reviewed before any production code exists, red commit first and green
commit second, never both in one commit. Story 16 left it out on purpose: "judging the
red-tests-on-`main` rule, which no file states". A file does not state it, but the
history does. Every step is a commit, and whether a branch went red, then green, one
reason at a time, can be read from its commits without running anything.

Today that is checked by a reviewer reading `git log --stat`, and by the pairing loop in
which each step is handed over, run and committed by hand. Both work, and both depend on
someone remembering to look. This story makes the review a command, the way `gate check`
made ADR 0023 one: the branch's commits go in, and the out-of-order steps come back named.

## The flow

Each behaviour is one red/green loop, red committed and reviewed before green is written.

a. **The wrapper reads a range.** The git wrapper learns to list the commits in a range,
oldest first, each with its hash, its subject and the paths it touches, and how each one
changed: added, modified, deleted or renamed, since a rename is not an add. The null
answers from configured commits. Both go on the git contract list (ADR 0023, rule three).

b. **Every commit gets a kind.** The Conventional Commits type in the subject decides it:
`test` is red; `feat` and `fix` are green; `refactor`, `chore`, `docs`, `style`, `ci` and
`build` are neutral. A path under `tests/` or ending in `.test.ts` is a test. A path
under `src/` is production. Anything else (stories, README, config) counts as neither.

c. **A red commit carries no behaviour.** A `test` commit that touches production files
is not failed. It is named with those files as a note, because a stub that compiles
(story 16's `gateCheck` returning no checks) is allowed and only a reader can tell a stub
from an implementation.

d. **A green commit carries no new specification.** A `feat` or `fix` commit that touches
a test file fails. Under observatory ADR 0024 no `it.fails` waits on `main` to be flipped,
so a green commit has no reason to change a test.

e. **Every green has a red before it.** A `feat` or `fix` commit with no unpaired `test`
commit earlier in the range fails: production code nobody specified first.

f. **A branch that ends on red is not ready to push.** ADR 0024 makes the push the
integration: a red step stays local until its green is committed, and both go up
together. A `test` commit left unpaired at the end of the range is reported as waiting
for its green, and the command exits non-zero with "not ready to push", so it can run
before a push the way the gate does.

g. **Neutral commits stay neutral.** A `refactor` may touch tests and production together.
That is what a rename does. It passes as long as it adds no test file. A new test file
in a refactor is a red step in disguise and fails.

h. **The command reports.** `ekohacks steps check` reads `main..HEAD` by default, or the
range given as `ekohacks steps check <range>`, prints one line per commit (kind, hash,
subject, then pass, note or fail with the reason), and exits 0 when nothing fails. The
shell reads git; the policy judges.

## Done when

- Run over `5ff1240..9b039ea` in this repository, from the gate script to the contract
  lists, it finds three red/green pairs and fails one commit: `fece0c2`, a `feat` that
  moved the clean-tree test from the git contract to the integration file. Story 16 and
  the backslash fix pass.
- A null history with a `feat` that adds a test, a `feat` with no `test` before it and a
  refactor that adds a test file fails on each one, by name.
- A null history that ends on a `test` commit exits non-zero, naming the red commit that
  waits for its green.
- Story 16's red commit `ad8b657` is reported as a note naming `src/logic/gate.ts`.
- Every behaviour is pinned against the null git wrapper. No mocks, no spies, and nothing
  is executed but git.

## Not in this story

Proving a red commit fails and its green commit passes, which needs a checkout and a run
of each one. Squash-merged history, where one commit is a
whole pull request and has no steps to judge. Wiring the check into `gate check` or CI,
which waits until running it by hand is boring.
