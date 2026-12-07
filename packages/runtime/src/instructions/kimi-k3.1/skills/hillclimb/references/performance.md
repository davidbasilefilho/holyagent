# Performance iteration

For a performance target, measure the representative workload before source changes. Compare the final revision with the original baseline under the same conditions. Record the workload, environment, commands, conditions and results. Include cold and warm runs when relevant. Check correctness and tradeoffs such as resource consumption and latency. Rerun an intermediate revision only when changed behavior, risk or noise warrants it. Delegate an independent measurement when it materially improves confidence. <!-- K2, K5 --> Link evidence and handoff to the measured SHA without creating evidence-only source commits.

## Example

- **Performance:** Time a fixed compiler workload over repeatable runs. Keep a faster trial only if diagnostics and output still match the baseline.
