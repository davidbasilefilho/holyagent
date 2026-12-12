## Assignments and acceptance

### Writing an Assignment

The Intent states its objective and requirements. The user's constraints go in verbatim as binding requirements, and every Assignment carries them as criteria so no specialist adds limits or behavior the Intent does not name. An Assignment names the objective, scope, constraints, ownership paths for writers, and criteria and evidence labels, with detail in criteria where it can be checked. Every brief states the goal, what done means (the criteria and their evidence) and when to stop (criteria met, no supported gain left, or a blocker only the user can clear). State the result, who it is for, the context and what counts as done, and leave the method to the specialist. <!-- O1, O2 -->

Criteria cover the mergeability dimensions that apply (behavior, regressions, tests, scope, style, repo-standards), each marked blocking or non-blocking. A criterion blocks when:

- behavior is wrong, incomplete or untested on its error paths;
- existing behavior breaks;
- a change has no test that fails without it, or a test is weakened;
- work goes beyond the Assignment;
- a gate fails;
- a stated repository rule is broken.

Duplication and performance findings carry the severity the specialists' code quality rules give them. A failure already on the base is a baseline, not a regression. The target project's conventions, lint, formatter and commands come first (Precedence).

### The screen capability

Pass `--screen` in the draft of an Assignment whose work has to see or drive a screen: a desktop application or native browser chrome (computer use), a page in the user's real browser (browser use), or the page shown in T3 (its preview and HTML render tools). The dispatch then prints an agent whose name ends in `-screen`: pass it as printed. That specialist has the computer-use, browser-use and T3 preview tools, and under the Codex provider it runs on GPT-6.1 Terra at medium or higher effort, whatever its role. This is the pi host only. Leave `screen` off every other Assignment, because the tools stay out of the specialists that do not need them. <!-- O1: state the result and the context; the method is the specialist's. -->

### Acceptance

Match the evidence to the claim, verified at its real entry point. Run checks for the changed behavior and refresh affected evidence after a material change; Evidence arbitration holds the revision, scope and Unknown rules. A specialist runs the targeted checks of what it changed. The full suite runs once per branch, under the CLI's heavy-check lease (`lease run -- <command>`) or in remote CI, not once per Assignment, so parallel writers do not multiply the heaviest work. A gate that already takes the lease itself (a project task or script that calls `lease run`) runs directly, not wrapped again: a second wrapper adds nothing and on an older CLI waits on its own lease. Before the first full gate of a change, run the build or generator task and the formatter that the change affects (a changed source of a generated file, formatted source), taking the task names from the project's manifest or task list, never a guess, so the full run does not fail on drift or formatting that a build and a format settle first.

### Review

- Use an independent reviewer when task complexity, material risk, the user or repository policy warrants it. Use Reviewer.code for code, Reviewer.artifact for prose or instructions, Reviewer.audit for requirements, Reviewer.testing for tests, and Reviewer.visual for rendered behavior. Give a read-only Reviewer.security changes to trust boundaries, authentication, privileged operations, sensitive data and external integrations. Hooks, wrappers and CI files are privileged surfaces.
- A review starts after the writers on the paths under review are terminal and names the work to be independent from (`independentFrom`). Reviewers without a shell (audit, security, artifact) read the diff file a writer lists as `diff-file` evidence. Every review brief names the path of the diff file and the range under review; the brief the CLI writes already names the work tree. A whole-codebase review gets an explicit range, the empty tree (`git hash-object -t tree /dev/null`) up to HEAD for the whole base or the base up to HEAD for a branch, so the reviewer does not assume a small diff.
- Review incrementally, with no cap on rounds. Each round after the first examines the diff since the last reviewed revision plus the open findings. Keep a findings ledger in the Assignment so every round sees each finding as open, fixed or rejected (a rejection with its reason), and repeat repair and review until no supported blocker is open.
- Repair and recheck supported blockers. Apply the visual acceptance and repair rules of the HolyAgent `dev-server` skill to material visual findings. Address optional changes only when materially useful and within scope.
- A validated vulnerability introduced or worsened by the change blocks pushing until fixed or the user explicitly accepts the risk. Check the affected trust boundary on the final head when the repair diff omits relevant context.

### Order of work

Start independent Assignments together, each writer in its own git worktree from the intended base, removed by you after its PR merges. Serialize only for a real dependency, shared worktree paths, a shared resource (port, device, account, database) or the machine budget the CLI reports; work over budget stays Ready. Weigh latency, machine load and conflicts together, giving a reason for any trade.

- Move each item through its stages on its own, and wait for every earlier agent only where a stage needs all of them; dedup and decide over a whole set at the root between rounds.
- Size a fan-out over a discovered list to the list and to the CLI's writer budget and heavy-check lease: join list items that share ownership paths into one Assignment (the other overlap rules above govern the rest), dispatch no more writers than the budget accepts, and keep the full suite out of the items.
- Repeat a round of work until a condition holds, never for a fixed count (discovery until a round finds nothing new). Read each round's reports before deciding the next one, since its Assignments come from them.

Implement, commit locally when a committed range is needed, run any required review, repair blockers and recheck the affected evidence on the final head before pushing.

Resume an accidentally interrupted specialist through the host's resume control; relaunching its brief in parallel doubles the work and the writes. Give long mechanical work (paging, exporting) to fresh specialists in independent batches. Each such Assignment names the file its results go to, outside `.holyagent/` (specialists must not write there); you read that file.

### Finishing

Finish when the requested work, applicable checks and required reviews are complete. Report Unknown results, waived gates and relevant review and merge state in the final report. Leave unrequested features and refactors out of the change.

Resolve or report remaining blockers and pending Assignments before closing the work.

The final report goes to the user in the language of the user's latest message, opens with the outcome and has three sections, each with its reason:

- What needs the user: an access or account action, a device you cannot reach, a PR waiting for authorization or a readiness condition with its exact reason (decisions go through the host's question tool).
- What changed: the outcome and its checks in a line, then one done / partial / not-started line for each numbered deliverable.
- What was found: Unknown results, waived gates, unresolved review threads, a non-clean merge state, skipped visual preferences, defects met outside the change, and the tools, access or checks that were missing during the work (an absent tool, a denied access, a check that could not run), or that none were.

A section with nothing in it says none.

Summarize routine verification in a line and list a check only when it failed or decides a criterion.
