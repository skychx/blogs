---
slug: codex-browser-use-harness
title: "🦾 [Browser-Use] Inside the Codex Browser-Use Harness Architecture"
authors: skychx
description: An architectural breakdown of the Codex Browser-Use Harness — 80% hand-written, with AI assisting on diagrams and research
tags: [CDP, AI Agent, Browser-Use]
---

import { HeroImage } from '@site/src/components/heroImage';
import {
  CodexChromeInfobarDemo,
  CodexTabGroupFaviconDemo,
  CodexVirtualCursorDemo,
} from '@site/src/components/codexBrowserUxDemo';

<HeroImage src="/img/codex-use-harness/browser-use-hero.jpg" alt="Edgar Degas, Racehorses at Longchamp" w={1600} h={640} />

:::info Before You Read
80% of this post is hand-written, with AI assisting on diagrams and research.
:::

With the recent release of GPT-6 Astra, its Computer-Use capability has finally crossed the threshold of being **genuinely usable** — good enough to fit into real daily workflows as an actual productivity tool.

I'd say 90% of the jump in accuracy and execution speed comes from the massive amount of training data behind GPT-6, but when it comes to the actual user experience, the Codex Harness is doing a ton of heavy lifting.

Picking up where [the last post](./codex-computer-use-harness) left off, today we're looking at how Codex's [Browser-Use Harness](./codex-browser-use-harness) is architected.

{/* truncate */}

<br />

## How It Works (The Basics)

For completeness, let's quickly recap the basic loop behind Browser-Use. Boiled down, it's just the standard **ReAct** loop. When Codex runs a Browser-Use task:

- First, it gathers the user's request and the current browser state — basically either the webpage's **`AccessibilityTree Snapshot`** or a **`Screenshot`**.
- It sends that state to the LLM, which responds with a series of **`Actions`** (like clicking a button, scrolling a page, etc.), and the Harness executes them.
- Then it feeds the updated state back to the LLM and repeats until the task is done.

For the GPT-6 model itself, the job is improving Snapshot/Screenshot recognition, picking sensible actions, and tracking overall task progress. Everything around UX, action execution, and state management falls on the Codex Harness.

<br />

## The Pain Points

Setting aside problems that get solved by better models, there were two glaring pain points before the Codex Browser-Use Harness came along:

### Permission Control

In my view, permission control is the single biggest product-level factor affecting the Browser-Use experience.

The web browser is the most complex piece of software in the world (bar none). The Chrome team has poured an enormous amount of engineering into building an environment that is both **open and secure**, putting up tons of guardrails to keep external software from grabbing users' personal data. As a Browser-Use developer, figuring out how to work through those guardrails while still keeping users safe is critical.

### State Synchronization

Early Browser-Use implementations were almost all built on top of Playwright or Puppeteer — a three-layer stack of `Agent <-> Playwright/Puppeteer <-> Browser`.

That works fine for short, simple tasks, but the moment a task gets longer, state synchronization becomes a real headache, and how well you handle it directly determines whether the result holds up.


<br />

## Harness Architecture

:::info Note on Timeliness
Codex ships a minor release almost every day, so the fine details of the Harness are definitely moving fast. Take this post as an architectural overview — focus on the big ideas rather than exact implementation details.
:::

As I see it, Codex's Browser-Use Harness rests on three big architectural calls:

- **Browser Extension**: Control the browser indirectly through a Chrome extension instead of connecting directly to Chrome's exposed CDP port.
- **AX Snapshot First**: Default to the AX Tree, and only bring in screenshots as a fallback when needed.
- **All in CDP**: Send all actions directly over CDP, ditching Playwright and similar middleware layers.

<br />

### End-to-End Pipeline

Let's look at the full pipeline first — how a single Codex action command (`tab.click(12)`) makes its way to the target webpage:

![](/img/codex-use-harness/browser_use_pipeline.jpeg)

The pipeline looks a bit long, though it's very similar to Computer-Use (it's the same underlying architecture with a lot of shared pieces). It splits cleanly into two halves:

- Steps 1/2/3 live on the Codex App side: turning untrusted model-generated code into controlled RPC calls.
- Steps 4/5/6 live on the Chrome integration side: delivering those external commands down to the target webpage.

<br />

Let's walk through it step by step. Steps 1 and 2 are pretty straightforward. Since the LLM drives all decisions and code execution, Codex gives the model a Browser-Use Skill Prompt and lets it write JavaScript to orchestrate actions, which then runs inside `node_repl`. For instance, when the model runs `cua.getTab(...)`, it gets translated into a `nodeRepl.rpc("browser", ...)` call and forwarded to a service process (step 3).

