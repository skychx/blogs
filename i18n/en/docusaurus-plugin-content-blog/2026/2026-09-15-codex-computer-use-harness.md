---
slug: codex-computer-use-harness
title: "🦾 [Computer-Use] Inside the Codex Computer-Use Harness Architecture"
authors: skychx
description: An architectural breakdown of the Codex Computer-Use Harness on macOS
tags: [AI Agent, Computer-Use]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage src="/img/codex-use-harness/computer-use-hero.jpg" alt="Henri de Toulouse-Lautrec, The Stagecoach at Nice" w={1600} h={640} />

:::info Before You Read
80% of this post is hand-written, with AI assisting on diagrams and research.
:::

With the recent release of GPT-6 Astra, its Computer-Use and Browser-Use capabilities blew a lot of people away — X and other social platforms have been flooded with impressive demos.

Since I spent most of 2025 working on [UI-TARS-Desktop](https://github.com/bytedance/UI-TARS-desktop), an open-source Computer/Browser-Use project, I went in to test Codex with a bit of a critical eye. Honestly, it really surprised me. Codex's Computer-Use has finally crossed the threshold of being **genuinely usable** — good enough to fit into real daily workflows as an actual productivity tool.

{/* truncate */}

I'd say 90% of the jump in accuracy and execution speed comes from the massive amount of training data behind GPT-6, but when it comes to the actual user experience, the Codex Harness is doing a ton of heavy lifting.

Out of curiosity, I dug into how Codex's Computer/Browser-Use Harness is put together, and they've clearly put real craft into it. I'm splitting my notes into two posts: [Computer-Use Harness](./codex-computer-use-harness) and [Browser-Use Harness](./codex-browser-use-harness). To keep things flowing logically, I'll start with Computer-Use.

<br />

## How It Works (The Basics)

For completeness, let's quickly recap the basic loop behind Computer-Use. Boiled down, it's just the standard **ReAct** loop. When Codex runs a Computer-Use task:

- First, it gathers the user's request and the current app state — basically either the app's **`AccessibilityTree Snapshot`** or a **`Screenshot`**.
- It sends that state to the LLM, which responds with a series of **`Actions`** (like clicking a button, scrolling a page, etc.), and the Harness executes them.
- Then it feeds the updated state back to the LLM and repeats until the task is done.

For the GPT-6 model itself, the job is improving Snapshot/Screenshot recognition, picking sensible actions, and tracking overall task progress. Everything around UX, action execution, and state management falls on the Codex Harness.

<br />

## The Pain Points

Setting aside problems that get solved by better models, there were two glaring pain points before the Codex Computer-Use Harness came along:

### AX or Screenshot?

Ever since Computer-Use became a thing, there's been a split between two camps:

- **Accessibility Snapshot**: Read the UI state from the OS/page's native accessibility tree, and have the model run actions on specific **nodes**.
- **Screenshot**: Take a screenshot directly, and have the model run actions on specific **coordinates**.

Each has pros and cons, so in practice almost everyone mixes both. The real question is: which one is the primary path?

### Fighting Over Control

Back when we were building Computer-Use, our biggest blocker was that on a single machine, the Agent kept fighting the user for the mouse. That mutual exclusion is why Computer-Use could never really stick in day-to-day use. Solving this cleanly is basically make-or-break for any Computer-Use product.

<br />

## Harness Architecture

:::info Note on Timeliness
Codex ships a minor release almost every day, so the fine details of the Harness are definitely moving fast. Take this post as an architectural overview — focus on the big ideas rather than exact implementation details.

Also, everything below is based on macOS. I don't have the bandwidth to cover Windows and Linux here.
:::

You can't talk about Codex's Computer-Use without mentioning Software Applications Incorporated (SAI). Back in October 2025, OpenAI [announced](https://openai.com/index/openai-acquires-software-applications-incorporated/) the acquisition of SAI and their product Sky, with the goal of bringing their deep macOS integration and product craft into ChatGPT. A year later, they actually delivered.

<iframe
  loading="lazy"
  class="youtube-player"
  title="YouTube video player"
  width="640"
  height="360"
  src="https://www.youtube.com/embed/5eZa66g8uwY?version=3&amp;rel=1&amp;showsearch=0&amp;showinfo=1&amp;iv_load_policy=1&amp;fs=1&amp;hl=en-US&amp;autohide=2&amp;wmode=transparent"
  allowfullscreen="true"
  style={{
    margin: "0 auto",
    display: "block",
    width: "100%",
    maxWidth: "640px",
    height: "auto",
    aspectRatio: "16 / 9",
  }}
  sandbox="allow-scripts allow-same-origin allow-popups allow-presentation allow-popups-to-escape-sandbox"
></iframe>

<br />

SAI has serious pedigree. Its three co-founders originally created **Workflow**, which had a huge following in the Apple community. Apple acquired them in 2017, and at WWDC 2018 the team turned Workflow into the system-level **Shortcuts** app, later expanding it across iPadOS, macOS, and watchOS.

In 2023, the founders left Apple together to start SAI and build Sky, whose whole pitch was "**use an LLM to make decisions, call low-level macOS APIs, and drive apps automatically**" — which is literally Computer-Use. On top of that, Sam Altman was one of SAI's seed investors, so OpenAI acquiring them was a pretty natural move.

While digging into Codex's Computer-Use code, I saw `SKY` keywords all over the place. Combined with word from the outside, it's clear the original SAI crew is the one behind Codex's Computer-Use.

<br />

### End-to-End Pipeline

Let's look at the full pipeline first — how a single Codex action command (`app.click(12)`) makes its way to the target app:

![](/img/codex-use-harness/computer_use_pipeline.jpeg)

<br />

First, based on the user's request, the app context, and the Computer-Use Skill Prompt, the model outputs a snippet of JavaScript. That script runs inside `node_repl`. The only UI-related object exposed in this Node process is `cua`, which forwards requests via `nodeRepl.rpc()`. Every method call turns into something like `nodeRepl.rpc("sky", { type: "execute", method: "click", args: [...] })` and gets routed to a `service process`.

<details>
<summary>Excerpt from the Codex Computer-Use Skill Prompt</summary>
```markdown
## Computer Use

Control native apps and browsers on the user’s computer by reading or operating UI. Prefer purpose-built connectors, APIs, or CLIs when available.

- Use `cua_repl` (JavaScript) for all UI actions.
- Do not use other technologies besides `cua_repl` for computer interactions, unless specifically requested by the user (e.g. AppleScript, `osascript`, JXA, System Events, CGEvent synthesis).

......
```
</details>

<br />

The `service process` is another Node process, acting as a **very thin gateway layer** — mostly RPC forwarding, input/output validation, and permission checks. After some data marshaling, it hands the message off to `SkyComputerUseService`, a background Swift process.

As the name gives away, `SkyComputerUseService` has deep roots in Sky. This Swift process does the **heavy lifting**: receiving RPCs, processing AXTrees and Screenshots, resolving coordinates or elements, dispatching actions, and so on. Ultimately, those commands land on the target app to trigger the actual UI response.

<br />

Let's trace the whole path once more. Suppose the LLM issues `app.click(12)`:

1. The model writes a JS snippet that runs in `node_repl`.
2. `node_repl` sends an RPC to the Computer-Use `service process`.
3. The `service process` handles permission checks and data conversion, then forwards the command to the background Swift process `SkyComputerUseService`.
4. `SkyComputerUseService` runs its heavy logic and dispatches the action to the target `App`.
5. The `App` receives and executes the command.

<br />

That's the `LLM -> App` half. The `App -> LLM` return path is basically the mirror image: the app's AXTree or Screenshot flows all the way back to the LLM, which then decides the next action for the next loop iteration.

<br />

### AX Snapshot

Most base models have seen plenty of both Accessibility Snapshots and Screenshots during pretraining. Comparing the two is a lot like comparing text vs. images:

- An AX Snapshot is text. Once formatted, it costs far fewer tokens than a screenshot.
- Diffing text is way cheaper than diffing images. Most UI actions only change a tiny slice of the layout, so the diff is small — over long-horizon tasks, that adds up to real token savings.
- Some UI content simply isn't exposed to Accessibility (canvas-based apps, for instance). In those cases, a screenshot is the only option.

So Codex defaults to Accessibility Snapshot first, and only falls back to Screenshots in special cases or when it gets stuck.

Here's a side-by-side of a native macOS app UI and its Accessibility Tree. Codex numbers and formats the tree so the model can read it and target nodes easily:

![](/img/codex-use-harness/macos_ax.svg)

<br />

### Silent Background Execution

From the pipeline above, it's clear `SkyComputerUseService` is the star of the show. The thing I was most curious about is: how does it manage **not to fight the user for control of the computer**?

Control of a computer basically comes down to four things: mouse, keyboard, clipboard, and focus. Codex puts serious work into all four to achieve silent background execution. Let's walk through each one.

<br />

#### Focus Control

Focus is super easy to overlook. For most apps, if the app isn't active (meaning it doesn't have focus), it simply ignores incoming input events.

If you're reading this post on a computer, click outside your browser and try typing — nothing shows up in the browser. This focus model has ruled every desktop GUI across platforms for decades, so most people don't even think about it.

For Sky to make a background app respond to input events, it *has* to solve focus. And what they came up with is genuinely clever — the kind of trick you only know after years of living deep in the macOS ecosystem.

<br />

On macOS, there's a system daemon called `WindowServer` that acts as both the **GUI compositor** and the **input event dispatcher**. Apps don't draw directly to the display; they hand their rendered windows to WindowServer, which composites windows, shadows, translucency, the menu bar, and the cursor into a single frame for the GPU. It also coordinates hardware input (mouse/keyboard), tracks which window is frontmost, and handles screen-recording/screenshot permissions.

For a background `TargetApp`, Sky does the following:

- First, it calls `WindowServerSPI.disableUpdate()` to pause screen refreshes.
- Next, it sends a synthetic `NSEventSubtypeApplicationActivated` event to `TargetApp` — essentially telling the app "hey, you're active now," without actually bringing it to the foreground.
- Then it calls `WindowServerSPI.reenableUpdate()` to resume screen refreshes.
- After that, it can go ahead and execute the actual actions (clicking, etc.).

That `WindowServerSPI` trick is pure genius. I would never have known this even existed if I hadn't looked into Sky's code.

<br />

Normally, any change to an app window gets composited and drawn to the screen on the very next frame. Calling `disableUpdate` tells WindowServer: "Hold onto any window updates for the next few milliseconds in the background; keep showing the previous frame and don't flush a new one yet."

When Sky sends that synthetic `NSEventSubtypeApplicationActivated` event, `TargetApp` briefly transitions from its grayed-out inactive state to its colored active state (traffic-light buttons light up, window shadow shifts) — visually, the window would flash for a split second. Because `disableUpdate` is active, that few-millisecond blip never hits the screen.

As soon as the synthetic event is delivered, `reenableUpdate` restores normal rendering. The whole thing takes just a few milliseconds — completely invisible at human interaction speeds. Honestly, that is a thing of beauty. I would never have come up with that in a million years.

<br />

There's also some follow-up polling/housekeeping after that, which feels more like edge-case patching so I won't dive into it. Here's the overall flow:

<p><img src="/img/codex-use-harness/computer_use_focus_flow.svg" width="80%" /></p>

<br />

#### Mouse Events

For mouse clicks, I only realized during this analysis *why* agents and humans end up fighting over the cursor: it's because agents post mouse events globally via `CGEventPost(kCGHIDEventTap, ...)`, which forces WindowServer to move the single system hardware pointer. So the solution is to bypass global events altogether.

Sky handles mouse events in two ways:

- First, it checks the AX API to see if the target control supports `AXPick` or `AXPress`. If it does, it triggers that action directly inside `TargetApp`, completely bypassing global events.
- If AX clicking isn't available, it computes the target coordinates relative to `TargetApp`, synthesizes a mouse event, and sends it via `CGEventPostToPid(pid, event)` straight to the target process — again, without touching global events.

Throw a fake cursor overlay on the screen on top of that, and it looks remarkably slick.

Here's the decision flow for mouse events:

<p><img src="/img/codex-use-harness/computer_use_click_decision.svg" width="80%" /></p>

<br />

#### Keyboard Events

<p><img src="/img/codex-use-harness/computer_use_text_input.svg" width="80%" /></p>

Keyboard events are mostly about typing text into `TargetApp`. If an Agent and a human are sharing the same machine, staying out of each other's way means the Agent's typing shouldn't mess with the user's active IME (input method).

The strategy here mirrors mouse events, with three ways to input text:

- **Via AX API**: Write directly to the control using `AXUIElementSetAttributeValue(element, "AXValue", value)`.
- **Synthetic keyboard events**: Attach the text using `CGEventKeyboardSetUnicodeString` and send it to the target process with `CGEventPostToPid`. Because the text is embedded directly in the event, characters that don't map to physical keys (like Chinese characters) don't need key-by-key synthesis, and it won't interfere with the user's current IME.
- **Via the system clipboard**: Put the text into the system clipboard and send `⌘+V` to the target process.

Since that third path borrows the system clipboard — which is a piece of global read/write memory — you need a way to restore whatever the user had there before the Agent overwrote it.

<br />

#### Clipboard

<p><img src="/img/codex-use-harness/computer_use_paste.svg" width="80%" /></p>

The clipboard flow is pretty much what's shown above. To me this is the simplest part — plenty of clipboard managers already hook system clipboard I/O and maintain their own queue. What Sky does is straightforward: once `TargetApp` consumes the pasted text, it restores the original clipboard contents, keeping disruption to the user as minimal as possible.

<br />

Put that whole combo together, and Codex's interference with your computer drops close to zero — you can actually work side-by-side with Codex on the same machine.

<br />

## Credits & References

- The ever-changing Codex source code
- Claude Opus 5.5
- GPT-6 Astra
- Google Gemini 4
- [From the Creators of Shortcuts, Sky Extends AI Integration and Automation to Your Entire Mac](https://www.macstories.net/stories/sky-for-mac-preview/)
- [OpenAI acquires Software Applications Incorporated, maker of Sky](https://openai.com/index/openai-acquires-software-applications-incorporated/)
