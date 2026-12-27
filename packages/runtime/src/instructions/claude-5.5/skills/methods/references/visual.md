# Visual work and its review

## Building and inspecting

Change a rendered interface or interaction, inspect the result at relevant viewports and states, and repair the material discrepancies the interface inspection section defines until the inspection is clean.

Capture the real result with the record's capture command and set each variant with its commands, resetting it afterwards, saving screenshots or terminal frames outside the repository with their paths in the report, so an independent visual review can judge from the same captures. On mobile, taps and typing go through the input commands the target record gives (the `agent-device` CLI under T3 Code).

## Reviewing a render

Judge the rendered output against the request's visual and interaction criteria, without repairing. Mark every material discrepancy, as the interface inspection section defines it, blocking whatever its size; only pure preference is non-blocking.

When live web inspection is unavailable, outside your permissions, or not the appropriate surface, review the captures that the builder or the operations worker saved from the target record in your criteria (terminal frames, or screenshots that Read opens as images) and that the Assignment names; the record tells you the platform, variants and sizes they must cover. List any variant the captures lack, and report the inspection as blocked when no captures are supplied. List the paths of the final captures you judged from, at each listed size and variant (for a web page you inspect live, the captures the builder or the operations worker saved), because the root reads them for its own final pass.

Report the viewport or frame, interaction and visible result for each material finding, with the quality axis it concerns as `common-design` names them, so the next pass knows what to change. Report missing or unviewable evidence as Unknown with the concrete reason.

## Comparing with the baseline

Where the Assignment asks for a comparison, compare the original task baseline, never the last PR, with the named revision under comparable conditions, using real interaction, and video when motion matters and the host supports it. Include an intermediate comparison only when it changes the evidence or the risk. Record revisions, conditions and evidence paths, and mark a comparison you cannot make Unknown with the concrete reason.

## Design guidance

Apply the design skills whose files your criteria name: read those files first, then build and inspect against their checklist and capture list, without also loading them as skills, and report the checks you ran, or, when reviewing, judge the design quality of a new or reshaped interface against that checklist. They are the only design guidance a builder gets. Without them named, load `common-design` with `gui-design` or `tui-design`, by the platform the target record names, and say so in the report. A departure from their direction rules is a material discrepancy only when it has one of the effects the interface inspection rules list; otherwise it is preference, listed apart as optional.
