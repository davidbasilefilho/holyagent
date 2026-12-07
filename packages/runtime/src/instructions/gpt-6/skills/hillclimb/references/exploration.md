# Exploratory change

When the way to a gain is unclear, make an exploratory change: an unmerged branch or pull request, possibly large, used only as a reference to find what produces the wins. Never merge it. Extract each win from it as a small change, judge that change separately against the baseline and the guardrails, and drop what the evidence does not support.

## Example

- **Exploring:** A broad rewrite of the cache layer cuts latency by a third. Keep it unmerged, find the two edits that account for the gain, and land each as its own small change checked against the baseline.
