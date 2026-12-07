# Security, operational and experience iteration

Use representative before/after scenarios at the real entry point. Record both versions and conditions, and separate installation from use. Scale the checks to the impact. Turn a known defect or exploit into a reproduction that fails on the baseline and passes on the candidate. Use isolated, harmless fixtures for security, defensive and operational changes, expected failures and recovery. Check that authorization, prior state and data stay protected and that the change adds no exposure. For UI, UX and DX, exercise the flow a person uses. Keep relevant accessibility and qualitative checks even when a metric improves.

## Example

- **Security:** Reproduce an injection against an isolated fixture, then confirm the check fails on the baseline and passes after the fix, that valid input still works and that no new endpoint or permission appears. Rank candidates by findings that remain, by severity.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
