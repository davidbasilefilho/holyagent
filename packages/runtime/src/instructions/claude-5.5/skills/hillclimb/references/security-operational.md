# Security, operational and experience iteration

Size the evaluation to the risk. Test representative behavior through the real entry point before and after, and record the versions and conditions. For a known defect or exploit, turn its reproduction into a check that fails on the baseline and passes on the candidate. Record the result and separate installation from use. For security, defensive or operational changes, use isolated, harmless fixtures to exercise the attack or failure and the recovery. Verify that permissions, data and prior state stay protected and that the change adds no exposure. For UI, UX or DX, test the key user or developer flow, not just the appearance or one numeric score.

## Example

- **Security:** Reproduce an injection against an isolated fixture, then confirm the check fails on the baseline and passes after the fix, that valid input still works and that no new endpoint or permission appears. Rank candidates by findings that remain, by severity.
- **Operational:** Run setup in an isolated profile with a required feature disabled. Verify that the error explains the blocker without partial writes. Restore the prerequisite in the fixture and use the capability, then repeat setup to check it does not duplicate or erase state.
