# Machine ba9876543210

[All machines](../README.md) · machine id `ba9876543210`

From 2026-12-08T08:00:07.745Z to 2026-12-12T08:07:19.957Z (UTC).

## Totals

| Measure | Value |
| --- | ---: |
| Sessions | 2 |
| Open sessions | 0 |
| Prompts | 5 |
| First prompts | 2 |
| Follow-up prompts | 3 |
| Steering messages (not prompts) | 3 |
| Autonomous turns | 3 |
| Model requests | 15 |
| Tokens | 781,686 |
| API-equivalent cost | $4.37 (4 partial, 1 unpriced) |
| Priced requests | 10 |
| Partly priced requests | 4 |
| Unpriced requests | 1 |

## Tokens by type

Mean per prompt divides by the number of prompts; steering messages are not prompts, so their tokens count in the prompt they steered.

| Type | Tokens | Share | Mean per prompt | Mean per first prompt | Mean per follow-up |
| --- | ---: | ---: | ---: | ---: | ---: |
| Uncached input | 20,004 | 2.6% | 3,499 | 2,458 | 4,192 |
| Cache read | 713,784 | 91.3% | 142,436 | 126,578 | 153,008 |
| Cache write | 33,045 | 4.2% | 5,956 | 6,088 | 5,868 |
| Output | 14,853 | 1.9% | 2,959 | 2,213 | 3,457 |
| All types | 781,686 | 100.0% | 154,849 | 137,336 | 166,525 |

One-hour cache writes: 10,911 of the cache-write tokens.

Token mix:

```text
Uncached input  █                               2.6%
Cache read      ██████████████████████████████  91.3%
Cache write     █                               4.2%
Output          █                               1.9%
```

## Mean per prompt

| Prompts | Count | Tokens | Cost | Duration | Tool calls | Steering |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All | 5 | 154,849 | $0.8739 | 2.6 min | 2.0 | 0.6 |
| First | 2 | 137,336 | $0.4921 | 2.2 min | 1.5 | 0.0 |
| Follow-up | 3 | 166,525 | $1.13 | 2.9 min | 2.3 | 1.0 |

## By harness

| Harness | Sessions | Prompts | Steering | Requests | Uncached input | Cache read | Cache write | Output | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| agy | 1 | 1 | 0 | 4 | 4,687 | 247,263 | 9,041 | 3,542 | $0.8245 (1 partial, 0 unpriced) |
| claude | 1 | 4 | 3 | 11 | 15,317 | 466,521 | 24,004 | 11,311 | $3.55 (3 partial, 1 unpriced) |

## By model

| Model | Requests | Uncached input | Cache read | Cache write | Output | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `claude-haiku-5-5` | 2 | 317 | 101,549 | 3,377 | 1,501 | $0.7057 |
| `claude-opus-5-6` | 1 | 121 | 64,700 | 3,830 | 458 | $0.4403 |
| `gemini-25` | 1 | 2,368 | 60,505 | 131 | 1,224 | $0.0189 |
| `gemini-2@001` | 2 | 961 | 58,298 | 3,643 | 2,913 | $0.5026 (2 partial, 0 unpriced) |
| `gpt-6-sol` | 1 | 1,094 | 48,962 | 252 | 1,817 | $0.3750 |
| `k3.2-flash` | 1 | 426 | 28,571 | 3,194 | 558 | $0.3923 |
| `other` | 6 | 13,352 | 265,555 | 18,586 | 3,905 | $1.06 (2 partial, 1 unpriced) |
| `unknown` | 1 | 1,365 | 85,644 | 32 | 2,477 | $0.8698 |

## Latency

Percentiles are the upper bound of the histogram bucket they fall in.

| Step | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Whole prompt | 5 | 2.6 min | ≤ 5.0 min | ≤ 5.0 min | 3.9 min | transcript |
| Tool call | 9 | 31.5 s | ≤ 30.0 s | ≤ 2.0 min | 1.1 min | hook, transcript |
| Hook run | 4 | 1.4 s | ≤ 1.0 s | ≤ 5.0 s | 2.6 s | transcript |
| Subagent | 2 | 53.0 s | ≤ 1.0 min | ≤ 2.0 min | 1.3 min | transcript |
| First token | not measured |  |  |  |  |  |

Tool calls by kind:

