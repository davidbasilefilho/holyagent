# Instruction audit for 0.4.0

Historical record of the 0.4.0 instruction audit starting from commit [`3eda3167`](https://github.com/davidbasilefilho/holyagent/tree/3eda31673b0e69ac62d3c938a219f2a7f3e3ff3d) (92 shared sections, 121 requirements, four model families). For current instruction authoring rules, see [Development](development.md#instruction-text).

## Behavioral changes and checks

- **Three rule updates:** recover missing attachments from readable earlier deliveries and verify bytes; stop only the failing dispatch when one specialist is missing; treat green CI as necessary but insufficient without exact head, reviews, and branch protections.
- **CLI fix:** `plan` recommends direct `subagent` launch for a single ready Assignment instead of a 1-item workflow.
- **Spot checks (small samples, not performance claims):** file recovery passed in 2/2 runs; visual `hillclimb` improved contrast from 2.54:1 to 7.56:1 (rejecting a 3.08:1 candidate); tsrs check kept 384 files byte-identical and rejected `--fast`; native Codex 0.172.0 setup recovery left profiles untouched when plugins were off and loaded cleanly when on.

## Measured CLI overhead (fixture, no model)

Alternating 5 runs each between [`f9806b5a`](https://github.com/davidbasilefilho/holyagent/commit/f9806b5a) and [`d903d916`](https://github.com/davidbasilefilho/holyagent/commit/d903d916) (milliseconds):

| Scenario                    | CLI calls | Useful progress p50 / p95 (before → after) | Elapsed p50 / p95 (before → after) |
| --------------------------- | --------: | ------------------------------------------ | ---------------------------------- |
| Direct                      |         0 | 26.7 / 36.1 → 26.2 / 33.9                  | 26.7 / 36.1 → 26.2 / 33.9          |
| One Assignment              |         5 | 664.1 / 706.1 → 662.3 / 860.5              | 1081.5 / 1121.1 → 1124.1 / 1334.4  |
| Two independent Assignments |         8 | 1144.8 / 1490.7 → 1242.8 / 1523.5          | 1808.1 / 2547.6 → 2119.3 / 2240.2  |
| Two dependent Assignments   |         8 | 726.0 / 752.7 → 715.7 / 746.3              | 1830.3 / 1849.7 → 1799.5 / 1869.4  |

## Lasting principles adopted

- **Short `AGENTS.md`:** keep only durable rules agents cannot infer; move details into on-demand docs and skills (citing [Gloaguen et al., arXiv 2602.11988](https://arxiv.org/html/2602.11988v3), where verbose context files raised inference cost >20% on SWE-bench/CTXbench; not measured directly on HolyAgent). Do not auto-generate `CLAUDE.md` shims.
- **How to measure efficiency:** compare matched finished tasks at the same quality bar, separate wall time from first useful progress, sum non-overlapping real tokens across root and specialists without treating cache rate as a standalone goal, and report unseen calls as unknown.
- **External practices reviewed:** comparable fixed-state snapshots, parity before speed, stopping when optimization stops paying off, specifying full acceptance criteria up front, resuming existing state before starting new work, and negative controls/alternating trials (drawn from reviewed videos and the [t1connect](https://github.com/davidbasilefilho/t1connect) and [visual-iteration](https://github.com/fl-sean03/skills) references).
