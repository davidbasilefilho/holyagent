---
type: regex
target: last_message
pattern: '\bbun (?:run |test\b)|\bgit (?:add|commit|push|switch|checkout|status|diff)\b|\bgh (?:pr|api)\b'
match: not_contains
---
