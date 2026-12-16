---
name: syndicate-blog
description: >-
  Convert Docusaurus blog posts (.md/.mdx) in this repository into ready-to-paste
  WeChat Official Account (微信公众号) and Zhihu (知乎) rich-text HTML using the
  repo's built-in `syndicate` pipeline. Use this skill whenever the user asks to
  export, convert, syndicate, or prepare a blog post for Weixin/WeChat, Zhihu,
  or multi-platform publishing.
---

# Syndicate Blog (WeChat & Zhihu)

Use this repository's built-in `syndicate` CLI (`syndicate/cli.js`) to convert any Docusaurus blog post under `blog/` into ready-to-paste rich-text HTML for **WeChat Official Account (微信公众号)** and **Zhihu (知乎)**.

Detailed implementation docs and COS configuration live in [syndicate/README.md](../../../syndicate/README.md).

## Workflow

> **Run directly**: Do not read the underlying `syndicate/` scripts before running — just invoke the CLI commands below, and only inspect source files when debugging or modifying `syndicate/` itself.

1. **Identify the target post and platform(s)**:
   - Default to `--target all` when the user asks for both WeChat and Zhihu or "all platforms" ("全平台发布").
   - Use `--target wx` for WeChat only, or `--target zhihu` for Zhihu only.
   - If the post uses interactive React components (`.mdx`) that need headless Chrome capture, check whether `build/` is up to date; run `pnpm build` first if components were newly added or edited.

2. **Run the conversion command from the repo root**:
   ```bash
   # Both WeChat + Zhihu (default output: syndicate/output/<slug>-wx.html & <slug>-zhihu.html)
   pnpm syndicate:all <path/to/post.md>

   # WeChat only (add --copy on macOS to copy rich text straight to clipboard)
   pnpm syndicate:wx <path/to/post.md> [--copy]

   # Zhihu only (add --copy on macOS to copy rich text straight to clipboard)
   pnpm syndicate:zhihu <path/to/post.md> [--copy]
   ```

3. **Apply optional flags only when requested**:
   - `--copy`: Write rich-text HTML directly to the macOS clipboard (use with single target `wx` or `zhihu`).
   - `--no-hero` / `--with-hero`: Exclude `<HeroImage />` in WeChat, or explicitly include it in Zhihu (Zhihu skips it by default).
   - `--all-footnotes`: Also convert `mp.weixin.qq.com` links into bottom footnotes in WeChat mode (by default, WeChat internal links are kept as clickable `<a>` links).
   - `--no-capture` / `--no-svg-capture`: Skip headless Chrome 2x screenshots for interactive components or `.svg` assets.
   - `--no-compress` / `--no-upload` / `--refresh-cache`: Control TinyPNG compression, Tencent COS upload, and local SHA-256 media cache (`syndicate/.cache/media-cache.json`).
   - `--fragment` / `-o <path>`: Output raw HTML fragment without the browser preview wrapper, or customize output path.

4. **Verify & report**:
   - Confirm exit code `0` and check the CLI summary (output file paths, image count, footnote count, any media capture/upload warnings).
   - Provide clickable links to the generated HTML files under `syndicate/output/`.
   - Remind the user of two practical publishing checks when relevant:
     - Relative `/img/...` paths are rewritten to `https://supercodepower.com/img/...`, so the blog must be deployed online before pasting into WeChat/Zhihu for platform image fetching to succeed.
     - Embedded `<iframe>` videos (e.g. YouTube) are automatically downgraded to footnotes (WeChat) or link callouts (Zhihu).

## Batch Verification

When modifying `syndicate/` itself, validate against all blog posts with:

```bash
pnpm test:syndicate
```
