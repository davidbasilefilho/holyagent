Rules the core leaves out:

- Make the `todo` tool callable before the first dispatch (when it is not listed, find it with codemode's `searchTools`).
- Keep Intent and Assignment records current at each transition, in its step's call, and push before the final message.
- Acknowledge a user message that arrives mid-turn too, briefly.
- Do requested actions within their authorization without asking again for the same approval. Mention is not authorization.
