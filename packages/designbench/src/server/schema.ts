import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core"

/**
 * The tables of the results site's D1 database: Better Auth's four tables, the key-value table that
 * keeps the auth secret the Worker generates for itself, the collaborators who may evaluate and the
 * evaluators' data. The migrations in `drizzle/` are the SQL of exactly these definitions; a test
 * applies them and writes through them.
 */

/**
 * A signed-in GitHub user. `githubLogin` is the login and `githubId` the immutable numeric account
 * id the profile named at sign-in; the id is what a write is bound to, because a login can be
 * renamed and re-registered.
 */
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  githubLogin: text("github_login"),
  githubId: text("github_id"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
})

/** A browser session of a signed-in user. */
export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
)

/** The link between a user and the GitHub account that signed in. */
export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("account_user_id_idx").on(table.userId)],
)

/** A short-lived value Better Auth keeps while a sign-in is in progress. */
export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
)

/** Settings the Worker keeps for itself; today only the auth secret it generates on first start. */
export const authConfig = sqliteTable("auth_config", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
})

/**
 * One star rating of one criterion group of one vision of one run (a criterion, for a score saved
 * before groups), as the 0 to 1000 score of the dev schema. `evaluator` is the immutable GitHub
 * account id of the person it belongs to, because a login can be renamed and re-registered;
 * `writer` is the login that account wrote it under, so the collaborator behind every score stays
 * on record. `id` is derived from the other columns so a rating is written once and then replaced.
 */
export const humanScores = sqliteTable(
  "human_scores",
  {
    id: text("id").primaryKey(),
    evaluator: text("evaluator").notNull(),
    round: text("round").notNull(),
    runId: text("run_id").notNull(),
    condition: text("condition").notNull(),
    vision: integer("vision").notNull(),
    criterion: text("criterion").notNull(),
    score: integer("score").notNull(),
    // How the vision compares with the baseline's of the same number, for a group's score: `worse`,
    // `equal` or `better`. Empty for a criterion score saved before groups, and until it is chosen.
    versus: text("versus"),
    writer: text("writer").notNull().default(""),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("human_scores_cell_idx").on(
      table.evaluator,
      table.round,
      table.condition,
      table.vision,
      table.criterion,
    ),
  ],
)

/**
 * A remark about one element of one vision: the dev schema's element note, with `widths`, `sizes`
 * (a terminal's, as `80x24`), `region` and `about` stored as JSON text. `noteId` is the note's
 * stable name, unique in its vision, and `id` the key derived from it and the columns that locate
 * it.
 */
export const humanNotes = sqliteTable(
  "human_notes",
  {
    id: text("id").primaryKey(),
    noteId: text("note_id").notNull(),
    evaluator: text("evaluator").notNull(),
    round: text("round").notNull(),
    runId: text("run_id").notNull(),
    condition: text("condition").notNull(),
    vision: integer("vision").notNull(),
    criterion: text("criterion").notNull(),
    element: text("element").notNull(),
    note: text("note").notNull(),
    widths: text("widths"),
    sizes: text("sizes"),
    region: text("region"),
    selector: text("selector"),
    pattern: text("pattern"),
    about: text("about"),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [index("human_notes_run_idx").on(table.round, table.condition, table.vision)],
)

/**
 * The GitHub accounts other than the maintainer that may evaluate: one row per account whose
 * repository permission was at least the Worker's lowest write permission when GitHub was last
 * asked. An account that never qualified has no row, and one that stops qualifying loses it.
 */
export const collaborators = sqliteTable("collaborators", {
  githubId: text("github_id").primaryKey(),
  login: text("login").notNull(),
  permission: text("permission").notNull(),
  checkedAt: integer("checked_at", { mode: "timestamp_ms" }).notNull(),
})

/**
 * What an evaluator says about one vision of one run beyond its scores: `done` when every criterion
 * is scored and the evaluator marked it evaluated, `revisit` when it needs another look. A vision
 * without a row is to evaluate or in progress, which the scores tell.
 */
export const humanStatuses = sqliteTable(
  "human_statuses",
  {
    id: text("id").primaryKey(),
    evaluator: text("evaluator").notNull(),
    round: text("round").notNull(),
    runId: text("run_id").notNull(),
    condition: text("condition").notNull(),
    vision: integer("vision").notNull(),
    status: text("status").notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("human_statuses_cell_idx").on(
      table.evaluator,
      table.round,
      table.condition,
      table.vision,
    ),
  ],
)
