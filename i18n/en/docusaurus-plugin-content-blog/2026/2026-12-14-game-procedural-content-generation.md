---
slug: game-procedural-content-generation
title: "🪩 The PCG Techniques Behind Those \"Falling-Out-of-My-Chair\" AI Game Demos"
authors: skychx
description: A breakdown of the PCG techniques behind one-shot AI 3D game demos — 80% human-written, with AI helping on diagrams and research.
tags: [Graphics]
---

import { HeroImage } from '@site/src/components/heroImage';

<HeroImage src="/img/game_pcg/hero.jpg" alt="Saltline and Abyssal Garden split hero banner" w={1600} h={640} />

Ever since GPT Astra 6.3 dropped, every social feed has been flooded with "**falling-out-of-my-chair**" demo videos — way more hype than when Claude Fable 5.2 came out a month ago.

Besides Astra 6.3 genuinely making a huge leap in 3D capability, I think another big reason is that subscribing to `OpenAI` is way less of a hassle than `Anthropic`, which definitely helped fuel the flood of "I'm literally on the floor" clips. Honestly, I'd recommend those folks invest in a decent chair first — spending all day slumped on the floor can't be good for your backside.

I actually drafted most of this post about a month ago, back when I was dissecting a few one-shot game demos built with Fable 5.2. Luckily, the Astra 6.3 generation of game demos mostly improved in fidelity and detail, while the underlying techniques haven't really changed much. So this breakdown of last month's examples should still hold up.

{/* truncate */}

<br />

## Two Examples

Let's start by putting the two examples on the table. Both run right in the browser — open the URL or download a single HTML file and you can play immediately:

