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

## Sites waiting for a score

The maintainer picked these as examples of good design. Each gets its file here once a person has scored it.

- [t3.codes](https://t3.codes/), described below
- [huly.io](https://huly.io/)
- [opentui.com](https://opentui.com/)
- [opencode.ai](https://opencode.ai/)
- [anthropic.com/claude-opus-5-5](https://www.anthropic.com/claude-opus-5-5) and other pages of the site
- [kimi.ai, the K3.1 Pro announcement](https://www.kimi.ai/blog/kimi-k3-1-pro)
- OpenAI's announcements of [GPT-6.3 Astra](https://openai.com/pt-BR/index/introducing-gpt-6-3-astra/) and [GPT-6.2 Astra and Sol](https://openai.com/pt-BR/index/introducing-gpt-6-2-astra-sol/)
- [cloudflare.com](https://www.cloudflare.com/)
- the Vercel dashboard

### t3.codes

Seen on 2026-12-23 at a desktop width of 1864 px. The phone version was not seen.

- **Palette and type.** Pure black, near-white text, grey for what comes second and one blue for the main action. Every other color comes from logos, statuses and product screens. One sans-serif family in semibold with tight spacing, titles from about 62 to 184 px, several with an indented second line, over short support text.
- **The scroll has one thread.** Loose logo tiles start around the hero, leave the top as you scroll, come back turning through the next sections and pile up at the end. One element ties the whole page together.
- **The tallest section explains the product.** Its title stays put for about three screens while a prompt field straightens, shrinks and becomes the first step of a diagram, which gains a step at a time. Scrolling tells how the product works.
- **Sections differ in shape.** Tilted product screens beside the hero text, four phones at different heights and angles, and quotes without cards, at different sizes, one of them filling a section with its key words white and the rest grey.
- **Motion.** Entrances last from 180 to 900 ms, and there is a rule for reduced motion.

What to take from it is the idea, never the look: the height of the page carries the story, and the story belongs to this product. Another subject asks for another use of the same space.
