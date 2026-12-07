# Security, operational and experience iteration

Scale the checks to the change. Use representative scenarios at the real entry point for both revisions, record versions and conditions, and separate installation from use. Turn a known defect or exploit into a reproduction that fails on the baseline and passes on the candidate. For security, defensive and operational improvements, use isolated, harmless fixtures and verify normal behavior, safe failure and recovery without weakening authorization, losing state or adding exposure. Exercise the actual user or developer flow for UI, UX or DX as well as the relevant visual and accessibility checks.

## Example

- **Security:** Reproduce an injection against an isolated fixture, then confirm the check fails on the baseline and passes after the fix, that valid input still works and that no new endpoint or permission appears. Rank candidates by findings that remain, by severity.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
