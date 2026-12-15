---
slug: get-base64-image-meta-info
title: "⚡️ [Performance] How to Read Base64 Image Metadata Without Decoding the Whole Thing"
authors: skychx
description: How to efficiently extract MIME type and dimensions from base64-encoded images
tags: [Web Performance, image]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage name="get-base64-image-meta-info-hero-image.jpg" w={1920} h={773} />

Hey everyone — it's been over a year since my last post. My SEO ranking has probably tanked by now, so who knows how many people will even see this.

Back in May last year, an org change at work shifted me from web performance over to AI. Because of NDAs I couldn't really talk about what I was working on, which is why the blog went quiet for so long. This year my focus shifted again, mostly onto GUI Agents.

It's only been a year, yet software engineering feels like a completely different world. With Cursor, Claude Code, and the like, pretty much everyone has moved on from hand-typing every line of code (never mind whether the output is always right — you can't deny it's fast). Plenty of teams aren't even satisfied with off-the-shelf coding tools anymore and are building their own internal agents to speed up both product and engineering. Working closely with foundation model teams lately has made this shift feel even more real — I'll write more about that when I get the chance.

<br />

{/* truncate */}

Small talk aside, today's topic is a pretty simple technical trick.

Ever since multimodal LLMs took off, passing images to models has become a staple in every agent stack. For security reasons, some early model APIs only accepted base64-encoded images, turning HTTP POST bodies into massive walls of text.

Then in 2024, Computer-Use and Browser-Use came along. Those agents take screenshots constantly and send them to the model to decide the next action in the loop. Most of those screenshots are passed around as base64 strings, and the agent often needs basic metadata — format, width, height — before doing anything else with them.


## The Usual Approach

