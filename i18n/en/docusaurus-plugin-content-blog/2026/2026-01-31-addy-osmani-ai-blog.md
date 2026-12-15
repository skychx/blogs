---
slug: addy-osmani-ai-blog
title: "✨ [AI] Reading the Room: Even a Chrome Veteran Moved to Gemini"
authors: skychx
description: My takeaways from Addy Osmani's posts on Agentic Engineering
tags: [AI]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage name="addy-osmani-ai-blog-hero.jpeg" w={749} h={302} />

Just some casual thoughts today — not as serious as my usual posts.

A friend recently sent me a blog post called [*The Next Two Years of Software Engineering*](https://addyosmani.com/blog/next-two-years/). It was genuinely good, so I checked the author and realized it was [Addy Osmani](https://addyosmani.com/) — an old acquaintance of mine (well, strictly one-way: I follow him, he has no idea who I am).

{/* truncate */}

## Addy's Career Track

<p>
<img src="https://addyosmani.com/assets/images/addy_2022.jpg" width="200" alt="Addy's usual profile photo" />
</p>

Since I spent years working on web performance, I had to watch Chrome updates like a hawk, and Addy Osmani's name popped up constantly. He's written tons of great posts — in fact, an earlier post I put together on JS performance, [*The Cost Of JavaScript*](https://supercodepower.com/the-cost-of-javascript), drew heavily from his talks and articles. His [resume](https://addyosmani.com/bio/) is wild:

- At 16, as an indie dev, he built XWebs — basically "hand-writing a browser in C++."
- In 2011, he created TodoMVC, which became the standard starter tutorial project for pretty much every frontend framework.
- He joined Chrome in 2012 and worked his way up to Senior Staff Engineering Manager, leading Chrome's DX (Developer Experience) efforts, including:
  - Chrome DevTools: hands down the best web debugging platform, bar none
  - Lighthouse: performance auditing tool
  - Puppeteer: browser automation library
  - PWA, Core Web Vitals, MV3, Chrome DevTools MCP, and a huge chunk of the Chrome developer ecosystem
- On top of his day job, he's written several books and shipped plenty of indie products.

<br />

For over a decade, he's been one of the biggest contributors to the web developer ecosystem through Chrome. Then at the end of 2025, he moved over to Google Cloud AI — still doing DX, community, and developer advocacy, except the product switched from **Chrome** to **Gemini**.

Sure, you could say it's just a smart person making another smart career move — the writing is on the wall. Still, Addy is a prolific blogger. Within two months of joining Cloud AI, he published 12 posts, mostly on AI Agents and AI Coding. And he's that rare person who has deep management experience *and* still writes code every day, so his writing **balances both the IC and manager perspectives**. I got a lot out of reading them.

## Scattered Takeaways

### Taste

"Taste" has been a huge buzzword lately. The idea is that now that AI cranks out code so fast and replaces a lot of manual typing, deciding *what* to build, *where* to go, and *how* to design the system matters way more.

In Chinese, people often translate "Taste" as **品味** (taste) or **审美** (aesthetics). Close, sure, but the word is way too broad — it blurs into music taste or art aesthetics, and it's too vague to act on. Telling someone "this painting lacks aesthetics" is useless compared to saying "the brushwork is muddy, the composition is off-balance, and the colors could pop more."

Addy dug into this in [*Your AI coding agents need a manager*](https://addyosmani.com/blog/coding-agents-manager/), framing it through a management lens. His take: **Taste is really just a management skill in disguise**:

> That is a manager skill in disguise: prioritization, saying no, defining success, running small experiments, and killing bad ideas quickly.

That breaks a fuzzy buzzword down into concrete habits. Doing a bit of upfront planning around those criteria before unleashing a coding agent beats diving in blind every time.

<br />

### Agentic Engineering

Probably because he's been a manager for so long, a lot of Addy's posts come from that angle: **how to reliably coordinate multiple AI Agents to ship serious software**.

In [*Agentic Engineering*](https://addyosmani.com/blog/agentic-engineering/), he points out that "vibe coding" is way too loose a term. Fine for throwaway stuff — MVP prototypes, quick personal scripts, one-off tools — but bringing that label into a real production codebase just confuses teammates and managers.

The fix isn't anything magical; it's the same software engineering discipline we've been building for decades: clear coding standards, proper PR/merge workflows, testing, and release gates. AI can do the implementation in the middle, but **you still own the final delivery**. Not that different from 1979:

![IBM Slide](https://image-1255652541.file.myqcloud.com/uPic/addy-osmani-ai-blog-ibm.png)

<br />

Calling serious engineering work [vibe coding](https://x.com/karpathy/status/1886192184808149383) sounds too flippant — [agentic engineering](https://x.com/karpathy/status/2019137879310836075) fits much better.

![vibe - agentic](https://image-1255652541.file.myqcloud.com/uPic/addy-osmani-ai-blog-agentic.jpg)

Most of us have probably lived through this already: hand everything to AI, type prompts into the chat box with zero engineering guardrails, and after a few rounds of iteration the codebase turns into such a mess that even the AI can't untangle it — let alone the next human who has to maintain it. You're basically borrowing against the project's future. Only with real engineering guardrails can you keep AI-assisted velocity steady instead of hitting a wall.

<br />

### AI with DX

Beyond the individual essays, I really liked a workflow diagram he drew showing which parts of traditional software development AI affects and how it changes DX. It's from his book [*Beyond Vibe Coding*](https://beyond.addy.ie/) (fair warning: a lot of the book feels AI-assisted, so a quick skim is plenty — no need to read it cover to cover).

First, the pre-AI development loop:

![addy-osmani-ai-blog-dx-before-ai](https://image-1255652541.file.myqcloud.com/uPic/addy-osmani-ai-blog-dx-before-ai.svg)

Traditional software engineering is basically a set of nested loops:

- **Design Loop** on the left: prep work before writing code — research, architecture design, breaking down the plan.
- **Inner Loop** in the middle: typing code token by token, where most devs spent the bulk of their time.
- **Submit Loop**: opening MRs/PRs, running linters, doing code review.
- **Outer Loop**: shipping major product iterations — what CI/CD has mostly been optimizing.

<br />

Once Coding Agents enter the picture, every loop speeds up to some degree:

![addy-osmani-ai-blog-dx-after-ai](https://image-1255652541.file.myqcloud.com/uPic/addy-osmani-ai-blog-dx-after-ai.svg)

- **Design Loop**: Chatbots and DeepResearch speed up discovery, and features like Claude Code's Plan mode take over a chunk of planning.
- **Inner Loop**: pretty much **completely taken over** by Coding Agents — there's no shortage of tools here.
- **Submit Loop**: Code review already has mature review agents handling a lot of the pass.
- **Outer Loop**: Post-release monitoring, resource utilization, and catching performance regressions can also be handed off to AI.

Look at that diagram and one thing jumps out: **Thinking** is the only step that hasn't been replaced yet. Everything else is accelerated either by solid CI/CD or by Coding Agents. And that "Thinking" part is basically what the Manager (Agentic Engineering) role is. Or, to put it more bluntly, we still need a real human on the hook to take the blame when things go wrong.

## Wrapping Up

Those are just the parts of Addy's recent posts that stuck with me. I'd definitely recommend reading his blog directly — everyone will pull different things out of it.

With or without AI, building a solid, reusable engineering system that ships fast without sacrificing quality is always going to win. Like the title says, **the tide is stronger than any of us** — might as well get ready and ride this AI wave together.
