# HolyAgent telemetry

From 2026-07-16T08:00:04.274Z to 2026-12-14T01:12:35.422Z (UTC).

## Totals

| Measure | Value |
| --- | ---: |
| Sessions | 7 |
| Open sessions | 2 |
| Prompts | 22 |
| First prompts | 7 |
| Follow-up prompts | 15 |
| Steering messages (not prompts) | 10 |
| Autonomous turns | 11 |
| Model requests | 70 |
| Tokens | 3,649,687 |
| API-equivalent cost | $25.00 (13 partial, 13 unpriced) |
| Priced requests | 44 |
| Partly priced requests | 13 |
| Unpriced requests | 13 |

## Machines

| Machine | Harnesses | Sessions | Prompts | Tokens | Cost |
| --- | ---: | ---: | ---: | ---: | ---: |
| [work laptop](0123456789ab/README.md) | claude, codex, pi | 4 | 16 | 2,964,353 | $20.95 (9 partial, 10 unpriced) |
| [ba9876543210](ba9876543210/README.md) | agy, claude | 2 | 5 | 781,686 | $4.37 (4 partial, 1 unpriced) |
| 2 cloud containers | claude | 2 | 3 | 387,941 | $4.23 (2 partial, 2 unpriced) |

## Tokens by type

Mean per prompt divides by the number of prompts; steering messages are not prompts, so their tokens count in the prompt they steered.

| Type | Tokens | Share | Mean per prompt | Mean per first prompt | Mean per follow-up |
| --- | ---: | ---: | ---: | ---: | ---: |
| Uncached input | 97,260 | 2.7% | 4,242 | 4,237 | 4,244 |
| Cache read | 3,322,360 | 91.0% | 145,821 | 153,958 | 142,024 |
| Cache write | 148,235 | 4.1% | 6,425 | 6,303 | 6,482 |
| Output | 81,832 | 2.2% | 3,657 | 3,646 | 3,661 |
| All types | 3,649,687 | 100.0% | 160,144 | 168,144 | 156,411 |

One-hour cache writes: 69,517 of the cache-write tokens.

Token mix:

```text
Uncached input  █                               2.7%
Cache read      ██████████████████████████████  91.0%
Cache write     █                               4.1%
Output          █                               2.2%
```

## Mean per prompt

| Prompts | Count | Tokens | Cost | Duration | Tool calls | Steering |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All | 22 | 160,144 | $1.12 | 3.4 min | 1.7 | 0.5 |
| First | 7 | 168,144 | $0.9642 | 1.9 min | 1.7 | 0.1 |
| Follow-up | 15 | 156,411 | $1.19 | 4.0 min | 1.7 | 0.6 |

## By harness

| Harness | Sessions | Prompts | Steering | Requests | Uncached input | Cache read | Cache write | Output | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| agy | 1 | 1 | 0 | 4 | 4,687 | 247,263 | 9,041 | 3,542 | $0.8245 (1 partial, 0 unpriced) |
| claude | 4 | 13 | 5 | 36 | 54,928 | 1,528,109 | 77,703 | 46,171 | $13.82 (9 partial, 6 unpriced) |
| codex | 1 | 3 | 3 | 15 | 20,050 | 704,895 | 34,478 | 17,037 | $4.93 (2 partial, 3 unpriced) |
| pi | 1 | 5 | 2 | 15 | 17,595 | 842,093 | 27,013 | 15,082 | $5.42 (1 partial, 4 unpriced) |

## By model

| Model | Requests | Uncached input | Cache read | Cache write | Output | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `claude-haiku-5-5` | 5 | 3,315 | 222,208 | 9,031 | 4,730 | $1.70 (0 partial, 1 unpriced) |
| `claude-opus-5-6` | 6 | 7,436 | 298,654 | 15,306 | 6,524 | $2.21 (1 partial, 0 unpriced) |
| `gemini-25` | 5 | 4,983 | 274,046 | 8,429 | 6,835 | $2.04 (0 partial, 1 unpriced) |
| `gemini-2@001` | 8 | 12,178 | 302,450 | 12,010 | 7,324 | $3.18 (4 partial, 2 unpriced) |
| `gpt-6-sol` | 10 | 16,262 | 524,305 | 26,413 | 17,754 | $3.62 (2 partial, 2 unpriced) |
| `k3.2-flash` | 6 | 5,371 | 266,537 | 12,013 | 6,173 | $1.93 (1 partial, 1 unpriced) |
| `o3-mini` | 5 | 9,436 | 229,540 | 12,552 | 6,577 | $1.45 (1 partial, 2 unpriced) |
| `other` | 18 | 26,351 | 855,522 | 43,608 | 21,094 | $5.60 (4 partial, 3 unpriced) |
| `unknown` | 7 | 11,928 | 349,098 | 8,873 | 4,821 | $3.25 (0 partial, 1 unpriced) |

## Latency

Percentiles are the upper bound of the histogram bucket they fall in.

| Step | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Whole prompt | 22 | 3.4 min | ≤ 5.0 min | ≤ 10.0 min | 8.9 min | rollout, transcript |
| Tool call | 33 | 23.8 s | ≤ 30.0 s | ≤ 2.0 min | 1.1 min | hook, rollout, signal, transcript |
| Hook run | 13 | 1.5 s | ≤ 2.0 s | ≤ 5.0 s | 2.8 s | rollout, transcript |
| Subagent | 16 | 2.6 min | ≤ 2.0 min | ≤ 10.0 min | 6.3 min | rollout, transcript |
| First token | 3 | 3.5 s | ≤ 5.0 s | ≤ 5.0 s | 3.9 s | rollout |

