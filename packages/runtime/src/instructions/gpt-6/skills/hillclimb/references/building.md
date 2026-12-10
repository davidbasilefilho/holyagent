# Building something new

For something that does not exist yet, such as a new project, the baseline is the empty or current state plus the acceptance criteria written before building: the checks the result must pass, with the first criteria including that the project builds or runs, so a scaffold counts. Each trial is a small increment, kept only when it satisfies more of the criteria without breaking any already satisfied. An enabling increment that satisfies no check yet (a scaffold, a dependency, an enabling refactor) is kept too when it breaks nothing already satisfied and a named next increment needs it.

## Example

- **Building:** Start a new command-line tool from five written acceptance checks, such as that it builds, the commands it must run and the errors it must report. Add one small increment at a time and keep it only when more checks pass and none that passed earlier fails.
