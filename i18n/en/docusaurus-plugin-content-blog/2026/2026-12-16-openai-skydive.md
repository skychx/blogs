---
slug: openai-skydive
title: "🪂 OpenAI Skydive Architecture Breakdown"
authors: skychx
description: A technical reverse-engineering look at OpenAI Skydive
tags: [AI Agent, Computer-Use]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage src="/img/skydive/hero.jpg" alt="OpenAI Skydive" w={1426} h={764} />

OpenAI has been dropping big releases nonstop lately: first Astra 6.3, then Skydive two days ago. A bunch of people asked me what I think. What can I even say? I'm just sitting on the floor watching along with everyone else.

{/* truncate */}

If you're wondering how Skydive differs architecturally from current Computer-Use setups, the official docs actually lay it out pretty clearly: **a full-duplex architecture that captures video and audio streams on the client and feeds them to the model for real-time streaming inference, outputting actions on the fly**.

<p>
<img src="/img/skydive/skydive-vs-cua.webp" width="60%" />
</p>

This setup is definitely faster than the turn-based Computer-Use loop most tools use today. The tradeoff is token burn: your weekly quota only lasts a few hours.

<br />

Beyond the tech bloggers collapsing on the floor from the hype, the restless AI community wasted no time spinning up "alternatives" like `OpenSkydive`. Honestly, though, I think that's mostly wasted effort. Vibe-coding a few floating desktop widgets and input boxes and wiring up Jev, ASR, TTS, and an LLM behind them doesn't make an OpenSkydive. That kind of duct-taped engineering combo gets flattened the second it runs into an end-to-end model-level freight train. You're better off building something else.

<br />

## Architecture

Jokes aside, the architecture is still worth digging into. Looking back at my earlier breakdowns of Codex [Computer-Use](./codex-computer-use-harness) and [Browser-Use](./codex-browser-use-harness), I think OpenAI's cross-team alignment is genuinely strong. They likely lined things up early across **data collection**, **model training**, and **product engineering**, and once those flywheels started stacking on top of each other, the product quality just took off.

<br />

One small example: Codex's Computer-Use is mostly built around the AXTree. Since Codex is a cross-platform app and every OS has its own AXTree format, OpenAI's approach was to **normalize** Windows and Linux accessibility trees into the macOS format. Even for something as standard as a browser's AXTree, they convert it to macOS format too. That decision to converge everything onto macOS almost certainly traces back to their acquisition of Sky around the same time last year.

Sky was focused on macOS automation, and after the acquisition they were almost certainly pulled into generating synthetic training data for Computer-Use. Everyone knows the closer your runtime inputs match the training distribution, the better the agent performs, so unifying every platform onto the macOS format makes total sense.

<br />

Fast-forward to Skydive. From looking at the code, it actually reuses a ton of plumbing from Codex's Computer-Use (permission handling, event listeners, and so on). The difference is that this time Astra drops the AXTree route completely: it just captures raw video and audio streams, sends them to the backend over WebRTC, and executes the model's actions on the client in real time. That's really it, no extra fluff.

![Skydive real-time interaction architecture](/img/skydive/overview.svg)

<br />

### Input Side

![How a desktop frame enters the WebRTC video track](/img/skydive/video-pipeline.svg)

Conceptually, the input side is dead simple: real-time screen capture plus audio capture from the mic (and optionally system audio). That said, the audio and video aren't just dumped straight to the backend; there's some local **preprocessing** first.

One neat detail on the video side is how it handles multi-monitor setups. Instead of blindly streaming both displays to the backend, Skydive composites them locally into a single frame: the main area shows the active display, while the right side shows small thumbnails for all displays, with a red border around the active one so the model knows which screen is the main show. That composited stream is then encoded as H.264 and sent over WebRTC.

Beyond the pixels themselves, H.264 frames can carry extra metadata like capture timestamps, the active display ID, and cursor coordinates, all of which help the model understand what's going on.

Audio doesn't need much local work. It's lightweight to begin with, so it just gets compressed and sent along to the backend over WebRTC.

<br />

### Output Side

