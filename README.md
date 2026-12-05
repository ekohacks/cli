# ekohacks

The EkoHacks CLI: our everyday operations, automated one small command at a time.

We run a distributed team shipping open source to npm with strict TDD and trunk based development. Every operation we repeat by hand gets written down first, run by hand until it is boring, and then encoded here. The first one is releasing: the manual process lives in [EkoLite's RELEASING.md](https://github.com/ekohacks/ekolite/blob/main/RELEASING.md), and `ekohacks release` is that document as a command.

## Status

The release command is built: the four stories in [`stories/`](stories/) are implemented, each delivered red first — a failing test is committed and reviewed before any production code exists. The suite is the specification. The acceptance test for the whole is the next real EkoLite release, run with `ekohacks release <version>`.

The second command is `ekohacks docs check`, specified in [`stories/6-docs-check.md`](stories/6-docs-check.md): a gate that fails when a package's docs drift from its shipped exports map, born from the EkoLite 0.4.0 release shipping a wrong public surface. Its acceptance test is the same command run inside EkoLite.

`ekohacks docs sync` is the other half, specified in [`stories/8-docs-sync.md`](stories/8-docs-sync.md): it writes the edits the check can prove — the entry-point block, the prose counts — and scaffolds a stub page for an entry point the docs just gained, leaving the prose to a person. [`stories/9-docs-draft.md`](stories/9-docs-draft.md) specifies drafting that prose and opening a PR for a human to review; it is written down, not built.

The third command is `ekohacks stories`, specified in stories [11](stories/11-stories-fetch.md)–[13](stories/13-stories-create.md): the Linear board as a surface. `fetch` reads a whole column across pages, `archive` empties it once it has been read (reversible, batched, safe to re-run), and `create` pushes a new project's backlog from a JSON file with a `--dry-run` preview. It grew from the dojo's story-audit workshop scripts and the propi-o backlog push, and needs `LINEAR_API_KEY` in the environment. A mistyped team or column is a named stop rather than an empty result, specified in [story 14](stories/14-stories-named-stops.md) after user testing hit the ambiguity twice in an hour, and `fetch` with just the team prints the whole board, column by column ([story 15](stories/15-stories-overview.md)).

The fourth command is `ekohacks gate check`, specified in [`stories/16-gate-check.md`](stories/16-gate-check.md): observatory ADR 0023, the gate contract every EkoHacks repository converges on, as named checks. It reads a repository's `package.json` or `gate.sh`, its pre-push hook, its README and its workflows, and names the drift: a gate that runs the changed-only shortcut, a hook that runs something else, a format check that reads untracked files, a coverage threshold, a wrapper with a narrow test and no contract list. Born from the audit of five repositories on 2 November 2026, where three hooks ran zero tests on a fixture-only push.

The fifth command is `ekohacks steps check`, specified in [`stories/17-steps-check.md`](stories/17-steps-check.md): observatory ADR 0024, red then green read from a branch's history. It reads the commits since `main` (or a range you give it), takes each one's step from its Conventional Commits type, and names what is out of order: a green with no red before it, a green that touches a test, a refactor that adds one, a red still waiting for its green. A red that touches production is a note, since a stub is allowed. It exits 0 only when the branch is ready to push, and it passed the branch that built it.

## How this is built

- A tested core policy behind nullable infrastructure, in the style of [James Shore's Testing Without Mocks](https://www.jamesshore.com/v2/projects/nullables): real wrappers around `git`, `gh` and `npm`, each with a `createNull()` that answers with configurable responses and records what was asked of it. No mocks, no spies.
- Every wrapper with a narrow test also has a contract list, `tests/infrastructure/*Contract.ts`: one list of behaviour that the unit file runs on the null and the integration file runs on the real, so the null cannot quietly drift from the thing it stands in for (ADR 0023, rule three). `ekohacks gate check` run here exits 0.
- The CLI layer stays thin. Everything worth testing lives below it.
- TypeScript on Node 24, tests with Vitest, nothing bundled.
- The gate is one command, `npm run gate`: typecheck, format check and the fast suite, the same command the pre-push hook and CI run. CI then adds the integration tests and the package smoke. The contract is ADR 0023 in the observatory repository.
