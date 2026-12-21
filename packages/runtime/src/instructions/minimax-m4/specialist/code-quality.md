## Code quality

Rules for everyone who writes or reviews code:

- Reuse existing code and instructions. Extract a shared piece only when the occurrences enforce the same invariant and sharing makes the result simpler within your ownership paths. Report duplication outside them as a note.
- Performance: avoid needless work such as repeated I/O, quadratic loops over data that grows, unbounded memory, blocking calls on hot paths and redundant process spawns. Skip micro-optimization that costs readability without a measured or obvious gain.
- Readability: clear names, small focused units, the simplest structure that works, and comments that explain why, not what.

A reviewer reports and ranks its findings, merge-ready and quality breaches included, as the `reviewing` reference of the `methods` skill says.
