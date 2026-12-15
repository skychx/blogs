---
slug: chrome-devtools-mcp
title: "🦾 [Browser-Use] How Chrome DevTools MCP Works Under the Hood"
authors: skychx
description: Reading the source code and outputs of Chrome DevTools MCP to see how it works and where its limits are
tags: [CDP, Browser-Use, AI Agent, MCP]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage name="cdm-hero.jpg" w={1919} h={744} />

On September 23, 2025, Google released [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) (currently v0.9.0). Google positions it as a helper for AI coding assistants to debug pages and run performance audits — you can see some official demos in their announcement post, [Chrome DevTools (MCP) for your AI agent](https://developer.chrome.com/blog/chrome-devtools-mcp).

This post digs into the source code and actual MCP outputs to see how `chrome-devtools-mcp` works under the hood and where its limits are.

{/* truncate */}


## Tool Breakdown

Looking at its [MCP Tools](https://github.com/ChromeDevTools/chrome-devtools-mcp/blob/main/docs/tool-reference.md), everything falls into two buckets:

- **Basic browser control**: the table-stakes automation layer shared by every Browser MCP. You can ignore all debugging tools and just use this part for browser automation.
  - **Navigation**: `createPage`, `closePage`, etc.
  - **Input**: `click`, `hover`, and other in-page actions.

- **Debugging**: the real selling point of `chrome-devtools-mcp`, exposing DevTools data to the agent.
  - **Emulation**: still pretty thin right now — network throttling, CPU slowdown, and viewport resizing, mapping to these controls:
![cdm-perfs](https://image-1255652541.file.myqcloud.com/uPic/cdm-perfs.png)
  - **Performance**: records performance traces, matching this panel:
![cdm-cpu-network](https://image-1255652541.file.myqcloud.com/uPic/cdm-cpu-network.png)
  - **Network**: pulls network requests for the current page.
  - **Debugging**: grabs console logs, takes screenshots, and runs injected JS.


## Under the Hood

Underneath, `chrome-devtools-mcp` is built on **Puppeteer**, so most tools map pretty directly to Puppeteer calls. Let's walk through each group.

### Navigation

There isn't much wrapping here.

**Tab management** just calls `browser.pages()`, numbers each tab, activates tabs with `bringToFront()`, and tags the active one with `[selected]`:

```javascript
const parts = [`## Pages`];
let idx = 0;
for (const page of context.getPages()) {
  parts.push(
    `${idx}: ${page.url()}${idx === context.getSelectedPageIdx() ? ' [selected]' : ''}`,
  );
  idx++;
}
```

Which returns something like this to the model:

```javascript
## Pages
0: https://developer.chrome.com/?hl=zh-cn
1: https://www.baidu.com/ [selected]
```

It's a very thin wrapper — not much in the way of error handling or timeout guards.

<br />

**Page navigation** (`new_page`, `navigate_page`, `close_page`, etc.) is equally bare-bones:

```javascript
// new_page
const page = await context.newPage();
await page.goto(request.params.url, {
  timeout: request.params.timeout,
});

// navigate_page
const page = context.getSelectedPage();
await page.goto(request.params.url, {
  timeout: request.params.timeout,
});

// close_page
await context.closePage(request.params.pageIdx);
```

Again, very thin — not much hardening yet.

### Input

`chrome-devtools-mcp` drives `click`/`drag`/`hover` using DOM accessibility snapshots. Let's trace a simple click on Baidu's homepage:

1. Grab the accessibility JSON tree via Puppeteer:

```javascript
const rootNode = await page.accessibility.snapshot({
 includeIframes: true,
});
```

2. Walk the tree and assign a sequential ID to every node for formatting and lookup:

```typescript
let idCounter = 0;
const idToNode = new Map<string, TextSnapshotNode>();
const assignIds = (node: SerializedAXNode): TextSnapshotNode => {
 const nodeWithId: TextSnapshotNode = {
   ...node,
   id: `${snapshotId}_${idCounter++}`, // assign ID
   children: node.children
     ? node.children.map(child => assignIds(child)) // walk tree recursively
     : [],
 };
 idToNode.set(nodeWithId.id, nodeWithId);
 return nodeWithId;
};
```

| Raw snapshot | Formatted snapshot |
| ------------ | ------------------ |
| ![](https://image-1255652541.file.myqcloud.com/uPic/cdm-before-snapshot.png) | ![](https://image-1255652541.file.myqcloud.com/uPic/cdm-after-snapshot.png) |

3. Execute the action — say we want to click the "新闻" (News) link. The model spots `uid=1_1 link "新闻"`, passes `1_1`, and the MCP runs:

```javascript
const node = this.#textSnapshot?.idToNode.get(uid); // uid="1_1"
// Puppeteer can resolve a DOM ElementHandle straight from the AX node
const handle = await node.elementHandle();

await handle.asLocator().click({ count: 1 });
```

<br />

Every other input action follows the same loop: **take snapshot** → **pick a `uid`** → **resolve DOM handle and act**.

The upside is simplicity and generality — it uses Puppeteer's built-in accessibility API directly instead of injecting custom JS like `browser-use` does. The downside is that snapshots can get pretty huge and eat a lot of context window.

### Emulation

Pretty trivial — just thin MCP wrappers over Puppeteer's network throttling, CPU throttling, and viewport resize APIs. Not much logic or context formatting to talk about, so skipping ahead.

### Performance

This is one of the headline features: performance profiling and auditing. Let's see how it actually works.

<br />

Implementation-wise, it's just Puppeteer's tracing start/stop APIs:

![](https://image-1255652541.file.myqcloud.com/uPic/cdm-icons.png)

Of course, it can't dump a raw trace straight into the LLM (a full trace is easily 10–100 MB of JSON), so instead it formats the trace into a **canned performance report template**:

```markdown
## Summary of Performance trace findings:
URL: https://developer.chrome.com/?hl=zh-cn
Bounds: {min: 771625656677, max: 771629299667}
CPU throttling: none
Network throttling: none
Metrics (lab / observed):
  - LCP: 907 ms, event: (eventKey: r-6881, ts: 771626610159), nodeId: 170
  - LCP breakdown:
    - TTFB: 808 ms, bounds: {min: 771625702955, max: 771626510489}
    - Render delay: 100 ms, bounds: {min: 771626510489, max: 771626610159}
  - CLS: 0.03, event: (eventKey: s--1, ts: 771626595695)
Metrics (field / real users): n/a – no data for this page in CrUX
Available insights:
  - insight name: DocumentLatency
    description: Your first network request is the most important.  Reduce its latency by avoiding redirects, ensuring a fast server response, and enabling text compression.
    relevant trace bounds: {min: 294, max: 771626579945}
    estimated metric savings: FCP 706 ms, LCP 706 ms
    example question: How do I decrease the initial loading time of my page?
    example question: Did anything slow down the request for this document?
  - insight name: RenderBlocking
    description: Requests are blocking the page's initial render, which may delay LCP. [Deferring or inlining](https://web.dev/learn/performance/understanding-the-critical-path#render-blocking_resources) can move these network requests out of the critical path.
    relevant trace bounds: {min: 771626513396, max: 771626531288}
    estimated metric savings: FCP 90 ms, LCP 90 ms
    example question: Show me the most impactful render blocking requests that I should focus on
    example question: How can I reduce the number of render blocking requests?
  - insight name: LCPBreakdown
    description: Each [subpart has specific improvement strategies](https://web.dev/articles/optimize-lcp#lcp-breakdown). Ideally, most of the LCP time should be spent on loading the resources, not within delays.
    relevant trace bounds: {min: 771625702955, max: 771626610159}
    example question: Help me optimize my LCP score
    example question: Which LCP phase was most problematic?
    example question: What can I do to reduce the LCP time for this page load?
  - insight name: CLSCulprits
    description: Layout shifts occur when elements move absent any user interaction. [Investigate the causes of layout shifts](https://web.dev/articles/optimize-cls), such as elements being added, removed, or their fonts changing as the page loads.
    relevant trace bounds: {min: 771626595695, max: 771628821131}
    example question: Help me optimize my CLS score
    example question: How can I prevent layout shifts on this page?
  - insight name: NetworkDependencyTree
    description: [Avoid chaining critical requests](https://developer.chrome.com/docs/lighthouse/performance/critical-request-chains) by reducing the length of chains, reducing the download size of resources, or deferring the download of unnecessary resources to improve page load.
    relevant trace bounds: {min: 771625703654, max: 771626579945}
    example question: How do I optimize my network dependency tree?
  - insight name: ThirdParties
    description: 3rd party code can significantly impact load performance. [Reduce and defer loading of 3rd party code](https://web.dev/articles/optimizing-content-efficiency-loading-third-party-javascript/) to prioritize your page's content.
    relevant trace bounds: {min: 771626513396, max: 771628820176}
    example question: Which third parties are having the largest impact on my page performance?

## Details on call tree & network request formats:
Information on performance traces may contain main thread activity represented as call frames and network requests.

Each call frame is presented in the following format:

'id;eventKey;name;duration;selfTime;urlIndex;childRange;[S]'

Key definitions:

* id: A unique numerical identifier for the call frame. Never mention this id in the output to the user.
* eventKey: String that uniquely identifies this event in the flame chart.
* name: A concise string describing the call frame (e.g., 'Evaluate Script', 'render', 'fetchData').
* duration: The total execution time of the call frame, including its children.
* selfTime: The time spent directly within the call frame, excluding its children's execution.
* urlIndex: Index referencing the \"All URLs\" list. Empty if no specific script URL is associated.
* childRange: Specifies the direct children of this node using their IDs. If empty ('' or 'S' at the end), the node has no children. If a single number (e.g., '4'), the node has one child with that ID. If in the format 'firstId-lastId' (e.g., '4-5'), it indicates a consecutive range of child IDs from 'firstId' to 'lastId', inclusive.
* S: _Optional_. The letter 'S' terminates the line if that call frame was selected by the user.

Example Call Tree:

1;r-123;main;500;100;;
2;r-124;update;200;50;;3
3;p-49575-15428179-2834-374;animate;150;20;0;4-5;S
4;p-49575-15428179-3505-1162;calculatePosition;80;80;;
5;p-49575-15428179-5391-2767;applyStyles;50;50;;

Network requests are formatted like this:
`urlIndex;eventKey;queuedTime;requestSentTime;downloadCompleteTime;processingCompleteTime;totalDuration;downloadDuration;mainThreadProcessingDuration;statusCode;mimeType;priority;initialPriority;finalPriority;renderBlocking;protocol;fromServiceWorker;initiators;redirects:[[redirectUrlIndex|startTime|duration]];responseHeaders:[header1Value|header2Value|...]`

- `urlIndex`: Numerical index for the request's URL, referencing the \"All URLs\" list.
- `eventKey`: String that uniquely identifies this request's trace event.
Timings (all in milliseconds, relative to navigation start):
- `queuedTime`: When the request was queued.
- `requestSentTime`: When the request was sent.
- `downloadCompleteTime`: When the download completed.
- `processingCompleteTime`: When main thread processing finished.
Durations (all in milliseconds):
- `totalDuration`: Total time from the request being queued until its main thread processing completed.
- `downloadDuration`: Time spent actively downloading the resource.
- `mainThreadProcessingDuration`: Time spent on the main thread after the download completed.
- `statusCode`: The HTTP status code of the response (e.g., 200, 404).
- `mimeType`: The MIME type of the resource (e.g., \"text/html\", \"application/javascript\").
- `priority`: The final network request priority (e.g., \"VeryHigh\", \"Low\").
- `initialPriority`: The initial network request priority.
- `finalPriority`: The final network request priority (redundant if `priority` is always final, but kept for clarity if `initialPriority` and `priority` differ).
- `renderBlocking`: 't' if the request was render-blocking, 'f' otherwise.
- `protocol`: The network protocol used (e.g., \"h2\", \"http/1.1\").
- `fromServiceWorker`: 't' if the request was served from a service worker, 'f' otherwise.
- `initiators`: A list (separated by ,) of URL indices for the initiator chain of this request. Listed in order starting from the root request to the request that directly loaded this one. This represents the network dependencies necessary to load this request. If there is no initiator, this is empty.
- `redirects`: A comma-separated list of redirects, enclosed in square brackets. Each redirect is formatted as
`[redirectUrlIndex|startTime|duration]`, where: `redirectUrlIndex`: Numerical index for the redirect's URL. `startTime`: The start time of the redirect in milliseconds, relative to navigation start. `duration`: The duration of the redirect in milliseconds.
- `responseHeaders`: A list (separated by '|') of values for specific, pre-defined response headers, enclosed in square brackets.
The order of headers corresponds to an internal fixed list. If a header is not present, its value will be empty.
```

That summary template exposes the standard high-level metrics and gives you a fairly complete overview.

<br />

You can also drill into a specific insight via `performance_analyze_insight` — for instance, pulling the LCP breakdown from the trace. That's also rendered from a **preset template**:

```markdown
# performance_analyze_insight response

## Insight Title: LCP breakdown

## Insight Summary:
This insight is used to analyze the time spent that contributed to the final LCP time and identify which of the 4 phases (or 2 if there was no LCP resource) are contributing most to the delay in rendering the LCP element.

## Detailed analysis:
The Largest Contentful Paint (LCP) time for this navigation was 4,412 ms.
The LCP element (IMG, nodeId: 6815) is an image fetched from https://contentcms-bj.cdn.bcebos.com/cmspic/dc39f2b27f6e7b4ce3d76a5019276cde.jpeg?x-bce-process=image/crop,x_0,y_0,w_665,h_362 (eventKey: s-4377, ts: 779075655743).
## LCP resource network request: https://contentcms-bj.cdn.bcebos.com/cmspic/dc39f2b27f6e7b4ce3d76a5019276cde.jpeg?x-bce-process=image/crop,x_0,y_0,w_665,h_362
eventKey: s-4377
Timings:
- Queued at: 457 ms
- Request sent at: 457 ms
- Download complete at: 457 ms
- Main thread processing completed at: 457 ms
Durations:
- Download time: 0.2 ms
- Main thread processing time: 0 μs
- Total duration: 0.2 ms
Initiator: https://mbdp02.bdstatic.com/pcnews/static/fisp_static/common/module_static_include/module_static_include_5d6af88.js
Redirects: no redirects
Status code: 200
MIME Type: image/jpeg
Protocol: h2
Priority: Low
Render blocking: No
From a service worker: No
Initiators (root request to the request that directly loaded this one): https://news.baidu.com/, https://mbdp02.bdstatic.com/pcnews/static/fisp_static/common/module_static_include/module_static_include_5d6af88.js
Response headers
- content-md5: <redacted>
- x-bce-flow-control-type: <redacted>
- x-bce-image-info: <redacted>
- age: 10675
- ohc-cache-hit: <redacted>
- expires: Fri, 17 Oct 2025 04:17:05 GMT
- date: Tue, 14 Oct 2025 07:16:54 GMT
- content-type: image/jpeg
- last-modified: Tue, 14 Oct 2025 04:17:04 GMT
- ohc-file-size: <redacted>
- x-cache-status: <redacted>
- x-bce-debug-id: <redacted>
- x-bce-request-id: <redacted>
- accept-ranges: bytes
- ohc-global-saved-time: <redacted>
- content-length: <redacted>
- x-bce-is-transition: <redacted>
- server: nginx
- x-bce-storage-class: <redacted>

We can break this time down into the 4 phases that combine to make the LCP time:

- Time to first byte: 207 ms (4.7% of total LCP time)
- Resource load delay: 250 ms (5.7% of total LCP time)
- Resource load duration: 0.2 ms (0.0% of total LCP time)
- Element render delay: 3,955 ms (89.6% of total LCP time)

## Estimated savings: none

## External resources:
- https://web.dev/articles/lcp
- https://web.dev/articles/optimize-lcp
```

Notably, those templates don't even live in the MCP repo — they're imported directly from Chrome DevTools itself:

![](https://image-1255652541.file.myqcloud.com/uPic/cdm-import.png)

<br />

So the whole performance flow is:

- Record a full trace
- Generate a Summary from the trace
- Pull specific metric templates (LCP, FCP, etc.) on demand

<br />

In my view, `chrome-devtools-mcp`'s performance auditing is basically **pre-packaged TV dinners** — its ceiling right now is Lighthouse.

Having spent a long time doing web performance optimization, I know DevTools' performance panel pretty well. The recommendations MCP surfaces are pulled straight from [web.dev](https://web.dev) (one real perk of being an official Google project — asset reuse). Hook it into your dev workflow and it'll catch low-hanging perf issues fine.

For genuinely gnarly performance problems, though, it's nowhere near enough. Out of a 100 MB trace, MCP only hands the model a handful of pre-sliced views (Summary, LCP, FCP), and you simply can't get the full picture from a few fixed slices.

### Network

Two tools: `list_network_requests` for the request list, and `get_network_request` for inspecting a single request.

The core is literally one line of Puppeteer code listening for requests:

```javascript
page.on('request', request => collect(request));
```

Once everything is collected, listing, filtering, and formatting details is trivial.

<br />

Here's the full `list_network_requests` output from Baidu's homepage:

```markdown
# list_network_requests response
## Network requests
Showing 1-63 of 63 (Page 1 of 1).
https://news.baidu.com/ GET [success - 200]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/common/resource/js/usermonitor_88a158c.js?v=1.2 GET [failed - 304]
https://gss0.bdstatic.com/5foIcy0a2gI2n2jgoY3K/static/fisp_static/wza/aria.js?appid=c890648bf4dd00d05eb9751dd0548c30 GET [success - 200]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/news/js/jquery-1.8.3.min_a6ffa58.js GET [failed - 304]
https://efe-h2.cdn.bcebos.com/cliresource/ubc-report-sdk/2.0.8/ubc-web-sdk.umd.min.js GET [success - 200]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/common/module_static_include/module_static_include_326f211.css GET [success - 200]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/news/focustop/focustop_2701266.css GET [success - 200]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/common/img/sidebar/newErweima_9fa03e0.png GET [failed - 304]
https://news-bos.cdn.bcebos.com/mvideo/log-news.png GET [success - 200]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/common/img/footer/newErweima_9fa03e0.png GET [failed - 304]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/common/lib/mod_b818356.js GET [failed - 304]
https://mbdp02.bdstatic.com/pcnews/static/fisp_static/news/focustop/focustop_b924ecb.js GET [success - 200]
```

<br />

And the request/response details for a single HTTP request:

```markdown
# get_network_request response
## Request https://mbdp02.bdstatic.com/pcnews/static/fisp_static/news/js/jquery-1.8.3.min_a6ffa58.js
Status:  [failed - 304]
### Request Headers
- sec-ch-ua-platform:\"macOS\"
- if-none-match:\"a6ffa586a4bd1dc6ac369de9a08c18ef\"
- referer:https://news.baidu.com/
- user-agent:Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36
- sec-ch-ua:\"Google Chrome\";v=\"141\", \"Not?A_Brand\";v=\"8\", \"Chromium\";v=\"141\"
- if-modified-since:Wed, 12 Mar 2025 06:44:26 GMT
- sec-ch-ua-mobile:?0
### Response Headers
- accept-ranges:bytes
- access-control-allow-origin:*
- age:165476
- connection:keep-alive
- content-md5:pv+lhqS9HcasNp3poIwY7w==
- content-type:text/javascript; charset=utf-8
- date:Tue, 14 Oct 2025 07:52:52 GMT
- etag:\"a6ffa586a4bd1dc6ac369de9a08c18ef\"
- expires:Wed, 15 Oct 2025 09:54:56 GMT
- last-modified:Wed, 12 Mar 2025 06:44:26 GMT
- ohc-cache-hit:wzix57 [2]
- ohc-file-size:93010
- ohc-global-saved-time:Sun, 12 Oct 2025 09:54:56 GMT
- server:JSP3/2.0.14
- x-cache-status:HIT
- x-bce-content-crc32:2237621194
- x-bce-debug-id:Rm9nn/ehbuTaGCz6KrvSy6cqmggWUatfykgluv61oqpFxkZl6/I9a7WaPOkKP9v5zCrujYrhMbyf9b2K0sYiUA==
- x-bce-flow-control-type:-1
- x-bce-is-transition:false
- x-bce-request-id:bf31960c-378d-46b8-a13d-95dbbb3741fa
- x-bce-storage-class:STANDARD
### Response Body
!function(e,t){function n(e){var t...
```

<br />

No fancy pre-processing here — it just lists all requests and prints out the HTTP headers and body.

### Debugging

This category is a grab bag, so let's break it down one by one.

#### evaluate_script

Injects a snippet of JS into the page, runs it, and returns the result.

#### list_console_messages

Two lines at its core — subscribe to `console` and `pageerror` and collect everything:

```javascript
page.on('console', event => collect(event));
page.on('pageerror', event => collect(event));
```

Comparing DevTools' Console against the MCP response on Baidu's homepage, they match one-to-one:

![](https://image-1255652541.file.myqcloud.com/uPic/cdm-error-log.png)

```markdown
# list_console_messages response
## Console messages
A parser-blocking, cross site (i.e. different eTLD+1) script, https://news-bos.cdn.bcebos.com/mvideo/pcconf_2019.js?1760428369873, is invoked via document.write. The network request for this script MAY be blocked by the browser in this or a future page load due to poor network connectivity. If blocked in this page load, it will be confirmed in a subsequent console message. See https://www.chromestatus.com/feature/5718547946799104 for more details.
A parser-blocking, cross site (i.e. different eTLD+1) script, https://news-bos.cdn.bcebos.com/mvideo/pcconf_2019.js?1760428369873, is invoked via document.write. The network request for this script MAY be blocked by the browser in this or a future page load due to poor network connectivity. If blocked in this page load, it will be confirmed in a subsequent console message. See https://www.chromestatus.com/feature/5718547946799104 for more details.
Error> Failed to load resource: the server responded with a status of 500 (Internal Server Error)
b.jpg?cmd=1&class=technnews&cy=0&0.4963333576628812:undefined:undefined
Error> Failed to load resource: the server responded with a status of 500 (Internal Server Error)
&refer_hostname=news.baidu.com&byInputUrl=1&ra=3078942552352606:undefined:undefined
```

#### take_screenshot

Captures a screenshot of the current page or a specific DOM element. Straight Puppeteer wrapper, nothing special.


## Wrap-Up

For **basic browser automation**, `chrome-devtools-mcp` is pretty bare-bones — entry-level at best. It works, sure, but it doesn't have much of an edge over other Browser MCPs (unless you count the official Google badge). Still, if your goal is just helping devs debug pages, it's probably enough.

For **debugging**, reusing code directly from the Chrome DevTools team gives it solid long-term maintainability. Right now, though, what it actually exposes is still **pretty limited**:

- Reads console warnings and errors so the agent can fix code accordingly
- Inspects network requests for basic network debugging
- Runs basic performance audits — capped at Lighthouse level, which isn't much help once performance problems get genuinely complex

<br />

Other core debugging panels aren't there at all — like Elements inspection for untangling gnarly CSS layouts. Even with screenshots, the model can't see computed styles and ends up purely guessing.

![](https://image-1255652541.file.myqcloud.com/uPic/cdm-elements.png)

As for more advanced panels (Animations, Rendering, etc.), I wouldn't hold my breath — the basics still need a lot of polish before anything like that lands.
