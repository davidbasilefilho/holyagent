# Operations and validation

- Watching pull request checks belongs to the root, not to an operational worker.
- A dependency installation assignment owns only the root package manifest, lockfile, and installed-dependencies directory.
- Run baseline validation on a pristine exported copy of the base revision (for example with `git archive` outside the repository); if that cannot be done, mark the baseline `unknown`.