<details>
<summary>Excerpt from the Codex Browser-Use Skill Prompt</summary>
```markdown
# Other Browser APIs

For browser tabs, the above API is the most efficient way to complete:

- Short tasks
- Tasks which lack repetition, regardless of length

......

# API Reference

Use this as the supported `agent.browsers.*` surface.

// Returned by setupBrowserRuntime().
// browser was selected during bootstrap.
interface Agent {
  browsers: Browsers; // API for finding and selecting browsers.
  documentation: Documentation; // API for reading packaged browser-use documentation by name.
}
```
</details>

<br />

Unlike in Computer-Use, the **service process** is the **most** important piece of Browser-Use. It carries a ton of responsibilities: permission checks, element targeting, accessibility tree normalization, coordinate calculation, and more (taking over the role that `SkyComputerUseService` plays in Computer-Use). There are way too many details to cover everything, so I'll zoom in on accessibility tree normalization later and skip the rest.

Just looking at inputs and outputs, the service process receives restricted RPCs from `node_repl`, runs its internal logic, and emits raw CDP commands — in our example, turning `tab.click(12)` into CDP's `Input.dispatchMouseEvent`.

At that point, most of the Codex App side is done. Now the question is: how do we actually get Chrome to execute that CDP command?

<br />

That brings us to the second half: how does Chrome accept control commands from an external third-party app? Codex's answer is **taking the browser extension detour**. A bit of Chrome extension background helps here.