If your agent is written in JS/TS, the default move is to decode the entire base64 string into a binary buffer and hand it to an image library like [jimp](https://jimp-dev.github.io/jimp/) or [sharp](https://sharp.pixelplumbing.com/) to read the metadata (if you just ask Claude Code to write it, that's basically what it'll give you too):

```typescript
// Jimp
import { Jimp } from "jimp";

const buffer = Buffer.from(base64Data, 'base64');
const image = await Jimp.fromBuffer(buffer);

console.log(image.mime, image.width, image.height)

// sharp
import sharp from "sharp";

const buffer = Buffer.from(base64Data, 'base64');
const metadata = await sharp(imageBuffer).metadata();

console.log(metadata.format, metadata.width, metadata.height)
```

In terms of **output**, this works fine. In terms of **performance and overhead**, it has two obvious downsides:

- Pulling in a full-blown image library like `jimp` bloats your bundle just to read three fields — total overkill.
- Decoding the entire image to binary wastes memory. A 4MB base64 string turns into a 3MB buffer, and if the library decodes it into an uncompressed bitmap internally, memory can spike by tens of megabytes depending on resolution and bit depth.

<br />


## Doing It Faster

All we actually need from a raw base64 image is `mime`, `width`, and `height`. Every image format has a strict RFC spec so decoders across platforms can agree on how to read it, and all that metadata lives right at the front in the binary **header chunk**. So we only need to find the right byte offsets and read those few bytes.

<br />


### How It Works

To make this concrete, let's look at the binary layout of a standard PNG file:

<p>
<img src="https://image-1255652541.file.myqcloud.com/uPic/corkami-pics-png.png" alt="corkami-pics-png" width="80%" />
</p>

A PNG file has four main parts:

- **signature**: the PNG magic number, always `\x89PNG\r\n^Z\n`. Decoders check these first 8 bytes to identify the file type immediately.
- **IHDR**: the image header chunk, which holds metadata like width, height, and bit depth.
- **IDAT**: the actual image pixel data (we don't need this here).
- **IEND**: the trailer chunk marking the end of the PNG. You can actually tack arbitrary data onto the end after `IEND` (if you're curious, see [Hot Update & Steganography](https://supercodepower.com/how-to-hide-bundle#11-%E9%9A%90%E5%86%99%E6%9C%AF%E5%BD%93%E4%BB%A3%E7%89%B9%E6%B4%9B%E4%BC%8A%E6%9C%A8%E9%A9%AC)).


<br />

So for a PNG:

- Reading the first 8 bytes is enough to identify the MIME type.
- Reading bytes 16–19 and 20–23 (i.e. `10+4` and `14+4` from the chunk start) gives you width and height.

That means **no matter how huge a PNG is, you only need the first 24 bytes to get its MIME type, width, and height**. Other formats work the same way.

<br />

Here are binary layout references for the other common formats:

| Format | Binary Layout Reference                                     |
| ------ | ----------------------------------------------------------- |
| PNG    | https://github.com/corkami/pics/blob/master/binary/PNG.png  |
| JPEG   | https://github.com/corkami/pics/blob/master/binary/JPG.png  |
| GIF    | https://github.com/corkami/pics/blob/master/binary/GIF.png  |
| BMP    | https://github.com/corkami/pics/blob/master/binary/bmp3.png |
| WEBP   | https://datatracker.ietf.org/doc/rfc9649/                   |

<br />


### Detecting the Image Type

As mentioned above, the **Magic Number** tells us the MIME type.

One gotcha: base64 images often come with a Data URI prefix like `data:image/png;base64,iVBOR...`, and you can't always trust the MIME type in that prefix. For example, the image below claims to be a PNG in its header, when it's actually a WebP (browsers still render it fine because they sniff the magic number):

<p>
<img src="https://image-1255652541.file.myqcloud.com/uPic/webp-fake-png.png" alt="webp-fake-png" width="100%" />
</p>

<br />

Because the magic number bytes are fixed, their base64-encoded prefix is fixed too. Matching just the first 8 base64 characters (the first 6 bytes) is enough to identify the format:

```typescript
const IMAGE_TYPE_MAP = new Map<string, ImageType>([
  ['/9j/',  'jpeg'], // JPEG: FF D8 FF
  ['iVBORw', 'png'], // PNG:  89 50 4E 47
  ['UklGR', 'webp'], // WebP: 52 49 46 46
  ['R0lGOD', 'gif'], // GIF:  47 49 46 38
  ['Qk',     'bmp'], // BMP:  42 4D
]);

// use
const prefix = base64Image.substring(0, 8);
for (const [signature, type] of IMAGE_TYPE_MAP) {
  if (prefix.startsWith(signature)) {
    return type;
  }
}
```

<br />


### Reading Width and Height

Dimensions are a tiny bit more work because, unlike magic numbers, every format puts them at a slightly different offset. Still, the pattern is the same — they almost always sit within the first ~32 bytes. We just slice the first `n` characters of the base64 string, decode that tiny slice to binary, and read the bytes we care about. The memory overhead is negligible compared to decoding the whole image.

Taking PNG again: per the [PNG RFC](https://datatracker.ietf.org/doc/html/rfc2083), integers are stored in **big-endian** (network byte order), and width and height are **4 bytes** each. Width lives at `bytes[16]`, `bytes[17]`, `bytes[18]`, `bytes[19]`.

<p>
<img src="https://image-1255652541.file.myqcloud.com/uPic/corkami-pics-png-header-chunk.png" alt="corkami-pics-png-header-chunk" width="100%" />
</p>

> All integers that require more than one byte must be in **network byte order**
>
> Width and height give the image dimensions in pixels. They are **4-byte integers**. Zero is an invalid value. The maximum for each is **(2^31)-1** in order to accommodate languages that have difficulty with unsigned 4-byte values.

<br />

Say the width is `1920` (`0x00000780` in hex, or `00000000 00000000 00000111 10000000` in 32-bit binary). In the PNG header it's laid out as:

- `bytes[16]` = `0x00` (`00000000`)
- `bytes[17]` = `0x00` (`00000000`)
- `bytes[18]` = `0x07` (`00000111`)
- `bytes[19]` = `0x80` (`10000000`)

<br />

To pack those four separate bytes back into a 32-bit big-endian integer, we left-shift each byte into position:

| Byte      | Raw (8-bit) | Shift    | Shifted (32-bit)                    |
| --------- | ----------- | -------- | ----------------------------------- |
| bytes[16] | 00000000    | \<\< 24  | 00000000 00000000 00000000 00000000 |
| bytes[17] | 00000000    | \<\< 16  | 00000000 00000000 00000000 00000000 |
| bytes[18] | 00000111    | \<\< 8   | 00000000 00000000 00000111 00000000 |
| bytes[19] | 10000000    | no shift | 00000000 00000000 00000000 10000000 |

<br />

Then combine them with bitwise OR:

```typescript
  00000000 00000000 00000000 00000000  (bytes[16])
| 00000000 00000000 00000000 00000000  (bytes[17])
| 00000000 00000000 00000111 00000000  (bytes[18])
| 00000000 00000000 00000000 10000000  (bytes[19])
-----------------------------------------
= 00000000 00000000 00000111 10000000  (final result)
```

<br />

In actual code, it's just a few lines:

```typescript
export function parsePngDimensions(bytes: Uint8Array): ImageDimensions {
  // PNG dimensions are at bytes 16-23 (big-endian)
  const width =  (bytes[16] << 24) | (bytes[17] << 16) | (bytes[18] << 8) | bytes[19];
  const height = (bytes[20] << 24) | (bytes[21] << 16) | (bytes[22] << 8) | bytes[23];
  return { width, height };
}

// use
const header = base64image.substring(0, 48);
const binaryHeader = new Uint8Array(Buffer.from(header, 'base64'));
const { width, height } = parsePngDimensions(binaryHeader);
```

Using the same idea — just watching endianness and byte offsets — you can parse every other image format too. For that tedious part, handing the pattern above plus the relevant RFC links to Claude Code or Cursor will get you the parsers for the remaining formats pretty quickly.

Of course, generated code can have subtle bugs, so you still have to review it carefully and write solid unit tests. That part actually takes the most time — because AI still can't take the blame when production breaks.

<br />


## Wrap-Up

With this approach, reading image metadata from a base64 string keeps **memory overhead down to a few dozen bytes** instead of decoding megabytes of image data.
