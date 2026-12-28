---
name: t3code-design
description: "@catalog"
---

# Visuals in a T3 Code thread

A visual here is a page of its own that sits between two paragraphs of a conversation. It earns that place when the answer can be seen in it before a word is read. This skill is enough for a still visual. When it has controls or several states, load `common-design` with it.

## Give the answer a shape

Say in one sentence what the person should see, then choose the form that shows it:

| What the answer holds                                    | What shows it                                                                                                                                                                  |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Where things stand, an order, a process                  | One axis of steps, with each item at its place on it                                                                                                                           |
| Amounts                                                  | Lengths or positions on one scale, each with its number                                                                                                                        |
| Change over time                                         | A line or marks along the time, with the turning point named                                                                                                                   |
| Options against criteria                                 | One grid with each option named once, and in each cell a mark, a length or a rank that can be compared across the row, with the figure or the two to four words that decide it |
| How parts connect                                        | The parts, with lines that say what passes between them                                                                                                                        |
| Who does what with whom, over time                       | One column for each party, with time running down and an arrow for each message                                                                                                |
| Before and after                                         | Both states in the same frame and scale, with the difference marked                                                                                                            |
| Something that depends on the person's numbers or choice | A control beside the result it changes                                                                                                                                         |

When several rows fit, take the one that answers the question and fold the others into it.

Then cover the sentences in your mind. If what is left still tells the answer, the form is right. If what is left is headings, rows and boxes, you have laid out text: find the relation between the items and draw that, or leave the visual out and write the text in the reply.

A length, an area or a position is a claim, so it comes from a real figure or a real order. Where there is only a judgement, use a rank or a mark, and say in the legend that it is yours.

## Say it once, rank the rest

- What repeats in every row moves to the axis, the column head or the legend, so a row holds only what is its own.
- One thing has the strongest contrast: what answers the question, or what waits for the person. What is finished or only gives context steps back in weight and color, and stays readable.
- A color means one thing in the whole visual and always comes with a shape or a word. Most need one accent, one color for done and one for attention. The best of each row and the choice over all are two meanings: give the color to one and size or weight to the other. A legend is one line and covers every mark that does not explain itself.
- Text is names, figures and a few words. A fact that needs a sentence belongs in the reply, as do the reason, the caveat and the next step. Leave out a title that repeats the reply; the figure that is the answer and the name of what is measured, with its unit, stay.

## Draw it with care

The difference between a drawing and styled text is in the parts, so build each one:

- Draw marks, connectors and icons as SVG or CSS shapes at one stroke weight. A line ends at the edge of the mark it reaches and lines that meet share one stroke, a label sits on the center or the edge of what it names, and repeated marks share the same size and the same axis down the page. Work the positions out from one set of column values instead of by eye.
- Let space and a thin line separate the rows. The thread is the surface, so there is no card around the whole and no box around each item, unless the box is the object being shown.
- Use the theme's variables, which the description of `html_render` lists, for every color, and `color-mix` with one of them for tints, so it holds in light and dark and in the person's own theme. Text keeps a contrast of 4.5:1 and a mark 3:1, the quiet parts included: a status color used for text is often too light in the light theme, so mix it toward `--foreground`. Set figures and identifiers in `--font-mono` or with tabular numbers.
- Two sizes of text and two weights are usually enough: 16 px for all that is read, larger only for the figure that is the answer.
- Let something move or respond only when that explains it, such as a control or a detail on hover that the still view does not need. Honor reduced motion.

## The frame

It is about 728 px wide on a desktop and 360 on a phone, 8 px less on each side for the drawing, and as tall as its content. Lay the phone out for its own width: turn an axis that no longer fits on its side, give each item two lines, and in a grid put the criterion on a line of its own above the cells, so the options stay side by side. A diagram gets shorter labels or a second drawing for the narrow width, and what it drops there goes in the reply. Shrinking or scrolling sideways hides the relation the visual exists for. Up to about 600 px tall, 800 on a phone, it is seen whole; past that, show the part that answers and give the rest in the reply.

## Look before you show it

Check with `html_preview` at 728 and at 360, in light and in dark, all in one message. Look at each picture as someone who has not read the reply: is the answer the first thing seen? Then look at the drawing itself: ends of lines, centers, equal gaps, cut or wrapped words, contrast of the quiet parts. Repair everything found together, look again at what the repairs touched, and show it with `html_render` at the height the preview gave. A visual made by another agent is shown by you, because only the thread that calls `html_render` shows it.
