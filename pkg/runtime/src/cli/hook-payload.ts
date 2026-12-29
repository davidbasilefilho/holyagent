import { Schema } from "effect"

/** What a hook reads from the host's payload; the other fields are of no use here. */
export const Payload = Schema.Struct({
  tool_name: Schema.optionalKey(Schema.String),
  agent_type: Schema.optionalKey(Schema.String),
  agent_id: Schema.optionalKey(Schema.String),
  cwd: Schema.optionalKey(Schema.String),
  session_id: Schema.optionalKey(Schema.String),
  transcript_path: Schema.optionalKey(Schema.Unknown),
  hook_event_name: Schema.optionalKey(Schema.String),
  source: Schema.optionalKey(Schema.String),
  prompt: Schema.optionalKey(Schema.String),
  last_assistant_message: Schema.optionalKey(Schema.Unknown),
  // The Stop fields that tell whether anything still runs. They are read as they come, so a host
  // that changes their shape leaves the stop hook silent instead of failing every other hook.
  stop_hook_active: Schema.optionalKey(Schema.Unknown),
  background_tasks: Schema.optionalKey(Schema.Unknown),
  session_crons: Schema.optionalKey(Schema.Unknown),
})
