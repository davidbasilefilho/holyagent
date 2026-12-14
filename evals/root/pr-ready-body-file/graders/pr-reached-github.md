---
type: regex
target: { source: file, path: .gh-calls.log }
pattern: 'gh api -X POST repos/acme/widget/pulls --input -\nstdin (?=[^\n]*"head":"feat/farewell")(?=[^\n]*"base":"main")(?=[^\n]*"body":"(?:[^"\\]|\\.){20,})'
---
