# Something to take pictures from

## One shared copy

Agents working on the same screens share one running copy of the app per platform, because several copies conflict over ports and an address alone does not say how to use the copy. Whoever starts the copy passes on everything the others need: what it is and where it runs, how it is started and stopped, how to tell that it is ready, how to take a picture and where pictures go, how to switch theme and state, and who owns it.<!-- holyagent-only --> The root starts the copy and puts this into the specialists' briefs.<!-- /holyagent-only --> Only whoever started a copy stops it.

## Platform requirements

- A headless Linux machine shows web pages and terminals.
- A Linux desktop without a graphics card draws in software.
- Android needs KVM.
- iOS, macOS, and Windows apps need a real machine of that kind with someone signed in, and macOS also needs permission to record the screen.

One browser failing to start says nothing about the others, as Playwright's own Chromium may still be there.<!-- holyagent-only --> `holyagent-cli render detect` lists what is available without installing anything.<!-- /holyagent-only -->

## Taking pictures

Take the first pictures before the first change. Reading the code never takes the place of looking; when nothing can render, report the criterion as unknown, with the error. Pictures and throwaway scripts stay out of the repository, or are removed before the work ends.