| Tool kind | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| agent | 1 | 1.1 min | ≤ 2.0 min | ≤ 2.0 min | 1.1 min | transcript |
| edit | 1 | 4.3 s | ≤ 5.0 s | ≤ 5.0 s | 4.3 s | hook |
| mcp | 3 | 39.3 s | ≤ 1.0 min | ≤ 2.0 min | 1.0 min | transcript |
| other | 1 | 23.9 s | ≤ 30.0 s | ≤ 30.0 s | 23.9 s | transcript |
| read | 1 | 1.1 min | ≤ 2.0 min | ≤ 2.0 min | 1.1 min | transcript |
| todo | 1 | 4.3 s | ≤ 5.0 s | ≤ 5.0 s | 4.3 s | transcript |
| toolSearch | 1 | 2.2 s | ≤ 5.0 s | ≤ 5.0 s | 2.2 s | transcript |

Hook runs by event:

| Hook event | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| other | 1 | 1.5 s | ≤ 2.0 s | ≤ 2.0 s | 1.5 s | transcript |
| preToolUse | 1 | 2.6 s | ≤ 5.0 s | ≤ 5.0 s | 2.6 s | transcript |
| sessionStart | 1 | 942 ms | ≤ 1.0 s | ≤ 1.0 s | 942 ms | transcript |
| stop | 1 | 423 ms | ≤ 500 ms | ≤ 500 ms | 423 ms | transcript |

## Subagents and other counts

| Measure | Value |
| --- | ---: |
| Subagents launched | 3 |
| Completed | 2 |
| Failed | 0 |
| Stopped | 0 |
| Unfinished | 1 |
| Compactions | 0 |
| Interrupts | 0 |

| Agent type | Launches |
| --- | ---: |
| default-writer | 1 |
| general-purpose | 1 |
| heavy-reader | 1 |

| Tool kind | Calls | Errors |
| --- | ---: | ---: |
| agent | 1 | 1 |
| edit | 1 | 0 |
| mcp | 3 | 0 |
| other | 2 | 0 |
| read | 1 | 0 |
| todo | 1 | 0 |
| toolSearch | 1 | 0 |

## Distributions per prompt

Tokens per prompt (the four types together):

```text
≤ 25k   ███████████████                 1 (20.0%)
≤ 50k                                   0 (0.0%)
≤ 100k  ███████████████                 1 (20.0%)
≤ 250k  ███████████████                 1 (20.0%)
≤ 500k  ██████████████████████████████  2 (40.0%)
```

API-equivalent cost per prompt (fully priced prompts only):

```text
≤ $1.00  ██████████████████████████████  1 (50.0%)
≤ $2.50  ██████████████████████████████  1 (50.0%)
```

Duration per prompt:

```text
≤ 1.0 min  ██████████                      1 (20.0%)
≤ 2.0 min  ██████████                      1 (20.0%)
≤ 5.0 min  ██████████████████████████████  3 (60.0%)
```

Cache hit per prompt (cache reads over all input):

```text
≤ 70.0%   ████████                        1 (20.0%)
≤ 80.0%                                   0 (0.0%)
≤ 90.0%                                   0 (0.0%)
≤ 100.0%  ██████████████████████████████  4 (80.0%)
```

Tool calls per prompt:

```text
≤ 0  ███████████████                 1 (20.0%)
≤ 1  ███████████████                 1 (20.0%)
≤ 2  ███████████████                 1 (20.0%)
≤ 4  ██████████████████████████████  2 (40.0%)
```

## Last 30 days

| Day (UTC) | Prompts | Requests | Tokens | Cost |
| --- | ---: | ---: | ---: | ---: |
| 2026-12-12 | 1 | 4 | 264,533 | $0.8245 (1 partial, 0 unpriced) |
| 2026-12-08 | 4 | 11 | 517,153 | $3.55 (3 partial, 1 unpriced) |

## Latest sessions

| Session | Started (UTC) | Harness | Environment | State | Prompts | Steering | Tokens | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [agy-e98d1e20c87644aa](sessions/2026-12/agy-e98d1e20c87644aa.md) | 2026-12-12T08:00:00.008Z | agy | local | final | 1 | 0 | 264,533 | $0.8245 (1 partial, 0 unpriced) |
| [claude-17c049a0d09235d1](sessions/2026-12/claude-17c049a0d09235d1.md) | 2026-12-08T08:00:07.745Z | claude | local | final | 4 | 3 | 517,153 | $3.55 (3 partial, 1 unpriced) |

## Sessions by month

- [2026-12](sessions/2026-12/README.md)

---

Generated by HolyAgent telemetry from the session files. Do not edit: the next sync regenerates it.
