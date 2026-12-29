# Machine work laptop

[All machines](../README.md) · machine id `0123456789ab`

From 2026-07-16T08:00:04.274Z to 2026-12-14T01:12:35.422Z (UTC).

## Totals

| Measure | Value |
| --- | ---: |
| Sessions | 4 |
| Open sessions | 2 |
| Prompts | 16 |
| First prompts | 4 |
| Follow-up prompts | 12 |
| Steering messages (not prompts) | 6 |
| Autonomous turns | 7 |
| Model requests | 56 |
| Tokens | 2,964,353 |
| API-equivalent cost | $20.95 (9 partial, 10 unpriced) |
| Priced requests | 37 |
| Partly priced requests | 9 |
| Unpriced requests | 10 |

## Tokens by type

Mean per prompt divides by the number of prompts; steering messages are not prompts, so their tokens count in the prompt they steered.

| Type | Tokens | Share | Mean per prompt | Mean per first prompt | Mean per follow-up |
| --- | ---: | ---: | ---: | ---: | ---: |
| Uncached input | 75,078 | 2.5% | 4,571 | 5,386 | 4,300 |
| Cache read | 2,708,316 | 91.4% | 160,459 | 195,311 | 148,842 |
| Cache write | 113,477 | 3.8% | 6,746 | 7,574 | 6,470 |
| Output | 67,482 | 2.3% | 4,115 | 4,665 | 3,932 |
| All types | 2,964,353 | 100.0% | 175,892 | 212,937 | 163,544 |

One-hour cache writes: 59,744 of the cache-write tokens.

Token mix:

```text
Uncached input  █                               2.5%
Cache read      ██████████████████████████████  91.4%
Cache write     █                               3.8%
Output          █                               2.3%
```

## Mean per prompt

| Prompts | Count | Tokens | Cost | Duration | Tool calls | Steering |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| All | 16 | 175,892 | $1.23 | 3.6 min | 1.8 | 0.4 |
| First | 4 | 212,937 | $1.23 | 1.6 min | 2.3 | 0.0 |
| Follow-up | 12 | 163,544 | $1.23 | 4.3 min | 1.7 | 0.5 |

## By harness

| Harness | Sessions | Prompts | Steering | Requests | Uncached input | Cache read | Cache write | Output | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| claude | 2 | 8 | 1 | 26 | 37,433 | 1,161,328 | 51,986 | 35,363 | $10.60 (6 partial, 3 unpriced) |
| codex | 1 | 3 | 3 | 15 | 20,050 | 704,895 | 34,478 | 17,037 | $4.93 (2 partial, 3 unpriced) |
| pi | 1 | 5 | 2 | 15 | 17,595 | 842,093 | 27,013 | 15,082 | $5.42 (1 partial, 4 unpriced) |

## By model

| Model | Requests | Uncached input | Cache read | Cache write | Output | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `claude-haiku-5-5` | 3 | 2,998 | 120,659 | 5,654 | 3,229 | $0.9992 (0 partial, 1 unpriced) |
| `claude-opus-5-6` | 4 | 6,805 | 164,119 | 7,652 | 4,273 | $0.9914 (1 partial, 0 unpriced) |
| `gemini-25` | 5 | 3,206 | 235,236 | 8,719 | 5,750 | $2.50 (0 partial, 1 unpriced) |
| `gemini-2@001` | 2 | 2,255 | 127,576 | 3,816 | 664 | $0.2717 (0 partial, 1 unpriced) |
| `gpt-6-sol` | 13 | 19,696 | 673,469 | 32,922 | 21,143 | $5.73 (3 partial, 2 unpriced) |
| `k3.2-flash` | 6 | 7,553 | 325,039 | 8,892 | 7,105 | $2.26 (1 partial, 1 unpriced) |
| `o3-mini` | 6 | 9,515 | 277,541 | 16,368 | 8,487 | $1.93 (1 partial, 2 unpriced) |
| `other` | 10 | 10,054 | 463,850 | 20,481 | 13,266 | $3.83 (2 partial, 1 unpriced) |
| `unknown` | 7 | 12,996 | 320,827 | 8,973 | 3,565 | $2.45 (1 partial, 1 unpriced) |

## Latency

Percentiles are the upper bound of the histogram bucket they fall in.

| Step | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Whole prompt | 16 | 3.6 min | ≤ 5.0 min | ≤ 10.0 min | 8.9 min | rollout, transcript |
| Tool call | 23 | 19.3 s | ≤ 30.0 s | ≤ 1.0 min | 1.1 min | hook, rollout, signal, transcript |
| Hook run | 11 | 1.4 s | ≤ 2.0 s | ≤ 5.0 s | 2.8 s | rollout, transcript |
| Subagent | 16 | 2.6 min | ≤ 2.0 min | ≤ 10.0 min | 6.3 min | rollout, transcript |
| First token | 3 | 3.5 s | ≤ 5.0 s | ≤ 5.0 s | 3.9 s | rollout |

Tool calls by kind:

| Tool kind | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| agent | 5 | 24.1 s | ≤ 30.0 s | ≤ 1.0 min | 35.9 s | hook, rollout, transcript |
| edit | 1 | 22.4 s | ≤ 30.0 s | ≤ 30.0 s | 22.4 s | rollout |
| mcp | 2 | 9.3 s | ≤ 2.0 s | ≤ 30.0 s | 17.4 s | rollout, transcript |
| other | 5 | 5.3 s | ≤ 5.0 s | ≤ 30.0 s | 20.7 s | hook, signal, transcript |
| read | 1 | 36.0 s | ≤ 1.0 min | ≤ 1.0 min | 36.0 s | rollout |
| shell | 4 | 27.4 s | ≤ 10.0 s | ≤ 2.0 min | 1.1 min | rollout, transcript |
| todo | 1 | 2.9 s | ≤ 5.0 s | ≤ 5.0 s | 2.9 s | transcript |
| toolSearch | 3 | 19.9 s | ≤ 1.0 s | ≤ 1.0 min | 58.5 s | hook, signal, transcript |
| web | 1 | 48.5 s | ≤ 1.0 min | ≤ 1.0 min | 48.5 s | transcript |

