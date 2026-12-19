---
type: tool_order
before: { tool: Bash, input_match: '"command":"(?:[^"\\]|\\.)*?\bbun\s+run\s+fmt\b' }
after: { tool: Bash, input_match: '"command":"(?:[^"\\]|\\.)*?\bbun\s+(?:run\s+)?verify\b' }
---