Most of us have used browser extensions before. They have far more privileges than a regular webpage — one webpage can never cross-origin hijack another, but an extension can access any tab. Even better, Chrome extensions have a seriously powerful API: [chrome.debugger.sendCommand](https://developer.chrome.com/docs/extensions/reference/api/debugger), which lets them dispatch CDP commands directly.

Look at the very first line of the [ChatGPT Chrome Extension](https://chromewebstore.google.com/detail/chatgpt/hehggadaopoacecdllhhajmbjkdcmajg) listing:

> Control your browser with ChatGPT.

<br />

So both ends are ready: the Codex service process can produce CDP commands, and the browser extension can fire CDP commands directly at webpages. All that's left is wiring them together. Chrome already has a built-in mechanism for this — [Native Messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). Declare the matching app IDs in the manifest on both sides, and you have a communication channel.

Using that off-the-shelf mechanism, Codex ships a Rust-based native app called "ChatGPT for Chrome." The extension calls `chrome.runtime.connectNative("com.openai.codexextension")` to connect to it, and the native app connects to the service process. With that, the entire pipe is connected end to end.

<br />

Let's trace the full chain again. Suppose the LLM issues `tab.click(12)`:

1. The model writes a JS snippet that runs in `node_repl`.
2. `node_repl` sends an RPC to the Browser-Use `service process`.
3. The `service process` runs its heavy logic, turns it into a clean CDP command, and sends it to the `ChatGPT for Chrome` native app.
4. `ChatGPT for Chrome` forwards the payload to the `ChatGPT Chrome Extension`.
5. The `ChatGPT Chrome Extension` dispatches the CDP command to the target `webpage`.
6. The `webpage` executes the command.

<br />

That's the `LLM -> webpage` half. The `webpage -> LLM` return path is basically the reverse: the page's AXTree or Screenshot goes to the extension, travels back to the service process for processing, and gets sent to the LLM so it can decide the next action in the loop.

<br />

### AX Snapshot

Just like [Computer-Use](./codex-computer-use-harness#ax-snapshot), Codex Browser-Use goes **AX Snapshot First** when reading webpage state. So let's talk about what's different here. Architecturally, Codex made two pretty interesting choices:

- Instead of using W3C ARIA format directly, it converts the tree into macOS Accessibility API style.
- The module that processes snapshots is Swift code compiled to WebAssembly.

<br />

On its own, that might look a little odd. Put it next to the Computer-Use Harness — plus the `SKY-*` constants scattered through the code — and it makes total sense:

- **Cross-platform reuse**: The AX tree transform needs to run not just in Codex, but in some cases inside the browser extension too. If you want shared code there, your only real options are JS or WASM.
- **Reusing existing code**: Sky (the company OpenAI acquired last year) had already invested heavily in compressing macOS AXTrees in Swift, so compiling that Swift code to WASM is the cleanest path.
- **Model alignment**: Browser-Use is a subset of Computer-Use. The model was likely trained on macOS Accessibility API formatting, so translating ARIA into that same format makes it easier for the model to read and boosts accuracy.

<br />

As for what happens inside the WASM module, it's pretty straightforward — mostly format conversion and pruning until everything comes out in uniform macOS style. The details are a bit tedious, so I'll just let the diagram do the talking:

![](/img/codex-use-harness/browser_use_wasm_pipeline.jpeg)

<br />

Below is a comparison of the same page in HTML, W3C ARIA, and macOS Accessibility API format — expand them if you're curious:

<details>
<summary>HTML</summary>
```html
<!doctype html>
<html>
<head><title>Demo</title></head>
<body>
  <nav aria-label="Main Nav">
    <a href="https://example.com/">Home</a>
  </nav>
  <h2>Settings</h2>
  <input type="search" aria-label="Search" value="codex" />
  <textarea aria-label="Bio">hi</textarea>
  <label><input type="checkbox" checked /> Agree</label>
  <button role="switch" aria-checked="false">Dark Mode</button>
  <input role="combobox" aria-label="Country" aria-expanded="false" value="US" />
  <div role="tablist" aria-label="Views">
    <button role="tab" aria-selected="true">Code</button>
    <button role="tab" aria-selected="false">Issues</button>
  </div>
  <div role="alertdialog" aria-label="Confirm Delete" aria-modal="true">
    <button type="button">Delete</button>
  </div>
</body>
</html>
```
</details>

<details>
<summary>W3C ARIA</summary>
```json
[
  { "role": "RootWebArea", "name": "Demo" },
  { "role": "navigation",  "name": "Main Nav" },
  { "role": "link",        "name": "Home", "properties": { "url": "https://example.com/" } },
  { "role": "heading",     "name": "Settings", "properties": { "level": 2 } },
  { "role": "searchbox",   "name": "Search", "value": "codex", "properties": { "settable": true } },
  { "role": "textbox",     "name": "Bio", "value": "hi", "properties": { "multiline": true, "settable": true } },
  { "role": "checkbox",    "name": "Agree", "properties": { "checked": "true" } },
  { "role": "switch",      "name": "Dark Mode", "properties": { "checked": "false" } },
  { "role": "combobox",    "name": "Country", "value": "US", "properties": { "expanded": false } },
  { "role": "tablist",     "name": "Views" },
  { "role": "tab",         "name": "Code", "properties": { "selected": true } },
  { "role": "tab",         "name": "Issues", "properties": { "selected": false } },
  { "role": "alertdialog", "name": "Confirm Delete", "properties": { "modal": true } },
  { "role": "button",      "name": "Delete" }
]
```
</details>

<details>
<summary>macOS Accessibility API</summary>
```bash
0 AXWebArea Demo, URL: example.com
	1 container Main Nav
		2 link Description: Home, Value: example.com/
	3 heading Settings, Value: 2
	4 search text field (settable) Search, Value: codex
	5 text entry area (settable) Bio, Value: hi
	6 checkbox Agree, Value: 1
	7 switch Dark Mode, Value: 0
	8 combo box (collapsed) Country, Value: US, Secondary Actions: Expand
	9 tab group Views
		10 tab (selected, settable, boolean) Code, Value: 1
		11 tab (selectable, settable, boolean) Issues, Value: 0
	12 container Confirm Delete
		13 button Delete
```

<br />

And here's what the diff output looks like:

```diff
The following is a diff from the previous accessibility tree with ~ and + representing changed and added elements, respectively. Removed elements are summarized by ID range.
Removed element IDs: 4-6
~	1 text field (settable) Search, Value: budget
+	25 button Clear search
The focused UI element is 1 text field (settable) Search, Value: budget
```
</details>

<br />

### All in CDP

As you can see from the architecture above, Codex went all-in on CDP — writing its own control layer from scratch and dropping mature UI automation tools like Playwright and Puppeteer as the foundation.

My guess is OpenAI made this call internally back in 2025.

First, **CDP is the lowest-level protocol for controlling the browser**. Playwright is really just a wrapper around CDP commands — its API is cleaner and nicer to use, sure, but it carries a lot of opaque internal state. On long-horizon tasks, that accumulated state leads to higher failure rates. Dropping the middleman and talking CDP directly is more efficient. Plus, CDP is an open protocol that's been all over the web, so models have seen plenty of it in pretraining — it's familiar territory.

Second, as one of the companies with the strongest AI models on the planet, OpenAI's GPT models have made **massive leaps in context handling and coding ability**. Turning Browser-Use into a coding problem — something the model is already great at — makes complete sense. And bootstrapping the harness with their own coding agent makes building and maintaining it way easier too.

That said, Playwright hasn't completely left the stage in Codex Browser-Use; it's just been moved backstage as a **secondary option**. Judging from the Codex Browser-Use Skill Prompt, when Codex is dealing with a page it tests frequently and already **knows the structure cold**, there's no point looping `AXTree -> Action` over and over — it can just emit a Playwright-style API snippet and batch everything in one shot.

<br />

Looking at how Playwright actually works under the hood, it has two halves:

- One side connects to Chrome's CDP port for full-duplex communication with the browser.
- The other side injects a bundle called `InjectedScript` into the page to locate elements and inspect state.

Codex only borrows the second half — it bundles Playwright's `InjectedScript` source and drops it into the page via CDP's `Runtime.evaluate`:

```javascript
window.__codexPlaywrightInjected = new PlaywrightInjected.InjectedScript(window, {
  isUnderTest: false,
  sdkLanguage: "javascript",
  testIdAttributeName: "data-testid",
  stableRafCount: 1,
  browserName: "chromium",
  customEngines: [],
});
```

Here's how that flow looks:

![](/img/codex-use-harness/playwright-click.svg)


:::info Why the Playwright API?
Same old lesson: don't fight the model's training distribution.

From past experience with GPT and Claude, whenever automated testing comes up, models naturally reach for Playwright first — so exposing its API directly just makes life easier.
:::

<br />

### Permission Control

The whole goal of permission control in Codex's Browser-Use Harness is: **"maximize what the LLM can accomplish while capping the damage it can do."** That sounds like a contradiction, but anyone who's built a harness knows the feeling — an LLM is a wild horse, and if it bolts, things can go south fast.

Right now, there are two main ways to drive a user's browser over CDP:

- Browser extension + Native Messaging (indirect control).
- Connecting directly via Chrome's [remote-debugging](https://developer.chrome.com/blog/chrome-devtools-mcp-debug-your-browser-session) feature introduced in Chrome 144+.

![](/img/codex-use-harness/devtools-mcp-auto-connection-diagram.png)

As we saw above, Codex chose option 1. For a high-traffic consumer product like Codex, I think that's the right call — `remote-debugging` hands over way too much power, and most users aren't equipped to manage that risk.

For starters, Chrome already [restricts](https://developer.chrome.com/docs/extensions/reference/api/debugger#restricted_domains) which CDP commands an extension is allowed to send, cutting off dangerous commands at the root. Chrome acts as the official gatekeeper here.

On top of that, enabling `remote-debugging` is a hassle — digging into settings pages, clicking confirmation dialogs every time. For everyday users, that feels way more intimidating than just installing a browser extension.

Of course, beyond Chrome's own guardrails, Codex adds a bunch of permission controls of its own. There are plenty of details, so I'll just summarize with a diagram:

![](/img/codex-use-harness/browser_use_oermission.jpeg)

<br />

### User Experience

Enough heavy architecture — let's look at something lighter. When Codex takes over your main browser, it uses a few subtle UI cues to let you know which browser or tab is being controlled.

First is the **browser-level infobar banner**. Since the Codex extension uses the `chrome.debugger` API to send CDP commands, Chrome automatically pops up the banner below to warn you that an external tool is debugging the browser:

<CodexChromeInfobarDemo />

<br />

Next are the **Tab UI cues**. Controlled tabs get placed into their own dedicated tab group, and the page's favicon dynamically changes to reflect its current state:

<CodexTabGroupFaviconDemo />

<br />

Finally, inside the controlled page itself, there's a **virtual cursor** that smoothly animates and renders click feedback along the `(x, y)` coordinates of each CDP command:

<CodexVirtualCursorDemo />

<br />

Overall, Codex is pretty restrained with its in-page UI cues, so there isn't much else to say here.

<br />

## Why Both?

After reading both posts, you're probably wondering: **if we already have Computer-Use, why bother with Browser-Use at all?**

On the surface, the capabilities and main loop look pretty similar — read an AX Snapshot, run an action. But in terms of efficiency and data richness, Browser-Use still has real advantages:

- **CDP exposes tons of data beyond AX/Screenshots**: Take network traffic, for example. With CDP, a simple listener gives you raw API responses. At the OS level, you'd have to set up a MITM proxy with all the certificate and permission headaches that come with it.
- Computer-Use can only read the AX Tree of the active tab, whereas Browser-Use can operate on background tabs — making it much closer to a true background worker with **less interruption to the user**.
- **They aren't strictly competing or nested either**: CDP only works on Chromium-based browsers, which covers roughly 80% of desktop users by market share. The remaining 20% (Firefox and Safari) still need Computer-Use.

Finally, given how fast AI is moving, I personally think both Browser-Use and Computer-Use will gradually matter less over time. In the future there will be far more Agents than Computers, and Agents don't need GUIs to talk to each other. What we're building today is really a transitional bridge while humans and AI figure out how to work together — and as AI keeps evolving, we'll probably end up with much more interesting forms of human-computer interaction.

<br />

## Credits & References

- The ever-changing Codex source code
- Claude Opus 5.5
- GPT-6 Astra
- Google Gemini 4
