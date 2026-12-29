import { Effect, Schema } from "effect"

import { ARENA_DATASET, type ArenaDatasetBoard } from "../../pkg/core/src/routing/primary-data.ts"
import { decodeFrom, open, SOURCE_NAMES, type SourceDecodeError } from "./extract.ts"

/**
 * The arena.ai boards, read from the dataset arena.ai itself publishes on Hugging Face, since its
 * pages refuse a headless browser. The board of 3D sites and the steering index are not in the
 * dataset (its `agent_steerability` is another measure), so `pkg/core/src/pi/role-evidence.ts`
 * keeps their last reading by hand.
 */

/** Where one board is in the dataset, and the columns that hold its score and interval. */
interface ArenaSource {
  readonly config: string
  readonly category: string
  readonly columns: readonly [score: string, lower: string, upper: string]
}

const RATING = ["rating", "rating_lower", "rating_upper"] as const
const INDEX = ["index_score", "index_score_ci_lower", "index_score_ci_upper"] as const

const SOURCES: Readonly<Record<ArenaDatasetBoard, ArenaSource>> = {
  E5: { config: "webdev", category: "overall", columns: RATING },
  E7: { config: "agent_task_outcome", category: "overall", columns: INDEX },
  E9: { config: "vision_style_control", category: "overall", columns: RATING },
  E10: { config: "text_style_control", category: "creative_writing", columns: RATING },
  E11: { config: "text_style_control", category: "coding", columns: RATING },
}

/** The boards the refresh reads. */
export const ARENA_BOARDS = Object.keys(SOURCES) as ReadonlyArray<ArenaDatasetBoard>

/** The models read from the boards, as arena.ai names them without the effort in brackets. */
export const ARENA_MODELS: ReadonlyArray<string> = [
  "GPT-6.3 Astra",
  "GPT-6.1 Sol",
  "GPT-6.1 Terra",
  "GPT-6 Luna",
  "Claude Opus 5.6",
  "Claude Sonnet 5.6",
  "Claude Sonnet 5.5",
  "Claude Haiku 5.5",
  "MiniMax-M4",
  "MiniMax-M3.1-Flash",
  "GLM-5.4",
  "GLM-5.3-Flash",
  "Kimi K3.1 Pro",
  "Kimi K3.2 Flash",
]

/** One page of the dataset's rows: the target models of one board, in one request. */
export const arenaUrl = (board: ArenaDatasetBoard): string => {
  const { config, category } = SOURCES[board]
  const names = ARENA_MODELS.map((name) => `"model_name" LIKE '${name}%'`).join(" OR ")
  const query = new URLSearchParams({
    dataset: ARENA_DATASET,
    config,
    split: "latest",
    where: `"category"='${category}' AND (${names})`,
    length: "100",
  })
  return `https://datasets-server.huggingface.co/filter?${query}`
}

const Answer = Schema.fromJsonString(
  open({
    num_rows_total: Schema.Finite,
    rows: Schema.Array(open({ row: Schema.Record(Schema.String, Schema.Unknown) })),
  }),
)

/** One model at one effort on one board. */
export interface ArenaRow {
  readonly board: ArenaDatasetBoard
  readonly model: string
  /** The effort the board names, or `default` where it names none. */
  readonly effort: string
  readonly score: number
  readonly lower: number
  readonly upper: number
  /** The date the board was published. */
  readonly published: string
}

/**
 * Reads one board's answer, the best score first. A row that does not decode, or a cut answer,
 * fails the extraction.
 */
export const arenaRows = (
  board: ArenaDatasetBoard,
  text: string,
): Effect.Effect<ReadonlyArray<ArenaRow>, SourceDecodeError> =>
  Effect.gen(function* () {
    const source = `${SOURCE_NAMES.arena} ${board}`
    const { columns } = SOURCES[board]
    const [score, lower, upper] = columns
    const Row = open({
      model_name: Schema.String,
      leaderboard_publish_date: Schema.String,
      [score]: Schema.Finite,
      [lower]: Schema.Finite,
      [upper]: Schema.Finite,
    })
    const answer = yield* decodeFrom(source, Answer, text)
    // A longer answer than one page would drop models without a sign.
    yield* decodeFrom(source, Schema.Literal(answer.rows.length), answer.num_rows_total)
    const rows: Array<ArenaRow> = []
    for (const { row } of answer.rows) {
      const read = yield* decodeFrom(source, Row, row)
      const [, model = "", effort] = /^(.*?)(?: \((\w+)\))?$/.exec(read.model_name) ?? []
      // `LIKE` also finds longer names, such as a preview of the model.
      if (!ARENA_MODELS.includes(model)) continue
      const rounded = (column: string) => Math.round(Number(read[column]))
      rows.push({
        board,
        model,
        effort: effort?.toLowerCase() ?? "default",
        score: rounded(score),
        lower: rounded(lower),
        upper: rounded(upper),
        published: read.leaderboard_publish_date,
      })
    }
    return rows.toSorted((a, b) => b.score - a.score)
  })
