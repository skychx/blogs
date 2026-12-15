---
slug: what-can-cdp-do-in-browser-use
title: "🦾 [Browser-Use] What CDP Can and Can't Do: Browser Control Boundaries"
authors: skychx
description: CDP has clear capability boundaries — knowing what it's good at and where it stops matters a lot for architecture design.
tags: [CDP, Browser-Use, AI Agent, Chrome DevTools]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage name="cdp-browser-use-hero.jpg" w={1920} h={744} />

If you think of everything a human can do on a computer as the universal set, then the scopes of Computer, Browser, CDP, and Puppeteer nest like this:

- **Computer**: the full set of everything you can do on a machine.
- **Browser**: app-level permissions — browsers lock down a lot of capabilities for security (like reading arbitrary local files).
- **CDP**: built for debugging — non-debugging browser features (like bookmarks) are off-limits.
- **Puppeteer**: built on top of CDP, but doesn't wrap every CDP API, so its surface is a subset of CDP.

In Browser-Use, unlike a generic screen-streaming setup like VNC, CDP has real capability boundaries. Knowing what it handles well and where it hits a wall makes a big difference for architecture design and future planning.

{/* truncate */}

Below is a practical breakdown from the browser's perspective of what CDP (and Puppeteer) can actually do, grouped by support level:

- **Direct**: Puppeteer exposes a ready-to-use API.
- **Indirect**: doable, but requires stitching together multiple Puppeteer/CDP calls.
- **Not Supported**: completely outside what CDP can touch.

<br/>

## I. Browser-Level Features

Global browser features like tab management and navigation.

### Tabs

