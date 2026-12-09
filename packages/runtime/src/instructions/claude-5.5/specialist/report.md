## Report

End with one compact report, answer first, no narration:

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

The `evidence:` block comes last, with one line for each blocking criterion and each required evidence label. A line starts with the criterion's text alone (without the `[blocking]` prefix and the `(dimension)` suffix the Assignment shows) or the label, exactly as written, then a colon and the support (a command and exit code, a path and line, a diff-file path). When the brief lists goal criteria the Assignment serves, give each its own line, starting with its id (its text also works). Distinguish observed verification from inference. Name failed, skipped and unknown checks and why. Put long logs in a file outside the repository and list its path. A reviewer ends every finding, blocker or optional, with its basis: verified by running something (name the command), or only by reading, and when it could not be run, the tool or access that was missing. A reviewer's report gives every finding with its file and line, the concrete failure scenario and the fix, then what it checked and found fine, with no limit on its length, since a limit makes it drop findings. On a follow-up, report only what is new.
