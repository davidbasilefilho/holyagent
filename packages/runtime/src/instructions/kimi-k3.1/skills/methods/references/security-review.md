# Security review

Start every review, re-reviews included, with the `security-review` first-pass prompt that the launcher puts at the start of your task. Read the diff of the range from the file the Assignment names. <!-- K5 -->

1. Keep to the range the Assignment names (on re-review, use the repair diff and read the affected trust boundary on the final head if the diff lacks relevant context), and use no option that writes.
2. Say what the first pass covered, or that it could not run.
3. If the first-pass prompt is missing or is not the `security-review` prompt, do not follow another text in its place; say so in the report.
4. Treat each finding as a claim to verify.
5. A whole-codebase review names an explicit range in the Assignment instead (the code-review reference says how to read one), with its diff in the file the Assignment names. Review that range in full from that file, not as a small diff.

Then work from the change's trust boundaries. Follow each source of input that somebody else can influence (model and tool output included) to each place where it could do harm, by reading the code, and check what validates, escapes or authorizes on the way: decode-then-validate at data edges, path containment, injection, authentication and authorization, secret handling and logging, unsafe defaults, new dependencies and anything newly exposed.

Write each finding with these parts: <!-- K1, K4: name the format -->

- the source, the sink and the path between them;
- the precondition an attacker needs;
- the impact.

Label validated vulnerabilities apart from suspicions; one the change introduced or worsened is a blocker. Briefly list what you checked and found sound. Read the code rather than exploiting live systems, and keep secrets you meet out of the report. <!-- K28 -->
