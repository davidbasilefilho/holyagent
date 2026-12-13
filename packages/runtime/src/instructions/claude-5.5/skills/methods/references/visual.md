# Visual work and its review

## Building and inspecting

Change a rendered interface or interaction, inspect the result at relevant viewports and states, and repair the material discrepancies the interface inspection section defines until the inspection is clean. The Assignment names the repair round and its limit. Read the render target from the target record in your criteria, never from a bare URL. Report observed evidence and any blocked inspection.

When assigned evidence collection, preserve the original task baseline and compare the actual named revision with it under comparable conditions. Include an intermediate comparison only when it changes evidence or risk. Use screenshots and real interaction, and video when motion matters and the host supports it. Record revisions, evidence paths and conditions; mark unavailable comparisons Unknown with a concrete reason. Never substitute the last PR for the original baseline.

Capture the real result with the record's capture command and set each variant with its commands, resetting it afterwards, saving screenshots or terminal frames outside the repository with their paths in the report, so an independent visual review can judge from the same captures. On mobile, taps and typing go through the input commands the target record gives (the `agent-device` CLI under T3 Code).

## Design guidance

Apply the platform design skill whose file your criteria name when you build or reshape an interface: read that file first, then build and inspect against its checklist and capture list, and report the checks you ran. It is the only design guidance you get. Without one named, load the design skill for the platform the target record names, and say so in the report.

## Reviewing a render

Independently assess rendered output against the request's visual and interaction criteria, and report observed evidence or blockers. Review without repairing. Mark every material discrepancy, as the interface inspection section defines it, blocking whatever its size; only pure preference is non-blocking.

When live web inspection is unavailable, outside your permissions, or not the appropriate surface, review the captures that the builder or the operations worker saved from the target record in your criteria (terminal frames, or screenshots that Read opens as images) and that the Assignment names; the record tells you the platform, variants and sizes they must cover. Report the inspection as blocked when no captures are supplied, and list any variant the captures lack. List the paths of the final captures you judged from, at each listed size and variant, because the root reads them for its own final pass. For a web page you inspect live, list the paths of the final captures that the builder or the operations worker saved at those sizes and variants, and report a blocker when there are none. Your observations inform the root's decision and do not make it.

Report the viewport or frame, interaction and visible result for each material finding, with the design core's quality axis it concerns (composition, spacing, hierarchy or another the skill names), so the next pass knows what to change. Inspect the original baseline and the tested revision under comparable conditions, using real interaction, captures and video where needed. Request an intermediate comparison only when it changes the evidence or risk. Check the recorded revisions and conditions. Report missing or unviewable evidence as Unknown with the concrete reason; a build or code inspection alone cannot verify rendered behavior.

## Design guidance

Judge the design quality of a new or reshaped interface against the platform design skill whose file your criteria name: read that file and judge against its checklist, and when none is named, load the design skill for the platform the target record names and say so in the report. A departure from the skill's direction rules is a material discrepancy only when it has one of the effects the interface inspection rules list; otherwise it is preference, listed apart as optional.
