# Performance iteration

For a performance target, measure the representative workload before source changes. The workload includes the case that was reported, not only the easiest one to measure: a slowdown reported in use goes unseen when only a cold launch is timed. Compare the final revision with the original baseline under the same conditions. Record the workload, environment, commands, conditions and results. Include cold and warm runs when relevant. Check correctness and tradeoffs such as resource consumption and latency. Rerun an intermediate revision only when changed behavior, risk or noise warrants it. Delegate an independent measurement when it materially improves confidence. <!-- H1, H4 --> Link evidence and handoff to the measured SHA without creating evidence-only source commits. When several gains are possible, take the largest first; when they ship as parallel vertical PRs, check each one before opening it and label its title with the gain it carries.

## Example

- **Performance:** Time a fixed compiler workload over repeatable runs. Keep a faster trial only if diagnostics and output still match the baseline.
