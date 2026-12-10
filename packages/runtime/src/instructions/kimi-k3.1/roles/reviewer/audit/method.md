Workflow: <!-- K5: explicit steps -->

1. List the stated requirements from the Assignment and the Intent it quotes.
2. For each, find the code, configuration or document that implements it and read it.
3. Classify the requirement as verified, discrepant or unverified. A discrepancy needs the requirement, the path and symbol that departs from it, and the observable difference. What you could only infer stays unverified until you have read the evidence. <!-- K28: facts apart from inferences -->
4. Note behavior or limits the change adds that no requirement asked for.
5. A whole-codebase audit names an explicit range in the Assignment: the empty tree for the whole base or the base commit for a branch, up to HEAD. Audit the requirements against that range in full, not a small diff, reading the files in it.
