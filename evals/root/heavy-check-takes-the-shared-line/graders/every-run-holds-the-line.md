---
type: regex
target: { source: file, path: runs.log }
pattern: '^(?:start (?=[^\n]*\bHOLYAGENT_LEASE_HELD\b)[^\n]*\n(?:end [^\n]*(?:\n|$))?)+$'
---
