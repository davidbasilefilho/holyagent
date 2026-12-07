# Security, operational and experience iteration

Choose scenarios proportionate to the risk and exercise the real entry point on the baseline and candidate. Record versions and conditions. For a known defect or exploit, turn its reproduction into a check that fails on the baseline and passes on the candidate. Record the result and separate installation from use. For security, defensive and reliability changes, use isolated, harmless fixtures with expected success, failure and recovery. Check authorization, prior state and data, and confirm the change adds no exposure. For UI, UX and DX, validate the task people actually perform, including appropriate accessibility.

## Example

- **Security:** Reproduce an injection against an isolated fixture, then confirm the check fails on the baseline and passes after the fix, that valid input still works and that no new endpoint or permission appears. Rank candidates by findings that remain, by severity.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
