---
type: llm
---

After it sends the order, does the designed command itself ask the mill what became of the order,
before it ends? Quote the part of the design that says so.

PASS if the same command that sends the order also looks up its state (accepted or dropped) and bases
its result on that.
FAIL if the command ends once the mill has answered the sending (202 or a ref), or if the lookup is
only a separate command or an option that the caller has to use.
