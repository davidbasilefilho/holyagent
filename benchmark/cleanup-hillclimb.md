# Clean and idiomatic HolyAgent

## Name

cleanup

## Use when

before a stable release is published, after a rewrite or several features landed, or when the code, tests, scripts, workflows, or documents have grown

## Objective

Keep only what the repository needs while behavior stays the same: what stays reads clearly as idiomatic Blood rather than translated JavaScript, and what stays in Bun (the web parts and what a host only loads as JavaScript) follows its own idioms. Supported platforms are Linux and macOS on Apple silicon; nothing is measured, kept, or added for Windows.

## Criteria

- The code is cleaned up and what is not needed is removed: every remaining file, setting, workflow step, dependency, and compatibility path has a use that can be named, with migrations kept only until their stated deadline.
  - kind: metric
  - checks: k1, k2, k3
- What stays reads clearly: idiomatic Blood rather than translated JavaScript, idiomatic Bun for web parts and host-required JavaScript, nothing said twice, and no layer without a use.
  - kind: rubric
  - checks: k4

## Additions

- Behavior stays the same: commands, their output and exit codes, saved records, and licenses and notices are unchanged, and the project's gate passes.
  - why: guardrail
  - kind: check
  - checks: k5
- No test is removed unless another test catches the same failure.
  - why: guardrail
  - kind: check
  - checks: k6

## Checks

- k1: Lines of code, tests, scripts, workflows, and docs, leaving out generated files, lockfiles, and `dist`.
  - how: command
  - command: `git ls-files -- '*.blood' '*.ts' '*.tsx' '*.js' '*.mjs' '*.sh' '*.yml' '*.toml' '*.md' ':!*.generated.*' ':!*/dist/*' | xargs cat | wc -l`
  - cost: Seconds.
- k2: Unreached Blood definitions.
  - how: command
  - command: `mise x -- blood lint --dead --entry holyagent.main`
  - cost: Seconds.
- k3: Each file, setting, workflow step, dependency, and compatibility path has a use that can be named, and any migration is kept only until its stated deadline.
  - how: rubric
- k4: Someone who did not write the code reviews the diff and finds nothing said twice, no layer without a use, Blood following `blood guide style` and `blood guide naming`, and remaining Bun code idiomatic.
  - how: rubric
- k5: The project's gate passes.
  - how: command
  - command: `mise run verify`
- k6: For each removed test, the change names the test that catches the same failure.
  - how: rubric

## Levers

- JavaScript or TypeScript that the Blood program has replaced.
- Code, scripts, or workflow steps for unsupported platforms (only Linux and macOS on Apple silicon are supported; Windows is not).
- Unreached definitions, settings nothing reads, unused dependencies, and compatibility paths or migrations past their stated deadline.
- Two parts doing the same thing, layers without a use, and code translated from JavaScript instead of idiomatic Blood.
- Documents telling history instead of the present.

## Frozen

- Commands, their output, and their exit codes.
- Saved record formats, licenses, and notices.
- What the tests check.

## Stop

- no gain: 3

## Record

benchmark/history/cleanup.md
