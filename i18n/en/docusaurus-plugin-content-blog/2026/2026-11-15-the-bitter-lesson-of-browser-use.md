---
slug: browser-use-bitter-lesson
title: "🧠 [AI] Revisiting Browser-Use in 2026"
authors: skychx
description: Some scattered thoughts on Browser-Use and Computer-Use
draft: true
tags: [CDP, AI Agent, Browser-Use]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage src="/img/browser-use-bitter-lesson/hero.jpg" alt="Édouard Manet, The Races at Longchamp" w={1600} h={640} />

No AI was used to write this post — 100% hand-typed, read at ease.

A couple of days ago I came across [Liaocao Xuezhe](https://www.liaocaoxuezhe.com/)'s post [*The Bitter Lesson of Browser-Use*](https://www.liaocaoxuezhe.com/article/the-bitter-lesson-of-browser-use/). It reminded me that around this time last year, I was still grinding away on Browser-Use and had even chatted with him about it early on (he's currently building [Tabbit Browser](https://www.tabbit.com/) at Meituan's Lightyear Beyond). Hard to believe it's only been a year — models can do so much more now, and things have changed so fast that it's a little surreal.

{/* truncate */}

I won't rehash the technical approaches to Browser-Use; that post already covers them thoroughly. Today I'm just jotting down some personal thoughts, kind of like a footnote to his piece.

Since Browser-Use is a branch of Computer-Use, I'll start with Computer-Use first and then zoom in on Browser-Use.

## What Is Computer-Use Actually Good For?

In the narrow sense, Computer-Use means **having an Agent imitate a human operating a computer to get a specific task done**.

From that definition alone, Claude's goal was pretty obvious: replace most of the routine computer-clicking work that white-collar workers do.

Honestly, I've always felt that when Claude first rolled out Computer-Use, there was more hype than utility. Almost two years later, the problems that showed up on day one — like slowness and the latency of the GUI action-feedback loop — still haven't really been solved if you stick strictly to the narrow definition (simulating human computer operation). Most of the progress has come from patching those gaps with other approaches.


## Composition > Single-Point Breakthroughs

Starting in 2025, everyone pretty much realized that if the goal is just to finish a task, there's no reason to stay married to a **pure** Computer-Use approach. Combining multiple tools is what actually works.

Say you have a pile of bills and need to tally them up. With pure Computer-Use, you'd open the local Calculator app and simulate clicking buttons. For an Agent, though, spinning up a Python terminal and crunching the numbers is way faster than pretending to poke buttons with a mouse. That's the textbook case of "composition > single-point."

### GPT-6

With GPT-6 launching mid-year, Computer-Use / Browser-Use was one of the headline features. If you actually watch how it runs end to end, that "composition" mindset is super clear.

Here's a real example from my own use: I asked Codex to update a Google Sheet by pulling some data from another document into it. Codex noticed I didn't have a Google Docs MCP installed locally, so it automatically fell back to Browser-Use to get the job done.

First, it took a screenshot of the Sheet to get a rough picture of the layout, then used the browser extension to download the Sheet locally.

Once it had both the CSV file and the source document sitting on disk, it was right back on the modern agent happy path — it just wrote a Python script to process the data and generate the updated file.

Only after that did it switch back to the traditional Browser-Use flow: locate the target cells in the Sheet, click to focus, and paste. Done.

### Claude-5

Whether it's the Fable-5 series or Ops-5.5, coding capability took another huge leap forward.

A lot of the harnesses people built earlier to reduce error rates actually end up being training wheels — or outright handcuffs — in front of the strongest coding models.

Just turn Browser-Use into a coding problem.

Sure, CDP has quirks and capability limits. But for the core goal, none of those are really blockers.


## Do You Really Need Browser-Use?

As a general rule, APIs are way faster than GUIs:

- If there's an MCP or CLI, use it first.
- If the platform has a public API, wrap it and call it directly.
- If there's neither, try reverse-engineering the platform's API.
- Only if you don't have the engineering bandwidth for any of the above, reach for Browser-Use.

And not every internal portal or SaaS workflow can be sped up anyway — some businesses are literally built on friction:

- Sometimes the bottleneck isn't UI operations at all. Plenty of workflows still run on back-and-forth emails; clicking faster doesn't unblock that.
- Anti-bot and risk-control systems.


## Another Business Model

Look at what Browser-Use (the company) has been shipping: antidetect browsers, static IP integrations, and the like. What they're building isn't really "productivity tooling" — it looks a lot more like an upgraded version of the scraping business.
