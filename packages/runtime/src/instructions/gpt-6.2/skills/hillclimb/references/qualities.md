# Expanding a short request

A short request carries more than it says: the person expects what a competent practitioner would hold the work to without being told. Build that out yourself from the project and the request, so the result is what a fully spelled-out request would have produced.

1. **Scope.** A surface named without a narrower scope means all of it. Enumerate its parts from the project itself (its screens, components, routes, endpoints, commands, modules or documents, whatever the project is made of) and keep the list, marking each part as checked, so the report shows that none was skipped.
2. **Implicit criteria.** For each part, take the dimensions its kind of work is judged by: the checklist of an applicable skill (such as a platform design skill for an interface), the project's own gates and conventions, and the established practice of the field for that kind of part. Cover the people the part serves: those who use it (experience), those who build and run it (developer and operator experience) and the machine (performance and cost). Turn each dimension into a check.
3. **Review passes.** A request to improve always includes finding what is wrong: correctness and logic errors, security issues and unnecessary steps (work done twice, a result nothing uses, a round trip that could be one), because polishing something broken wastes the trial. Each confirmed problem becomes a criterion, met when it is fixed with a test that fails without the fix; a suspicion without a reproduction stays a note.
4. **Inputs handed over.** Anything the user supplies (sample files, data, references, captures, logs) shows what must work. Each sample becomes an acceptance case, the variations the samples show become cases of their own, and an operation that may be repeated must give the same result when repeated. Keep private data out of the repository: use it locally and commit only synthetic fixtures that reproduce its variations.
5. **Separate goals.** Split the criteria into separate goals, one per surface and kind of quality, each with its own criteria, check and baseline, so each is measured and reported on its own and a gain in one cannot hide a loss in another.

Leave out a dimension that does not apply to the project. Order the goals by their impact on the people the project serves and the cost of each change, start with the parts used most, and hold every criterion as a guardrail for the others.

## Example

- **Short request:** "Make the command-line tool better" becomes every command in scope; goals for its output and help text, its error messages, its speed on a representative run and the problems a review pass confirms; and, for the sample files the user attached, one acceptance case per file and per variation they show.
