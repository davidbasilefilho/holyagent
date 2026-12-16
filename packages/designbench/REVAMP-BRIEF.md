<!-- Working brief for the designbench revamp; delete before the revamp PR merges. -->

# The maintainer's feedback on the live designbench site (verbatim)

Context: he signed in with GitHub (sign-in works; D1 holds his user and session) and looked at the Rounds page (web-2 804 vs 644, web-1 invalid), the Compare page (earlier round web-1 invalid, later web-2, a "Condition: HolyAgent" picker, the outlined invalid-round warning card, "What moved" and the Criteria list), and the Evaluate page for 2026-12-web-2, Baseline, Vision 1 ("The Tide" capture at 1280 px: a static image beside the side panel, with Select a region / Clear region buttons, star scoring, "What the judge said" with a "Reply to the selected words" button, and a "Your notes on this criterion" section with a "Write a note" dropdown).

> give me the option to exclude invalid rounds globally
> / should be a well made landing page
> terrible composition in the website overall. lacking visual alignment
> missing more interactivity/reactiveness/fluidity in a lot of elements. correct in every reusable component/page
> that error card sucks as well, should have a red background with tasteful transparency
> also what the fuck is condition, a round should contain both conditions to compare them. that compare page should be redone completely, as well as the rounds. I should be able to select a single or multiple rounds and compare them. if I select a single it compares to the previous iteration

> why can't I interact with the design it made? it should pretty much become fullscreen with the annotation, forms and other utilities from the eval system on top of it
> "write notes on this criterion" this should be done with the annotation system. I select a component or select a visual area or the entire page and I can annotate on it. without making the design underneath lack visibility and without having to manually select if I want to select a component, area or page

> I won't even be able to evaluate the designs yet btw

> (about the "Reply to the selected words" button under the judge's text) what the fuck? should be a simple description like select to view options or something like that and then it works like the context menu

> also, the website has such useless typography
> please have it use a heavy agent to revamp the entire web app
> make it focus on the corrections and overall rules I gave

> I must be able to select in the list which I still need to evaluate, which are already evaluated, and other status. those status must also be updates optimistically to everyone else that doesn't have mutation access
> also, mutation access must be anyone with actual collaboration rights as well. if you recommend making that restriction tighter propose it

## His overall rules for this site (15/12, verbatim)

> qualquer transição do site de resultados deve ser origin-aware, o pivot tem que ser no local relevant e qualquer elemento como dropdown, popover, sheet, dialog, etc etc etc (tem muitos exemplos), devem ter as animações condizentes com o elemento, mas a maioria pelo menos deve ter transição/animação de aparecer e desaparecer, não só um dos dois. além do mais, se um elemento desses tiver outra etapa que não cabe no elemento, o elemento muda de tamanho claro normalmente, mas de forma animada que não faça o shifting de caracteres, teve várias vezes que vi sidebars feitas pelo claude code que quando expandia, o texto tinha wrapping e já aparecia por completo em vez de ser com base no tamanho já completo mas ir aparecendo com a animação.

In English: every transition is origin-aware with its pivot at the relevant spot; every dropdown, popover, sheet, dialog and similar element has motion fitting the element, with both an enter and an exit; when such an element grows for a next step it resizes animated without characters shifting or text reflowing (content laid out at its final size and revealed by the animation). Earlier he also said only he can evaluate; the newer words above widen writes to real collaborators.

## More from the maintainer (verbatim), after the revamp started

> (about the Progress drawer on Evaluate: "0 of 75 criteria scored for HolyAgent", a 5×3 grid of numbered buttons 1–15 per Vision 1–5 over a dimmed page) that's also too much stuff. simplify it

> (about the Evaluate page, where the side panel runs far past the capture and leaves an empty void on the left) it's literally misaligned with the left side because the right side is too large

A breakdown of the Evaluate page that he was replying to, written by another assistant (context, not his words):

- the design being scored is the smallest thing on screen (a 1280 px design squeezed into about 650 px), the side panel runs far past it, nothing is sticky, and the two columns share no top line;
- three stray helper sentences; every panel block has the same gap, so nothing groups; the rubric's 0/500/1000 column wraps raggedly;
- one sans at about two sizes, section titles barely bigger than body; two label styles; much low-contrast grey helper text;
- two scales at once (0–1000 rubric scored with 0–5 stars, plus a boxed "0" that looks like an input); statuses styled as buttons; a teal "Add note" accent unrelated to the rest;
- the note form's placeholders ("The header clock", "card-grid", "header .clock") look like typed values, and it asks a person for a CSS selector and a pattern slug that the annotation system should fill in itself.

> (about the "Select a region" / "Clear region" buttons and the "Region 240 by 160 px at 520, 400." readout) no select region button, just use the mouse or finger

> (about "Criterion 1 of 15" with previous/next arrows and the "N and P change the criterion" hint while the criterion is unscored) I shouldn't be able to skip criterions

> also the agent rewriting it should use React 19.x features such as <Activity> and <ViewTransition> and testing the code so it never is in it. the eval runs can use it still though. as well as enable tanstack start/router preloading and view transition

> as well as icons btw, if icon libraries are available. should use them semantically and spare the user of more useless typography

> (about the Rounds table and the Criteria list, drawn in two different styles) table component incosistency in style. no hover, and hover is good for reactivity, which I asked for

> (about "Captures, before and after": a separate "Divider" slider above the capture and the split line inside the comparison view) divider and view shouldn't be decoupled

> (correction of the reading of "testing the code so it never is in it") nope.
> I meant specifically for <Activity> because it replaces a kind of react pattern like condition && (component). so the kinds of behavior it replaces should be tested against
> and yes the agents' eval runs don't need to adhere to that

> (after deciding the revamp moves to the new session) the revamp shall come in the new session with what we've discusssed
> and the designbench website should be fancier, interactive, fluid, elegant, beautiful. after all it's holyagent's designbench