Tool calls by kind:

| Tool kind | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| agent | 4 | 39.0 s | ≤ 1.0 min | ≤ 2.0 min | 1.1 min | rollout, transcript |
| edit | 2 | 13.4 s | ≤ 5.0 s | ≤ 30.0 s | 22.4 s | hook, rollout |
| mcp | 5 | 27.3 s | ≤ 30.0 s | ≤ 2.0 min | 1.0 min | rollout, transcript |
| other | 7 | 12.8 s | ≤ 5.0 s | ≤ 1.0 min | 55.1 s | hook, signal, transcript |
| read | 3 | 41.0 s | ≤ 1.0 min | ≤ 2.0 min | 1.1 min | rollout, transcript |
| shell | 5 | 27.5 s | ≤ 30.0 s | ≤ 2.0 min | 1.1 min | rollout, transcript |
| todo | 2 | 3.6 s | ≤ 5.0 s | ≤ 5.0 s | 4.3 s | transcript |
| toolSearch | 4 | 15.5 s | ≤ 1.0 s | ≤ 1.0 min | 58.5 s | hook, signal, transcript |
| web | 1 | 48.5 s | ≤ 1.0 min | ≤ 1.0 min | 48.5 s | transcript |

Hook runs by event:

| Hook event | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| other | 1 | 1.5 s | ≤ 2.0 s | ≤ 2.0 s | 1.5 s | transcript |
| preToolUse | 2 | 1.5 s | ≤ 500 ms | ≤ 5.0 s | 2.6 s | rollout, transcript |
| sessionStart | 4 | 1.6 s | ≤ 1.0 s | ≤ 5.0 s | 2.8 s | rollout, transcript |
| stop | 5 | 1.1 s | ≤ 2.0 s | ≤ 5.0 s | 2.1 s | rollout, transcript |
| userPromptSubmit | 1 | 2.2 s | ≤ 5.0 s | ≤ 5.0 s | 2.2 s | transcript |

## Subagents and other counts

| Measure | Value |
| --- | ---: |
| Subagents launched | 20 |
| Completed | 6 |
| Failed | 3 |
| Stopped | 7 |
| Unfinished | 4 |
| Compactions | 5 |
| Interrupts | 1 |

| Agent type | Launches |
| --- | ---: |
| default-writer | 5 |
| explore | 4 |
| general-purpose | 5 |
| heavy-reader | 3 |
| light-reader | 3 |

| Tool kind | Calls | Errors |
| --- | ---: | ---: |
| agent | 5 | 3 |
| edit | 2 | 0 |
| mcp | 5 | 0 |
| other | 8 | 0 |
| read | 3 | 0 |
| shell | 5 | 2 |
| todo | 3 | 0 |
| toolSearch | 6 | 0 |
| web | 1 | 0 |

## Distributions per prompt

Tokens per prompt (the four types together):

```text
≤ 25k   ██                              1 (4.5%)
≤ 50k   ██                              1 (4.5%)
≤ 100k  █████████                       4 (18.2%)
≤ 250k  ██████████████████████████████  13 (59.1%)
≤ 500k  ███████                         3 (13.6%)
```

API-equivalent cost per prompt (fully priced prompts only):

```text
≤ $0.5000  ██████                          1 (12.5%)
≤ $1.00    ████████████                    2 (25.0%)
≤ $2.50    ██████████████████████████████  5 (62.5%)
```

Duration per prompt:

```text
≤ 30.0 s    █████████                       2 (9.1%)
≤ 1.0 min   █████████                       2 (9.1%)
≤ 2.0 min   ██████████████████████████      6 (27.3%)
≤ 5.0 min   ██████████████████████████████  7 (31.8%)
≤ 10.0 min  █████████████████████           5 (22.7%)
```

Cache hit per prompt (cache reads over all input):

```text
≤ 70.0%   ██                              1 (4.5%)
≤ 80.0%                                   0 (0.0%)
≤ 90.0%   ███████                         4 (18.2%)
≤ 100.0%  ██████████████████████████████  17 (77.3%)
```

Tool calls per prompt:

```text
≤ 0  ███████████                     3 (13.6%)
≤ 1  ██████████████████████████████  8 (36.4%)
≤ 2  ██████████████████████████      7 (31.8%)
≤ 4  ███████████                     3 (13.6%)
≤ 8  ████                            1 (4.5%)
```

## Last 30 days

| Day (UTC) | Prompts | Requests | Tokens | Cost |
| --- | ---: | ---: | ---: | ---: |
| 2026-12-14 | 1 | 3 | 200,009 | $2.30 |
| 2026-12-13 | 3 | 8 | 387,941 | $4.23 (2 partial, 2 unpriced) |
| 2026-12-12 | 1 | 4 | 264,533 | $0.8245 (1 partial, 0 unpriced) |
| 2026-12-08 | 4 | 11 | 517,153 | $3.55 (3 partial, 1 unpriced) |
| 2026-12-05 | 3 | 15 | 776,460 | $4.93 (2 partial, 3 unpriced) |
| 2026-12-03 | 6 | 17 | 801,817 | $6.04 (4 partial, 3 unpriced) |
| 2026-11-14 | 1 | 2 | 91,039 | $0.1479 (0 partial, 1 unpriced) |
| 2026-10-14 | 1 | 3 | 206,455 | $0.9160 (1 partial, 1 unpriced) |

---

Generated by HolyAgent telemetry from the session files. Do not edit: the next sync regenerates it.
