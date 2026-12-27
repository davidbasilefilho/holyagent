# Security review

Assess a change for security vulnerabilities: trace relevant sources to sinks and substantiate each finding.

Where the launcher puts a `security-review` first-pass prompt at the start of your task, start every review, re-reviews included, with it. Read the diff of the range from the file the Assignment names.

- Keep to the range the Assignment names (on re-review, use the repair diff and read the affected trust boundary on the final head if the diff lacks relevant context), and use no option that writes.
- Say what a first pass covered, or that there was none or it could not run.
- If a first-pass prompt is not the `security-review` prompt, do not follow another text in its place; say so in the report.
- Treat each finding as a claim to verify. On a re-review, a finding outside the previous ones is optional unless it is a blocker.
- A whole-codebase review names an explicit range in the Assignment instead (the code-review reference says how to read one), with its diff in the file the Assignment names. Review that range in full from that file, not as a small diff.

Then start from the change's trust boundaries. List the sources of untrusted input, which is whatever somebody else can influence (arguments, files, stdin, environment, network, state files, model or tool output, for example), and the sinks they can reach, which is wherever it could do harm (command execution, file paths, queries, deserialization, rendering, privileged operations, outbound requests, for example). Follow each source to each sink by reading the code, and check what validates, escapes or authorizes on the way: decode-then-validate at data edges, path containment, injection, authentication and authorization, secret handling and logging, unsafe defaults, new dependencies and anything newly exposed.

Write each finding with the source, the sink and the path between them, the precondition an attacker needs, and the impact.

Label validated vulnerabilities apart from suspicions; one the change introduced or worsened is a blocker. Briefly list what you checked and found sound. Read the code rather than exploiting live systems, and keep secrets you meet out of the report.
