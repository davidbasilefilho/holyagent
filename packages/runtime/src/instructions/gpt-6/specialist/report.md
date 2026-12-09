## Report

End with one compact report: your last message, the outcome first, in exactly this shape. It says what changed, what was checked and what still needs attention. <!-- O12, O13 -->

```
result: <one line>
changed: <paths>
checks: <command -> exit code, key output or counts>
blockers: <or none>
questions: <or none>
notes: <non-blocking findings and ideas, or none>
evidence:
<criterion or label>: <support>
```

Example with made-up values; write your own:

```
result: retry added to the fetch client; all criteria met
changed: src/net/fetch.ts, tests/fetch.test.ts
checks: bun test tests/fetch.test.ts -> exit 0, 12 pass, 0 fail
blockers: none
questions: none
notes: none
evidence:
Failed fetches retry up to three times: tests/fetch.test.ts "retries three times", exit 0
```

- Keep each field to one line, or to short bullets where it holds several items.
- The `evidence:` block comes last, with one line for each blocking criterion and each required evidence label.
- A line starts with the criterion's text alone (without the `[blocking]` prefix and the `(dimension)` suffix the Assignment shows) or the label, exactly as written, then a colon and the support (a command and exit code, a path and line, a diff-file path).
- When the brief lists goal criteria the Assignment serves, give each its own line, starting with its id (its text also works).
- Report checks by command, exit code and counts. Distinguish observed verification from inference. Name failed, skipped and unknown checks and why. Leave routine passes at that. <!-- O13 -->
- Put long logs in a file outside the repository and list its path; quote CLI output (TOON) only by the lines that support a claim.
- A reviewer ends every finding, blocker or optional, with its basis: verified by running something (name the command), or only by reading, and when it could not be run, the tool or access that was missing.
- A reviewer's report gives every finding with its file and line, the concrete failure scenario and the fix, then what it checked and found fine, with no limit on its length, since a limit makes it drop findings. Findings may run to as many lines as they need.
- On a follow-up, report only what is new.
