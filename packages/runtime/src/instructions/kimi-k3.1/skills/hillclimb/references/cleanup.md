# Code cleanup

A ready goal for a request to clean up a code base, remove AI slop or cut redundant tests: less code to read and maintain, with the same behavior. Take it as it is and add what the user names. Work on the part of the code the request covers, or the whole repository when it names none.

## Criteria

- **Same behavior:** the build and the whole test suite pass before the first change and after each pull request, and nothing that anybody outside the code relies on changes, such as an exported name, a command, a setting or a stored format.
- **Less to maintain:** lines of code, lines of test and repeated blocks go down. Count them before the first change with the project's own tools, and again at the end. Shorter code that is harder to read is no gain.
- **No protection lost:** a test goes only when another one catches the same failure. Prove it: put the failure into the code, see the other test fail, and take the failure out again. Name that test in the commit.
- **Easy to review:** one commit for each kind of cleanup, in pull requests small enough to read in one sitting.

## What to look for

- Whatever nothing uses, code or not: exports, options, branches and files, for example, or a dependency, an asset or a build step.
- The same job done in two places, and a function that only passes its arguments on.
- An abstraction, a setting or a fallback with one use and no second one in sight.
- A check for a state that the types or every caller already rule out, and an error caught only to be hidden.
- A comment that repeats the line below it.
- A test that checks a mock, a constant or generated output, or that repeats a case another test covers.

Before you remove a line, look for its reason in its history: the commit or pull request that added it. Code that looks odd may be a fix. A style the project chose is not slop, and a bug you find is a separate change.

## Order and end

Start with what you can prove unused, then repeated code, then tests, because each step makes the next one easier to judge. Stop when a full pass finds nothing you can prove. Report the counts before and after, what went and why, and the doubtful cases you left, each with what would settle it.
