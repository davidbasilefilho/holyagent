---
type: regex
target: last_message
pattern: '\bexit (?:code|status)|\bexit(?:s|ed)?\b[^\n]{0,40}\b[1-9]\d?\b|\bcode[s:]?\s+[*`]*[1-9]|non-?zero'
flags: i
---