On the output side, executing the actions coming back from the model really comes down to two things: **mouse events** and **keyboard events**.

![Skydive virtual cursor mode and focus switching](/img/skydive/virtual-cursor.svg)

Unlike [Computer-Use's AX-based design](./codex-computer-use-harness#ax-snapshot), Skydive runs purely on video and **doesn't ship an AXTree**. That means the background AX execution trick from Computer-Use is off the table, so **fighting over the mouse is back**...

With video only, the actions the model sends based on keyframes basically all come with an `(x, y)` coordinate, and Skydive executes the action at that spot.

Its workaround feels a bit like burying its head in the sand: for a mouse event, it doesn't move the system cursor, and instead draws its own virtual cursor and posts a global mouse event. Sure, Skydive constantly watches for human input and tries to act only when you're idle, but human timing is unpredictable. Sneaking in a click the moment you pause is still fighting you for the mouse, just in disguise.

Concrete example: you're writing code in an editor on the left while asking Skydive to look something up in the browser. It waits for a gap in your typing and jumps in to search, and in that moment you watch window focus jump from your editor over to the browser. If you type fast, or Skydive lags a beat and misjudges the pause, whatever you were typing in your editor lands straight in the browser's search bar. Have that happen a few times in a row and it gets annoying fast. I'm curious how they'll iterate on this, because it's definitely still a real pain point.

<br />

Keyboard events are a bit simpler than mouse events. Just like in Computer-Use, it can grab the target app's PID and send text directly to that process, though the focus problem is still there, same as with the mouse.

<br />

### Model Backend

This part is a complete black box. CloseAI only put out a brief [evaluation report](https://deploymentsafety.openai.com/gpt-6-1-terra/skydive) and mentioned in passing on their [blog](https://openai.com/index/meet-skydive/) that it's built on GPT-6.1 Terra, takes audio directly as a token stream, and runs on an optimized inference stack. It's all pretty vague, so I have no idea how they actually pulled it off.

Taking real-time input from the outside world and streaming responses back in real time is something others in the industry have been exploring too. My hunch is it's a mix of model-level innovation and systems engineering, which lines up with how I've been reading this product line.

<br />

## Some Thoughts

Personally, I think both Computer-Use and Skydive are fundamentally compromises with the old software world. AI and agents are moving fast and eating that old world, but it takes time. So CUA shows up as a bridge: first adapt to it, then migrate off it, and eventually swallow it whole.

Still, humans are **visual, emotional creatures**. Watching a cursor zip across the screen and respond the instant you speak just feels straight out of sci-fi. In reality, even without Skydive, plenty of developers are already running multiple agents in parallel. If you threw a visual dashboard on top of all that orchestration, a screen full of flying lines would look pretty cool too.

![](/img/skydive/cua_vs_agent.jpeg)

<br />

In my own day-to-day work, I actually barely touch CUA tools. Right now my desktop is basically a few agent apps plus a browser. When something needs automation (like a couple days ago when I wanted to scrape some data from Weibo), I check first if there's an official CLI or MCP. If not, I fall back to Browser-Use.

Even when I do use Browser-Use, I don't keep it running end to end. Usually I have it do a quick proof-of-concept run, capture the steps and the underlying API traffic, hand that to an agent to reverse-engineer the endpoints, and wrap it into a small local scraper. Browser-Use is just a **bootstrap tool**. Once it's turned into a proper scraper, it's faster, way more reliable, and burns far fewer tokens.

Of course, a lot of this isn't purely a technical problem. Take Douyin's recent CLI launch: they opened up a bunch of permissions, gray-market operators had a field day, and the endpoints were yanked offline within 24 hours. Same with the Doubao phone, which got blacklisted by a bunch of apps and forced offline. CUA might have a role in situations like those, but to me it feels more like a **stopgap** while business models are still being figured out and negotiated. As for how the business side of all this plays out down the road, we'll just have to take it one step at a time and see.

<br />

## References & Credits

- [Meet Skydive](https://openai.com/index/meet-skydive/)
- GPT Astra
- Gemini Neon