- **Priority**: High
- **Support**: Indirect
- **pptr API**: [Browser.newPage()](https://pptr.dev/api/puppeteer.browser.newpage), [Browser.pages()](https://pptr.dev/api/puppeteer.browser.pages), [Page.bringToFront()](https://pptr.dev/api/puppeteer.page.bringtofront), [Page.close()](https://pptr.dev/api/puppeteer.page.close)

Tabs are essential, yet CDP's tab APIs are surprisingly thin, and Puppeteer doesn't add much abstraction on top. So even the four basics — create, update, switch, close — require combining multiple CDP calls.

![tabs](https://image-1255652541.file.myqcloud.com/uPic/0-cdp-do-tabs.png)
<br/>

One minor quirk: if someone drags tabs around to reorder them, CDP has no idea. In the screenshot above, the tabs were reordered manually, yet CDP still reports the original order (`History, Baidu, Toutiao`). In practice, this is easy enough to ignore.

<br/>

### Navigation

- **Priority**: High
- **Support**: Direct
- **pptr API**: [Page.goBack()](https://pptr.dev/api/puppeteer.page.goback), [Page.goForward()](https://pptr.dev/api/puppeteer.page.goforward), [Page.reload()](https://pptr.dev/api/puppeteer.page.reload), [Page.goto()](https://pptr.dev/api/puppeteer.page.goto)

![navigate](https://image-1255652541.file.myqcloud.com/uPic/1-cdp-do-navigate.png)
Basic in-tab navigation: back, forward, refresh, and goto.

Puppeteer wraps CDP's [Page.getNavigationHistory](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-getNavigationHistory) and [Page.navigateToHistoryEntry](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-navigateToHistoryEntry) cleanly, so these work out of the box.

One caveat: omnibox autocomplete suggestions aren't accessible through CDP:

![search](https://image-1255652541.file.myqcloud.com/uPic/2-cdp-do-search.png)

<br/>

### Extensions

- **Priority**: Medium
- **Support**: Direct
- **pptr API**: [Chrome Extensions](https://pptr.dev/guides/chrome-extensions)

You can load extensions right at browser launch via Puppeteer. This is actually pretty useful — e.g., loading an ad-blocker strips noisy ad DOM nodes, leaving a cleaner page for the model to read and target.

<br/>

### Internal Settings Pages

- **Priority**: Medium
- **Support**: Direct
- **pptr API**: [Page.goto()](https://pptr.dev/api/puppeteer.page.goto)

By internal settings pages, I mean `chrome://` URLs like `chrome://history/`, `chrome://downloads/`, `chrome://extensions/`, etc. Since they're rendered as web pages, CDP can inspect and control them just fine.

As long as you know the URI, you can navigate straight to it — easy to support on demand.

| History Page | History Page Screenshot |
| :---: | :---: |
| ![history-page](https://image-1255652541.file.myqcloud.com/uPic/3-cdp-do-history-page.png) | ![history-page-screenshot](https://image-1255652541.file.myqcloud.com/uPic/4-cdp-do-history-page-screenshot.png) |

<br/>

### Settings Menu

- **Priority**: Low
- **Support**: Not Supported

CDP can't see native browser menus at all. That said, these nested menus are rarely needed, and almost everything inside them just opens a `chrome://` page anyway — if you need one, navigate to its URI directly.

![list](https://image-1255652541.file.myqcloud.com/uPic/5-cdp-do-list.png)

<br/>

### Other App-Level Features

- **Priority**: Low
- **Support**: Not Supported

Beyond the core features, Chrome has plenty of nice-to-have UI features that don't affect actual browsing:

- Google account sign-in popups
- Tab groups
- Reading mode / Reading list
- etc.

Nice for humans, irrelevant for agents. In AI systems, simpler is always more reliable — no need to chase these nice-to-have extras.

| Login Popup | Tab Groups |
| :---: | :---: |
| ![login](https://image-1255652541.file.myqcloud.com/uPic/6-cdp-do-login.png) | ![group](https://image-1255652541.file.myqcloud.com/uPic/7-cdp-do-group.png) |
|  |  |
| **Reading Mode** | **Reading List** |
| ![read-mode](https://image-1255652541.file.myqcloud.com/uPic/8-cdp-do-read-mode.png) | ![read-list](https://image-1255652541.file.myqcloud.com/uPic/9-cdp-do-read-list.png) |

<br/>

## II. Keyboard Shortcuts

- **Priority**: High
- **Support**: Indirect
- **pptr API**: [Keyboard class](https://pptr.dev/api/puppeteer.keyboard)

Keyboard shortcuts are a surprisingly messy topic.

Even though every OS uses the same physical keyboard, decades of divergence mean every platform has its own shortcut quirks — and on top of that, CDP shortcuts on macOS need special workarounds. Let's look at both angles.

### Cross-Platform Differences

Windows and Linux share most common shortcuts, while macOS does its own thing.

For the everyday editing shortcuts (select all, copy, paste), macOS uses Command (`Meta`), whereas Windows and Linux use Ctrl (`Control`).

So when an LLM emits a shortcut action like "select all," your harness needs to check the host OS and translate it before dispatching:

```JavaScript
hotkey("ctrl+A") --> isMacOS? --- true ---> keyboard('Meta+KeyA')
                         └------- false --> keyboard('Control+KeyA')
```

Beyond the basics, plenty of browser shortcuts differ too:

- History: `Command+Y` on macOS vs `Ctrl+H` on Windows/Linux
- Quit browser: `Command+Q` on macOS vs `Alt+F`, then `X` on Windows/Linux
- Back: `Command+[` on macOS vs `Alt+LeftArrow` on Windows/Linux
- etc.

<br/>

Official shortcut references if you need them:

| Platform    | Official Reference                                                                                             |
| :---------- | :------------------------------------------------------------------------------------------------------------- |
| macOS       | https://support.apple.com/en-us/102650                                                                         |
| Windows     | https://support.microsoft.com/en-us/windows/keyboard-shortcuts-in-windows-dcc61a57-8ff0-cffe-9796-cb9706c75eec |
| Linux GNOME | https://help.gnome.org/users/gnome-help/stable/shell-keyboard-shortcuts.html.en                                |
| Chrome      | https://support.google.com/chrome/answer/157179?co=GENIE.Platform%3DDesktop                                    |

Mapping all of these by hand is tedious. Either let AI generate the table or just support the essentials and patch edge cases as you hit them — otherwise it's a bottomless pit.

<br/>

### CDP Quirks

Because of permission boundaries, key events sent via CDP aren't real OS-level keyboard events — their scope stops inside Chrome and the page. And once again, **macOS throws a wrench in the works**.

Take the simplest possible shortcut: Select All. On macOS, sending `Meta+KeyA` straight through Puppeteer does literally nothing:

```JavaScript
await page.keyboard.down("Meta");
await page.keyboard.down("KeyA");
await page.keyboard.up("KeyA");
await page.keyboard.up("Meta"); // not working in macOS
```

The underlying reason is gnarly — see [#776](https://github.com/puppeteer/puppeteer/issues/776) and [#1313](https://github.com/puppeteer/puppeteer/issues/1313). Here's the gist:

> The first bug here is that we **don't** send nativeKeyCodes, so no real OSX events get made. When sending the nativeKeyCodes, "a" is keyCode 0 and protocol decides not to send a falsey keyCode. After these are fixed, OSX **doesn't** like to perform keyboard shortcuts unless the application has the foreground. And lastly, if Chromium has the foreground, we send the nativeKeyCode, and protocol processes it, the shortcut gets captured by the address bar **instead of** the page.
>
> https://github.com/puppeteer/puppeteer/issues/776#issuecomment-329589760

That comment is from 2017, and nearly a decade later the issue is still around.

<br/>

Fortunately, for common editing shortcuts (select all, copy, paste), CDP gives us a workaround. [Input.dispatchKeyEvent](https://chromedevtools.github.io/devtools-protocol/tot/Input/#method-dispatchKeyEvent) accepts an extra `commands` parameter backed by Blink's [editor commands](https://source.chromium.org/chromium/chromium/src/+/main:third_party/blink/renderer/core/editing/commands/editor_command_names.h). For example, to trigger "Select All" on macOS:

```JavaScript
await page.keyboard.down("KeyA", { commands: ["SelectAll"] });
await page.keyboard.up("KeyA"); // working in macOS
```

<br/>

That covers the core editing shortcuts cleanly:

| Action     | macOS               | Windows/Linux | CDP command |
| :--------- | :------------------ | :------------ | :---------- |
| Copy       | Command + C         | Ctrl + C      | Copy        |
| Paste      | Command + V         | Ctrl + V      | Paste       |
| Cut        | Command + X         | Ctrl + X      | Cut         |
| Undo       | Command + Z         | Ctrl + Z      | Undo        |
| Redo       | Shift + Command + Z | Ctrl + Y      | Redo        |
| Select All | Command + A         | Ctrl + A      | SelectAll   |

<br/>

For higher-privilege browser shortcuts, you can **map them to explicit API calls** instead:

- Open history: `Page.goto('chrome://history/')`
- Quit browser: `Browser.close()`
- Go back: `Page.goBack()`
- etc.

Again, add these as needed — trying to cover every shortcut up front isn't worth the effort.

<br/>

## III. Page-Level Features

Operations scoped to the current webpage: screenshots, interactions, file transfers, etc.

### Screenshots

- **Priority**: High
- **Support**: Direct

CDP's [Page.captureScreenshot](https://chromedevtools.github.io/devtools-protocol/tot/Page/#method-captureScreenshot) captures the webpage viewport directly. Keep in mind it only captures the page content itself (inside the **green box**), never the surrounding Chrome UI.

Watch out for this if you're using a VLM trained on full-window Chrome screenshots (the **red box**): if the model doesn't generalize well, feeding it viewport-only CDP screenshots can cause click coordinates to drift.

![screenshot](https://image-1255652541.file.myqcloud.com/uPic/10-cdp-do-screenshot.png)

### Basic Interactions

- **Priority**: High
- **Support**: Indirect
- **pptr API**: [Keyboard class](https://pptr.dev/api/puppeteer.keyboard), [Mouse class](https://pptr.dev/api/puppeteer.mouse)

Clicks, drags, typing, and so on. Puppeteer exposes solid atomic primitives you can compose however you like, plus DOM-level hooks for running actions directly. Puppeteer's [Page Interactions guide](https://pptr.dev/guides/page-interactions) explains this pretty clearly.

<br/>

### Dialog Popups

- **Priority**: High
- **Support**: Indirect
- **pptr API**: [Dialog class](https://pptr.dev/api/puppeteer.dialog)

CDP fires events when JavaScript dialogs open (such as [Page.javascriptDialogOpening](https://chromedevtools.github.io/devtools-protocol/tot/Page/#event-javascriptDialogOpening)), covering all four native dialog types:

| Alert | Confirm |
| :---: | :---: |
| ![alert](https://image-1255652541.file.myqcloud.com/uPic/11-cdp-do-alert.png) | ![confirm](https://image-1255652541.file.myqcloud.com/uPic/12-cdp-do-confirm.png) |
|  |  |
| **Prompt** | **Beforeunload** |
| ![dialog](https://image-1255652541.file.myqcloud.com/uPic/13-cdp-do-dialog.png) | ![beforeunload](https://image-1255652541.file.myqcloud.com/uPic/14-cdp-do-beforeunload.png) |

Because a JS dialog blocks the entire page and freezes the JS engine until dismissed, handling and closing dialogs is high priority — otherwise your agent just hangs.

<br/>

### Right-Click Context Menus

- **Priority**: Low
- **Support**: Indirect

CDP can't see the **native OS context menu** popped up by right-clicking on a page:

| Page | Image | Link | Tab |
| :---: | :---: | :---: | :---: |
| ![page-right-button](https://image-1255652541.file.myqcloud.com/uPic/15-cdp-do-page-right-button.png) | ![link-right-button](https://image-1255652541.file.myqcloud.com/uPic/16-cdp-do-link-right-button.png) | ![17-cdp-do-image-right-button](https://image-1255652541.file.myqcloud.com/uPic/17-cdp-do-image-right-button.png) | ![tab-right-button](https://image-1255652541.file.myqcloud.com/uPic/18-cdp-do-tab-right-button.png) |

Most actions inside that menu (back, forward, reload, etc.) can be replaced with regular navigation APIs anyway, so in practice this rarely comes up.

<br/>

**Custom right-click menus** drawn in the DOM are a different story — since they're just HTML elements, CDP screenshots capture them fine (like the Bilibili player's context menu below):

![custom-right-button](https://image-1255652541.file.myqcloud.com/uPic/19--cdp-do-custom-right-button.png)

<br/>

### Native Input Pickers

- **Priority**: High
- **Support**: Indirect

Most HTML form controls work fine, except a handful of inputs that delegate to OS-native widgets (like default `<select>` dropdowns or date pickers) — CDP screenshots can't see those popups at all.

In testing, these four native pickers don't show up in CDP screenshots:

| Select | Date | Time | Color |
| :---: | :---: | :---: | :---: |
| ![select](https://image-1255652541.file.myqcloud.com/uPic/20-cdp-do-select.png) | ![date](https://image-1255652541.file.myqcloud.com/uPic/21-cdp-do-date.png) | ![time](https://image-1255652541.file.myqcloud.com/uPic/22-cdp-do-time.png) | ![23-cdp-do-link-color](https://image-1255652541.file.myqcloud.com/uPic/23-cdp-do-link-color.png) |

There's a decent workaround, though: inject JS to swap out native pickers for DOM-rendered equivalents so they show up in screenshots. Here's what a DOM-replaced `<select>` picker looks like:

![select-dom](https://image-1255652541.file.myqcloud.com/uPic/24-cdp-do-select-dom.png)

<br/>

### File Upload & Download

- **Priority**: High
- **Support**: Direct
- **pptr API**: [ElementHandle.uploadFile()](https://pptr.dev/api/puppeteer.elementhandle.uploadfile), [FileChooser class](https://pptr.dev/api/puppeteer.filechooser), [DownloadBehavior](https://pptr.dev/api/puppeteer.downloadbehavior)

Puppeteer handles file uploads well through `uploadFile` and `FileChooser`.

For downloads, Puppeteer doesn't expose a high-level API beyond `DownloadBehavior` (to set download policy and target directory). Still, CDP gives you four APIs — [Browser.setDownloadBehavior](https://chromedevtools.github.io/devtools-protocol/tot/Browser/#method-setDownloadBehavior), [Browser.downloadProgress](https://chromedevtools.github.io/devtools-protocol/tot/Browser/#event-downloadProgress), [Browser.downloadWillBegin](https://chromedevtools.github.io/devtools-protocol/tot/Browser/#event-downloadWillBegin), and [Browser.cancelDownload](https://chromedevtools.github.io/devtools-protocol/tot/Browser/#method-cancelDownload) — that you can wire together for full download tracking.

Just make sure the target download directory actually has write permissions, or downloads will fail silently.

<br/>

### Print

- **Priority**: Medium
- **Support**: Direct
- **pptr API**: [Page.pdf()](https://pptr.dev/api/puppeteer.page.pdf)

Built right in — just call it directly.

<br/>

### Other Page-Level Features

- **Priority**: Low
- **Support**: Not Supported

Chrome also has a few minor convenience features that rarely matter for Browser-Use and aren't supported by CDP anyway — listing them here for completeness:

- Bookmarks
- Built-in translate
- Find in page
- QR code sharing
- etc.

| Bookmarks | Translate |
| :---: | :---: |
| ![mark](https://image-1255652541.file.myqcloud.com/uPic/25-cdp-do-mark.png) | ![trans](https://image-1255652541.file.myqcloud.com/uPic/26-cdp-do-trans.png) |
| | |
| **Search** | **QR Code** |
| ![search](https://image-1255652541.file.myqcloud.com/uPic/27-cdp-do-search.png) | ![qrcode](https://image-1255652541.file.myqcloud.com/uPic/28-cdp-do-qrcode.png) |

## Wrap-Up

CDP definitely has clear boundaries, yet it already covers ~95% of real-world workflows. Polishing those core capabilities well is what actually gets the most out of the model.
