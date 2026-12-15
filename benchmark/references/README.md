# Reference sites

A reference site is a real site that the benchmark's 0 to 1000 scale is anchored to: a strong site scores about 800 on the mean of the 15 criteria of rubric `web-v1`, and 1000 stays for a vision with no defect found at any width or state. Each reference is one file, `benchmark/references/<slug>.json`, where the slug is the site's lowercase name with hyphens. `scripts/benchmark/scores.ts` defines it as `Reference` and decodes it with `decodeReference`; an unknown key is refused.

```json
{
  "schemaVersion": 1,
  "rubric": "web-v1",
  "link": "https://example.com/",
  "scores": { "design-system": 800, "composition": 800 },
  "mean": 800,
  "description": "What the site is and why each score is what it is, in the evaluator's own words."
}
```

The example shows two scores where `scores` holds all 15 criteria of the rubric. `mean` is the mean of the 15 scores, rounded to an integer. A person scores the site against the anchors of `scripts/benchmark/rubrics/web-v1.ts`, as a human evaluator scores a run.

## The rule

A reference file holds only the link, the 15 scores, their mean and a description in the evaluator's own words. The evaluator's screenshots of the site stay private: they are not committed, not published and not kept in this repository. Nothing of the site is copied (no CSS, components, fonts, images, text or markup), and no program crawls or fetches the site for this: a person looks at it and scores it.