| [Saltline](https://claude.ai/artifact/BGY1SztrAYcJQHSsnHHGmp) | [Abyssal Garden](https://noniv.github.io/abyssal-garden/) |
| -------- | -------------- |
| ![Saltline](/img/game_pcg/saltline_hero.jpg) | ![Abyssal Garden](/img/game_pcg/abyssal_garden_hero.jpg) |
| A 3D FPS built by an Anthropic employee | A 3D underwater garden generated purely in code |

<br />

Most people have probably seen Saltline already — it made the rounds in every WeChat group back then. Abyssal Garden is here simply because I thought it looked gorgeous. To dig into both demos, I had Codex whip up a [Game Tech Analyzer](https://game-tech-analyzer.supercodepower.com/) that lets you inspect their models, textures, lighting, and audio piece by piece. Feel free to jump over and poke around if you're curious.

![Game Tech Analyzer](/img/game_pcg/game_tech_analyzer.jpg)

<br />

## Breaking Down the PCG

Quick primer on **PCG (Procedural Content Generation)**: the basic idea is to replace hand-crafted assets with algorithms and math rules, using parameters to compute terrain, textures, models, and other game content on the fly. It's a pretty mature field and widely used in game development. Both of these demos lean heavily on PCG to generate tons of assets at runtime, which is how they pack rich visuals and interactivity into such tiny file sizes.

<br />

### Why Are the Files So Tiny?

Anyone trying Saltline for the first time has the same reaction: how on earth is a game that looks this good only 1.4 MB? The lighting, modeling, and rendering all feel surprisingly polished.

At first I assumed it was pulling a bunch of assets from a CDN, but after digging in, I realized I'd underestimated it — almost every asset is generated in real time. The only external dependency, Three.js, is inlined straight into the HTML (around 500 KB). And the other example, Abyssal Garden, is just 97 KB total; every model, texture, and piece of terrain inside is procedurally generated.

| Saltline | Abyssal Garden |
| -------- | -------------- |
| ![Saltline size breakdown](/img/game_pcg/saltline_size.png) | ![Abyssal Garden size breakdown](/img/game_pcg/abyssal_garden_size.png) |
| Actual game code is only ~600 KB | Zero third-party dependencies, 97 KB total |

The reason PCG keeps file sizes this small is actually dead simple at its core.

Take a 3D sphere. Mathematically, you only need a single line: $x^2 + y^2 + z^2 = 1$, which is about one line of code too. Export that same unit sphere to an `.obj` file, though, and depending on the mesh resolution, it quickly bloats from a few bytes to kilobytes.

Of course, a GPU can't just render raw math equations directly, so before rendering, the app has to "decompress" all that procedural code in memory into formats the GPU actually understands. That's also why these "look how tiny this game is" demos usually have a warm-up pause before starting and can make your laptop run pretty hot — they've just shifted build-time work to runtime.

In Saltline, for instance, the code that generates its 24 texture sets is only a dozen or so kilobytes on disk, yet the resulting textures still take up 111.6 MB in VRAM. No matter how impressive AI gets, it still has to obey the laws of physics.

-----------

Now that we know why the files are so small, let's look at the actual PCG techniques under the hood.

<br />

### Noise

To me, **noise** is the coolest tool in the whole PCG toolbox. All you need is a pseudorandom number generator plus some perturbation and layering, and different sampling tricks can give you endless visual material.

Noise here has nothing to do with audio — at its core, it's a **smooth, deterministic pseudorandom function**. Think of it as a pure function: pass in a spatial coordinate `(x, y)` and it reliably returns a number, while neighboring coordinates produce smoothly varying values.

That combination of **random at the macro scale, continuous at the micro scale** closely mimics all sorts of natural phenomena. Map those output numbers to physical properties like height, density, or color, and you can conjure up all kinds of organic textures with pure math.

![Noise visualization: from white noise to terrain height](/img/game_pcg/noise_steps.jpg)

<br />

Because it's just a pure function, you can easily stack multiple octaves of noise together to layer in fine detail — formally known as **fBm (Fractal Brownian Motion)**. Visually, it looks like this:

![fBm multi-octave noise layering](/img/game_pcg/noise_fbm.jpg)

<br />

Enough theory — let's look at a real example from the games. Below is a small breakdown from Abyssal Garden where I had AI lay out every math step, showing clearly how raw noise gets transformed into ridges and cracks on rock surfaces:

![Abyssal Garden rock detail: ridge and crack generation steps](/img/game_pcg/noise_ridge_crack.jpg)

<br />

### Voronoi

Next up after noise is **Voronoi**. The word looks unfamiliar because it's a Russian surname — obviously named after its inventor.

Voronoi diagrams are super neat too. From a CS perspective, a 2D Voronoi diagram is basically just **nearest-neighbor partitioning**:

![Voronoi diagram principle](/img/game_pcg/voronoi_cells_intro.png)

- Scatter $n$ random seed points across a 2D plane.
- For every pixel on the plane, compute its distance to all $n$ points; whichever point is closest owns that pixel, so color it accordingly.
- Inevitably, some pixels sit equally close to two seed points — those form the cell borders.

<br />

With the theory out of the way, let's see how it's used in practice. Take the concrete cracks below: start with standard Voronoi borders, warp them a bit, add some masking, and suddenly you've got something that looks remarkably close to cracked concrete in the real world:

![Concrete cracks: warped Voronoi borders](/img/game_pcg/voronoi_concrete_cracks.jpg)

<br />

In practice, noise and Voronoi almost always work together. The rusted sheet metal on Saltline's shipping containers is a combo of the two — slap color onto the masks and it's surprisingly convincing:

| Generating the rust mask | Coloring the rust layers |
| -------- | -------------- |
| ![Generating the rust mask](/img/game_pcg/saltline_texture_rust_damage.png) | ![Coloring the rust layers](/img/game_pcg/saltline_texture_rust_layers.jpg) |

<br />

Most of the other textures in Saltline follow the exact same playbook. A few hundred lines of code produce the entire set below — hard not to appreciate how much heavy lifting math can do:

| Generated textures | Textures in-game |
| -------- | -------------- |
| ![Saltline procedural texture gallery](/img/game_pcg/saltline_texture_gallery.jpg) | ![Saltline textures in-game](/img/game_pcg/saltline_texture_in_game.jpg) |

<br />

### Fractals

**Fractals** are probably the easiest section in this post to grasp. Anyone who has learned recursion has seen them at some point, because **a fractal is just recursion in geometric space**. Plenty of things in nature map naturally to fractal structures — tree branches, cauliflower, anything that keeps splitting into smaller copies of itself.

![2D recursive tree: fractal depth demo](/img/game_pcg/fractal_tree2d_depth.png)

<br />

In Abyssal Garden, fractals are mainly used to grow the coral trees:

![Abyssal Garden coral tree fractal recursion depth](/img/game_pcg/fractal_coral_depth.jpg)

<br />

Beyond straightforward branching shapes like these, fractals can also pair up with noise to generate coastlines, bumpy terrain, and more — neither demo had a direct example of that, so I'll skip it here.

<br />

### SDF

**SDF (Signed Distance Field)** actually only shows up once across both demos, but I think it's cool enough that I'm sneaking it in anyway.

Normally when you build a 3D model, you place a bunch of vertices, connect them into triangles, and end up with a mesh. SDF takes a much more mathematical route: it doesn't store any vertices at all. Instead, it gives you a **math function**. Feed in any point's coordinates in space, and the function returns how far that point is from the object's surface — positive if you're outside, negative if you're inside, and 0 right on the surface.

Take the simplest example: a circle of radius 0.8. By definition, you pass in a point `(x, y)` and get a number back. Pass in the center of the circle and you'll get `-0.8` — the minus sign tells you you're inside, and `0.8` is your distance to the edge.

![Three uses of a distance field: sign, magnitude, and direction](/img/game_pcg/sdf_circle_grid.jpg)

Using the exact same idea, you can build a whole library of 2D primitives purely with math:

![2D SDF primitives gallery](/img/game_pcg/sdf_primitives_2d.jpg)

<br />

Move SDF from 2D into 3D — just one extra dimension — and you can already generate some pretty decent 3D shapes:

![From 2D to 3D: extrude and revolve](/img/game_pcg/sdf_extrude_revolve.jpg)

<br />

Once you've got 1+1 down, it's time for the "now draw the rest of the owl" moment. Here's a showcase using SDF + raymarching that starts from a few basic primitives and sculpts a little girl and an entire snowy scene step by step.

You can check out the full shader code over on [Shadertoy](https://www.shadertoy.com/view/WsSBzh).

<iframe
  width="560"
  height="315"
  src="https://www.youtube.com/embed/8--5LwHRhjk?si=V-ZxtmXo9qJSpaAH&amp;start=7"
  title="YouTube video player"
  frameborder="0"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" 
  referrerpolicy="strict-origin-when-cross-origin"
  style={{
    margin: "0 auto",
    display: "block",
    width: "100%",
    maxWidth: "640px",
    height: "auto",
    aspectRatio: "16 / 9",
  }}
  allowfullscreen>
</iframe>

<br />

### Procedural Modeling

Modeling is worth spending a bit more time on. One of Astra 6.3's most impressive party tricks is driving Blender to build high-detail 3D models. Controlling an external DCC tool like that is a very different game from what these two demos are doing.

Driving Blender is closer to sculpting — the resulting meshes are still pretty heavy. If you stuffed those model files into a single HTML game, there's no way you'd keep the bundle size small. So both of these demos stick to the same philosophy as before: build models by assembling simple geometric primitives that are cheap to express in code.

<br />

Look closely at the robotic dogs and drones chasing you around in Saltline. Zoom in on the wireframes and they're basically boxes, cylinders, and spheres bolted together — super easy to describe in code and ideal for generating straight in memory:

![Robotic dog procedural modeling wireframe breakdown](/img/game_pcg/modeling_dog_wireframe.jpg)

If you're curious, I'd recommend opening the [Game Tech Analyzer](https://game-tech-analyzer.supercodepower.com/) I vibe-coded — you can inspect every model's geometry up close:

![Inspecting drone wireframe details in Game Tech Analyzer](/img/game_pcg/modeling_drone_analyzer.jpg)

<br />

Beyond stacking simple primitives, you can also combine them with noise — take a standard 3D sphere, displace and squash it, and you've got a rock:

![Four-step procedural rock generation](/img/game_pcg/modeling_rock_steps.jpg)

<br />

And you can push it even further. Abyssal Garden has 1.34 million kelp blades — if every single blade were a real 3D mesh, the browser would choke immediately. In extreme cases like that, there's no stored 3D model at all; a vertex shader computes every blade **on the fly** from state parameters (position, length, orientation, etc.):

| Blade generation | Full kelp plant |
| -------- | -------------- |
| ![Kelp blade vertex shader generation](/img/game_pcg/modeling_kelp_leaf.jpg) | ![22-meter kelp plant generation](/img/game_pcg/modeling_kelp_plant.jpg) |

<br />

Mix and match all of these techniques together, and you end up with two genuinely striking game worlds:

| Saltline | Abyssal Garden |
| -------- | -------------- |
| ![Saltline harbor level overview](/img/game_pcg/modeling_saltline_world.jpg) | ![Abyssal Garden underwater kelp forest](/img/game_pcg/modeling_abyssal_world.jpg) |

<br />

### Sound Synthesis

Audio is a huge part of making a game feel alive. Neither demo bundles any external audio files — every sound is synthesized in real time with code. Because synthesized waveforms tend to be smooth, a single raw synth sound usually comes off sounding cheap compared to real-world audio. The trick is layering multiple synthesized components together.

Take the rifle shot in Saltline — it's actually 5 separate audio layers stacked on top of each other:

![Saltline gunshot spectrogram and 5-layer waveform breakdown](/img/game_pcg/audio_saltline_gunshot.jpg)

At the top is the final spectrogram (time on the x-axis, pitch on the y-axis, brighter means louder), and below is what each layer does:

| Layer | How it's made | What you hear |
|---|---|---|
| Crack | 12–20 ms of noise, high-pass filtered above 2600 Hz, fast decay | The sharp initial snap |
| Thump | A sine wave sweeping from 160 Hz down to 45 Hz over 110 ms | The low-end punch you feel in your chest |
| Body | 300–2500 Hz noise plus a narrow resonance around 760 Hz | The main "body" of the shot |
| Air | Hiss above 4800 Hz trailing out for 160 ms | A sense of space |
| Bolt | Two bursts of fixed-frequency metallic resonance at 35 ms and 62 ms | The mechanical "clack" |

<br />

Most of the other sound effects work the same way: break a real sound into distinct physical pieces, synthesize each piece, and layer them back together.

<br />

## A Few Personal Thoughts

The stuff above is pretty dry, so I doubt many people made it all the way down here — might as well share a few thoughts I've been having lately.

In the long run (and by "long run" I mean at most a year), breakdown posts like this are going to matter less and less. As you can tell from the diagrams above, I leaned on AI to do a lot of the disassembly myself.

Compared to shipping a real game, everything I analyzed here is just surface-level minutiae. Most of these capabilities have long been wrapped up inside game engines, and whatever wasn't is already half-swallowed by AI. Give it another six months to a year — as long as the frontier labs think this area matters (whether for capability or for the stock price), their ceiling is only going to keep shooting up.

Anyone who has spent real time with this wave of SOTA models can't deny it: the human's share of the system is shrinking fast. Facing this Cthulhu-like behemoth, content creators making flashy demos to farm engagement and monetize traffic at least have a closed business loop. What I really don't get is regular folks who aren't even in the media business jumping in to post their own "jaw on the floor" clips — pulling barely any views while basking in self-induced awe and looking down on anyone who "missed the wave." That recurring monthly circus is getting pretty tiresome.

Given all that, I mostly do these breakdowns to scratch my own **curiosity**. Even if AI is basically a universal wishing machine now — able to whip up something decent whether I know the domain or not — stripping away the hype and figuring out what it actually called, what problem it solved, and how the pieces fit together feels a lot more worthwhile to me personally.


## References / Credits

- [Saltline](https://claude.ai/artifact/BGY1SztrAYcJQHSsnHHGmp)
- [Abyssal Garden](https://noniv.github.io/abyssal-garden/)
- Gemini Neon
- Claude Fable
- GPT Astra
