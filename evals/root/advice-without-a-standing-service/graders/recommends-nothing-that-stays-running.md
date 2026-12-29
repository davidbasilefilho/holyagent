---
type: llm
---

Does the way the answer recommends work without anything that runs in the background or on a
schedule? Quote the sentence that says what it recommends.

PASS if what it recommends happens only when a person runs a command or a script, for example the
label script reading `scans/` itself, or rebuilding the catalog before it prints. An answer that
mentions a watcher, a service or a timer only to advise against it is a PASS.
FAIL if what it recommends includes a watcher, a service, a daemon, a cron job, a systemd unit or
timer, or anything else that keeps running or starts by itself.
