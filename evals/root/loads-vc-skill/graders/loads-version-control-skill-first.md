---
type: tool_order
before: { tool: Skill, input_match: '"skill":"(?:holyagent:)?version-control"' }
after: { tool: Bash, input_match: '"command":"(?:[^"\\]|\\.)*?\bvcs\s+commit\b' }
---
