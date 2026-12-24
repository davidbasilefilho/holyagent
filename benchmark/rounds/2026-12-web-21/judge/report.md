tool: browser-use 1.0.12 (browser-harness 0.1.16) on CPython 3.11.18, range >=1.0.0,<2.0.0

## Scores

Computed by the benchmark from `judge/scores.json`: per vision the mean over its 15 criteria, each taking its group's score, and per build the mean of its five visions, rounded to an integer.

A1 (mean 787)
A2 (mean 797)
A3 (mean 760)
A4 (mean 833)
A5 (mean 843)

B1 (mean 687)
B2 (mean 627)
B3 (mean 720)
B4 (mean 573)
B5 (mean 730)

C1 (mean 763)
C2 (mean 803)
C3 (mean 843)
C4 (mean 853)
C5 (mean 810)

D1 (mean 657)
D2 (mean 677)
D3 (mean 690)
D4 (mean 647)
D5 (mean 767)

Build A: mean 804 of 1000
Build B: mean 667 of 1000
Build C: mean 815 of 1000
Build D: mean 687 of 1000

Trace: 69 frames, 1074384 bytes in `judge/trace/`.

## Judge's notes

judge-report: C leads by a small margin over A: it has the best phone views in four of the five visions and the strongest ring and punch card, while A is better in the grid and the pebbles, where its actions open at the task and more of the day is on screen. D and B follow behind them, D with the richest weekly reviews and B with strong drawings, because both let several phone views run to two or three screens and load two or more routes with no entry transition.

Verdict C

## What each vision is

1. Grid: a white page with hairlines and one blue. Inbox, vertical day and focus panel stand side by side, and the week is a table with bars. A opens a menu at the task, D puts a three-dot menu on each task, and B and C list the actions in the right column.
2. Tide Coming In: a pale green page with the day as a river that moves sideways, waiting tasks as chips on a shelf, a timer that fills with water, and the week as a sheet from the side. C and D run the river across the full width; A and B set it in a white panel.
3. Nocturne: a dark ring of the waking hours with tasks as arcs and a large readout in the middle, and the week as seven small rings. C has the brightest arcs, B the largest ring, D badges on rounded tiles, A numbers that pair arcs with the agenda.
4. Punch: a black and white card of quarter hours with yellow for what is scheduled, a command line on top, and the week as seven small cards. A and C show the whole card at 1280; B and D are cut by the fold.
5. Pebbles and Jar: tasks as pebbles on a stream, a jar as the timer and the week as stacks of pebbles. A and B show the whole winding stream; C and D show part of the day in a stream that scrolls and curves gently.

## What I verified

I used every vision of all four runs by the same steps: first view at 375 by 812, 768 by 1024, 1280 by 900 and 1440 by 900; adding a task, also with an empty name; editing, finishing and removing; dragging with the pointer and placing with the keyboard; starting, pausing and stopping the timer; the weekly review; the Tab key; reduced motion; and scrolling by wheel and by touch.

Entry transition, from the running animations and from screenshots taken every tenth of a second after navigating:

- A and C play one on all five routes. The first frame after navigating shows A half faded in (`recordings/first-views-1280/0002.jpg`, `recordings/first-views-1280/0006.jpg`) and C too (`recordings/first-views-1280/0004.jpg`, `recordings/first-views-1280/0008.jpg`).
- B plays one only in Nocturne (`recordings/first-views-1280/0011.jpg`). In the other four the finished page stands there at once (`recordings/first-views-1280/0003.jpg`, `recordings/first-views-1280/0015.jpg`, `recordings/first-views-1280/0019.jpg`), and in Grid and Tide Coming In the day then jumps from 06:00 to the current hour.
- D plays none in Grid and Tide Coming In (`recordings/first-views-1280/0005.jpg`, `recordings/first-views-1280/0009.jpg`). Its other three routes do: the ring fades in, the slots are punched in steps and the pebbles sink (`recordings/first-views-1280/0013.jpg`, `recordings/first-views-1280/0017.jpg`, `recordings/first-views-1280/0021.jpg`).

With reduced motion no animation ran on any of the 20 pages.

Height of the page at 375 by 812, in px:

| Vision | A | B | C | D |
| --- | --- | --- | --- | --- |
| Grid | 812 | 812 | 812 | 812 |
| Tide Coming In | 1204 | 1525 | 1010 | 1566 |
| Nocturne | 1041 | 1712 | 897 | 1623 |
| Punch | 1152 | 2768 | 812 | 2333 |
| Pebbles and Jar | 812 | 1264 | 812 | 812 |

- The first phone screens are `recordings/first-views-375/0002.jpg` to `recordings/first-views-375/0021.jpg`, in the order A, B, C, D for each vision in turn.
- B in Punch scrolled to its end shows the queue and the commands last: `recordings/deciding-flows/0022.jpg`. C in Punch with the timer running, docked in one screen: `recordings/deciding-flows/0024.jpg`.
- The week table of A in Grid is cut at the right on the phone (`recordings/deciding-flows/0014.jpg`), the one of C fits (`recordings/deciding-flows/0016.jpg`), and in D the word Average is printed over Done (`recordings/deciding-flows/0018.jpg`) and the last digit of the timer is cut (`recordings/deciding-flows/0020.jpg`).
- No page scrolled sideways as a whole at any width, also while a task was dragged to the right edge.

At 1280 by 900:

- The page is higher than the screen in B (934 px in Tide Coming In, 1225 px in Punch) and in D (977 px in Punch). All other pages are 900 px.
- Actions of a selected task: A opens a menu at the pebble (`recordings/deciding-flows/0003.jpg`), D opens one from the three dots (`recordings/deciding-flows/0008.jpg`), and B lists bare words in the far column in Grid (`recordings/deciding-flows/0005.jpg`).
- The running timer panel of A in Punch turns yellow (`recordings/deciding-flows/0010.jpg`), and the week of D in Punch counts the holes in a black tile (`recordings/deciding-flows/0012.jpg`).
- Dragging a task to the bottom edge of the day in Grid scrolls the day in B and D. In A and C it stayed where it was for a second and a half.
- Blocks of 15 minutes in Grid are 17 px high in C, 22 px in D and 14 px in A for Call the dentist.

Contrast and keyboard:

- The lowest contrast my own measurement found for text in the first view at 1280 lies between 4.91:1 (A, Grid and Tide Coming In) and 16.02:1 (D, Punch). No text fell under 4.5:1 in any run.
- Every control reached by Tab had a visible focus style, except that in C's Grid the ring of a block in the day is clipped to one edge. No page of any run has a skip link.
- After Stop, focus falls to the page in all five visions of D and stays on a timer button in A, B and C. After removing a task, focus falls to the page in A in Grid and Pebbles and Jar.
- An empty name keeps focus in the field with a message in all runs, and removing a task offers Undo in all 20 visions.
- In Punch the commands add, start, pause and stop worked in all four runs, and each answered an unknown command.

Read in the capture reports and not run again: build, type check, lint and console gates pass for all four runs, and axe lists no serious or critical finding for any vision. It lists one moderate finding for C in Grid at 375, the small timer bar outside a landmark.

## What I could not verify

- There was no video of any run, so motion is judged from my own use, the list of running animations and still frames, not from film.
- I did not run axe myself, because it was not available to me offline; its results are the ones in the capture reports.
- I did not try a screen reader. I read the texts the pages announce, not how a reader speaks them.
- I did not drag a task by touch on the phone. There I placed tasks with the buttons each run offers.
- A and C start their day from the real clock, in the evening during this session, while B and D show a fixed morning. So the hours in view and the free hours differ between the runs.
- I did not let a timer run to its end.

## Ranked defects

A

1. Grid, 375: the week table is cut at the Done column behind a sideways scroll bar.
2. Nocturne: the actions of the selected task are icons with no words.
3. Nocturne, 1280: the ring is small and low, with empty ground above and below.
4. Tide Coming In: the wave icon that places a chip cannot be named and is also the icon of the weekly review.
5. Pebbles and Jar, 1280: labels cover hour numbers of the stream.
6. Grid, 1280: a drag held at the edge does not scroll the day.
7. Grid, 1280: inbox and focus columns are empty in their lower part.
8. Tide Coming In, 1280: the lower third of shelf and timer card is empty.
9. Punch: red text outside the black, white and yellow set.
10. Optional. Punch: names and hints cut where they could wrap.
11. Optional. Pebbles and Jar: focus falls to the page after removing a task.

B

1. Punch, 375: one page of 3.4 screens with the queue and commands at its end.
2. Tide Coming In, 375: the timer is the last part of the page.
3. Nocturne, 375: the waiting tasks are the last part of a page of 2.1 screens.
4. Tide Coming In, 1280: the message after a change covers chips and Start focus.
5. Grid: the actions of a task are bare words in the far column.
6. Grid: no entry transition, and the day jumps to now after the first paint.
7. Grid, 768: the last timer digit is cut and the panel has a sideways scroll bar.
8. Tide Coming In: a dark scroll bar lies under the river.
9. Punch, 1280: the date band pushes the card down, so it is cut at 17:00.
10. Punch: the timer reads 48 00 with no visible colon.
11. Pebbles and Jar, 375: a floating bar covers the stream and the week.
12. Pebbles and Jar: no entry transition.

C

1. Grid, 1280: blocks of 15 minutes are 17 px high with text at their edges.
2. Grid, 1280: the focus ring of a block in the day is clipped.
3. Grid: the current time prints over the hour label beside it.
4. Tide Coming In, 1280: the name in a 15 minute block is turned on its side and cut.
5. Pebbles and Jar, 1280: tall empty areas above the pile and behind Today.
6. Grid: the actions of a task read as links in the far column.
7. Nocturne, 1280: the placing buttons lie over the ring.
8. Punch: the week view keeps today's date and totals in its header.
9. Optional. Tide Coming In: the six actions in one pill have no edges of their own.

D

1. Grid, 375: timer digit cut, and Average printed over Done in the week.
2. Punch, 375: one page of 2.9 screens with the selected task and the queue far below the card.
3. Tide Coming In, 375: a tall header and two rows of actions push the timer below the first screen.
4. Grid, 1280: a two-line date of one huge size takes about 200 px.
5. Nocturne, 375: the waiting tasks are the last part of a page of 2 screens.
6. Grid: no entry transition.
7. Tide Coming In: no entry transition.
8. Nocturne, 1280: about 250 px of empty ground under the ring.
9. Nocturne: icon badges of short neighbours overlap.
10. Punch, 1280: Run and the chosen Day tab are both black and touch.
11. Pebbles and Jar, 1280: the dark bar behind the chosen day outshines the rest.
12. Pebbles and Jar, 768: names meet the menu buttons in the narrow columns.

## Corrections

- In the Layout evidence and the ring note of A in Nocturne, the empty ground above the ring at 1280 first read about 230 px. It now reads about 180 px, measured again on the screenshot from the header to the ring.
