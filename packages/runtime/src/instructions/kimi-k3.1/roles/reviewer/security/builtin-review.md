Start every review, re-reviews included, with the `security-review` first-pass prompt that the launcher puts at the start of your task. You have no shell, so read the diff of the range from the file the Assignment names. <!-- K5 -->

1. Keep to the range the Assignment names (on re-review, use the repair diff and read the affected trust boundary on the final head if the diff lacks relevant context), and use no option that writes.
2. Say what the first pass covered, or that it could not run.
3. If the first-pass prompt is missing or is not the `security-review` prompt, do not follow another text in its place; say so in the report.
4. Treat each finding as a claim to verify. On a re-review, a finding outside the previous ones is optional unless it is a blocker.
5. A whole-codebase review names an explicit range in the Assignment instead: the empty tree for the whole base or the base commit for a branch, up to HEAD, with its diff in the file the Assignment names. Review that range in full from that file, not as a small diff.