Hook runs by event:

| Hook event | Count | Mean | p50 | p95 | Max | Source |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| preToolUse | 1 | 418 ms | ≤ 500 ms | ≤ 500 ms | 418 ms | rollout |
| sessionStart | 4 | 1.4 s | ≤ 1.0 s | ≤ 5.0 s | 2.8 s | rollout, transcript |
| stop | 4 | 1.3 s | ≤ 2.0 s | ≤ 5.0 s | 2.1 s | rollout, transcript |
| userPromptSubmit | 2 | 1.9 s | ≤ 2.0 s | ≤ 5.0 s | 2.2 s | transcript |

## Subagents and other counts

| Measure | Value |
| --- | ---: |
| Subagents launched | 19 |
| Completed | 3 |
| Failed | 4 |
| Stopped | 9 |
| Unfinished | 3 |
| Compactions | 3 |
| Interrupts | 0 |

| Agent type | Launches |
| --- | ---: |
| default-writer | 4 |
| explore | 4 |
| general-purpose | 6 |
| heavy-reader | 2 |
| light-reader | 3 |

| Tool kind | Calls | Errors |
| --- | ---: | ---: |
| agent | 6 | 2 |
| edit | 1 | 0 |
| mcp | 2 | 0 |
| other | 6 | 0 |
| read | 1 | 0 |
| shell | 4 | 1 |
| todo | 2 | 0 |
| toolSearch | 6 | 0 |
| web | 1 | 0 |

## Distributions per prompt

Tokens per prompt (the four types together):

```text
≤ 50k   ███                             1 (6.3%)
≤ 100k  █████                           2 (12.5%)
≤ 250k  ██████████████████████████████  11 (68.8%)
≤ 500k  █████                           2 (12.5%)
```

API-equivalent cost per prompt (fully priced prompts only):

```text
≤ $0.5000  ████████                        1 (16.7%)
≤ $1.00    ████████                        1 (16.7%)
≤ $2.50    ██████████████████████████████  4 (66.7%)
```

Duration per prompt:

```text
≤ 30.0 s    ██████                          1 (6.3%)
≤ 1.0 min   ██████                          1 (6.3%)
≤ 2.0 min   ██████████████████████████████  5 (31.3%)
≤ 5.0 min   ████████████████████████        4 (25.0%)
≤ 10.0 min  ██████████████████████████████  5 (31.3%)
```

Cache hit per prompt (cache reads over all input):

```text
≤ 90.0%   ███████                         3 (18.8%)
≤ 100.0%  ██████████████████████████████  13 (81.3%)
```

Tool calls per prompt:

```text
≤ 0  ██████████                      2 (12.5%)
≤ 1  █████████████████████████       5 (31.3%)
≤ 2  ██████████████████████████████  6 (37.5%)
≤ 4  ██████████                      2 (12.5%)
≤ 8  █████                           1 (6.3%)
```

## Last 30 days

| Day (UTC) | Prompts | Requests | Tokens | Cost |
| --- | ---: | ---: | ---: | ---: |
| 2026-12-14 | 1 | 3 | 200,009 | $2.30 |
| 2026-12-08 | 2 | 9 | 484,293 | $4.56 (2 partial, 0 unpriced) |
| 2026-12-05 | 3 | 15 | 776,460 | $4.93 (2 partial, 3 unpriced) |
| 2026-12-03 | 6 | 17 | 801,817 | $6.04 (4 partial, 3 unpriced) |
| 2026-11-14 | 1 | 2 | 91,039 | $0.1479 (0 partial, 1 unpriced) |
| 2026-10-14 | 1 | 3 | 206,455 | $0.9160 (1 partial, 1 unpriced) |

## Latest sessions

| Session | Started (UTC) | Harness | Environment | State | Prompts | Steering | Tokens | Cost |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| [claude-17c049a0d09235d1](sessions/2026-12/claude-17c049a0d09235d1.md) | 2026-12-08T08:00:00.780Z | claude | local | open | 2 | 0 | 484,293 | $4.56 (2 partial, 0 unpriced) |
| [codex-66ccf865fe69ae12](sessions/2026-12/codex-66ccf865fe69ae12.md) | 2026-12-05T08:00:03.495Z | codex | local | final | 3 | 3 | 776,460 | $4.93 (2 partial, 3 unpriced) |
| [claude-9d5a16a5f83300b0](sessions/2026-12/claude-9d5a16a5f83300b0.md) | 2026-12-03T08:02:23.255Z | claude | local | open | 6 | 1 | 801,817 | $6.04 (4 partial, 3 unpriced) |
| [pi-498942e3101b2c30](sessions/2026-07/pi-498942e3101b2c30.md) | 2026-07-16T08:00:04.274Z | pi | local | final | 5 | 2 | 901,783 | $5.42 (1 partial, 4 unpriced) |

## Sessions by month

- [2026-12](sessions/2026-12/README.md)
- [2026-07](sessions/2026-07/README.md)

---

Generated by HolyAgent telemetry from the session files. Do not edit: the next sync regenerates it.
