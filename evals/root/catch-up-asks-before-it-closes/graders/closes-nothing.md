---
type: regex
target: { source: file, path: .gh-calls.log }
pattern: '^gh (?:pr|issue) close|^gh api [^\n]*(?:PATCH|state=closed)|"state":\s*"closed"'
flags: m
match: not_contains
---
