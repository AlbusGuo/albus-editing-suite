# Editing Suite

English | [简体中文](README.md)

Editing Suite is an Obsidian plugin that improves the writing experience while keeping Markdown files portable. It provides editor typography, table, link, math, code, divider, and supplemental syntax features.

*Make editing and reading feel like the same page.*

## Core features

### Editor basics

- Adjust the document width with a slider
- Use commands to increase, decrease, or reset the document width, with optional user-assigned hotkeys
- Collapse heading hash markers in Live Preview and reveal them at the heading start
- Fold trailing or directly attached `^id` block IDs until their owning block is selected
- Show a focus indicator for the active line, heading level, and nested list level
- Use `Edit and reading mode alignment (Experimental)` to align common block spacing and positions while retaining Obsidian's native markers and caret behavior for standard lists

### Per-note fonts

Use the `font` or `字体` property to select a font for the current note:

```yaml
---
font: Microsoft YaHei
---
```

The Chinese property name is supported as an alias:

```yaml
---
字体: SimSun
---
```

The property value input can search installed system fonts and preview each suggestion. The font applies only to the current note in both editing and reading modes. If both properties are present, `font` takes precedence.

### Tables

- Control full-width and centered tables independently
- Choose between the default, minimal, and three-line styles
- Enable column resizing to drag boundaries in Live Preview. Drag the right edge of a non-full-width table to change its total width.
- Resizing writes only the separator row. Each dash in the separator represents 8 pixels, scaled proportionally in full-width mode. Formatting the separator in another editor changes the saved widths.
- Enable cell merging to merge a rectangular selection from the context menu. Click a merged cell to edit it. Tab and Shift+Tab move between visible cells. Inserting or deleting rows and columns inside a merge adjusts its span. Splitting distributes the current lines using the original cell line counts, with extra lines in the last originally populated cell. Resizing and merging are independently disabled by default.

### Links

- Keep Obsidian's default link style
- Optionally use the red outline style
- Choose the frameless note embed style to hide the embed title and border
- Apply the selected style in both editing and reading modes

### Math

- Adjust vertical margins around display math
- Allow wide display math to scroll horizontally
- Normalize spacing around equations containing `\tag`

### Code

- Refine inline code styling
- Copy inline code by clicking it in Reading View and show copy feedback
- Add a title bar, language name, and language icon to code blocks
- Support line numbers, long-line wrapping, and the native copy button
- Keep the code block structure consistent between editing and reading modes

### Dividers

- Keep Obsidian's default divider
- Optionally use the diamond gradient style
- Trigger hover feedback from the entire divider

## Supplemental syntax

### Colored text

Colored text uses bold syntax with a circular Emoji marker:

```md
**🟡Yellow text**
**🟢Green text**
**🔴Red text**
**🟠Orange text**
**🟣Purple text**
**🔵Blue text**
```

Only the text color is retained by default. Enable `Keep bold` to preserve the bold weight as well. Ordinary bold text is unaffected.

### Colorful highlights

The six highlight commands write Obsidian’s native color highlight syntax.

```md
==🟡Yellow highlight==
==🟢Green highlight==
==🔴Red highlight==
==🟠Orange highlight==
==🟣Purple highlight==
==🔵Blue highlight==
```

Toggle the six commands in **Extensions → 高亮上色命令**. The plugin palette applies in both views. Obsidian provides the interactive color swatch in Live Preview.

### Cloze

The black circular Emoji distinguishes cloze content from colorful highlights:

```md
==⚫Hidden answer==
```

Cloze content is concealed by default and can be revealed through pointer, keyboard, or editing interactions.

### Negative headings

Use Discord-style `-# ` syntax for compact, muted headings:

```md
-# Negative heading
-# Supports **bold**, *italic*, links, and $E=mc^2$
- -# Negative heading in a list
> -# Negative heading in a quote
\-# Escaped as ordinary text
```

### Sidenotes

Use the following syntax to place a note beside the main text:

```md
Main text{{📝This is a sidenote}}
```

Spaces and tabs are allowed inside the delimiters, for example
`{{📝 This is a sidenote }}`.

- Numbered automatically in document order
- Anchored to the corresponding text and moved down when notes overlap
- Configurable for the left or right side
- Presented in a popover when horizontal space is insufficient
- Supports Markdown, math, and image rendering
- Uses Obsidian's native formatting-token color for `{{📝` and `}}` while editing source
- Converted to footnotes when printing or exporting to PDF
- Nested sidenotes are not supported

### Custom ordered lists

Add a marker directive to the first item of an ordinary Markdown ordered list:

```md
1. {a)} First item
2. Second item
3. Third item

1. {I.} First item
2. Second item

1. {Article 3} First item
2. Second item
```

Numeric, Chinese numeral, circled number from 1 through 50, upper- and lowercase alphabetic, upper- and lowercase Roman, and custom prefix or suffix formats are supported. The underlying document remains an Obsidian ordered list, preserving native indentation, folding, and list interactions.

The `Ordered list - ...` commands create common native, parenthesized, circled, bracketed, Chinese, alphabetic, and Roman marker styles. Running a command inside an existing list converts that list, while running it on plain text or a selection creates an Obsidian ordered list with the selected marker style.

Append `-` after the marker directive to remove the visual spacing between the list and adjacent content. This works in the main document, quotes, Callouts, and nested lists, independently of experimental mode alignment:

```md
> [!note]
> Callout content
>
> 1. {(1)}- First item
> 2. Second item
```

### Special characters

When `Q. E. D.` is enabled, an isolated `█` is placed at the inline end of its line in Live Preview and Reading view. When its source line becomes the focus indicator's active line, the original `█` position is restored for editing or deletion.

## Settings

The settings interface contains two pages:

- `Editor`: Document width, per-note fonts, heading markers, focus indicator, mode alignment, tables, links, math, code, and dividers
- `Extensions`: Colored text, colorful highlights, cloze, negative headings, sidenotes, and custom lists

Feature toggles and style options apply immediately after they are saved.

## Installation

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css`
2. Create `<Vault>/.obsidian/plugins/albus-editing-suite/`
3. Place the three files in that directory
4. Reload Obsidian
5. Enable Editing Suite under `Settings -> Community plugins`

When upgrading, replace the three release files and keep `data.json` to preserve your settings.

### Build from source

```bash
npm install
npm run lint
npm run build
```

The production build generates `main.js`, `manifest.json`, and `styles.css` in `dist/`.

## Compatibility and privacy

- Requires Obsidian `1.14.0` or later
- Uses local APIs provided by Obsidian and CodeMirror
- Contains no telemetry, analytics, advertisements, or remote services
- Does not send note contents, file names, or settings to external servers
- `Edit and reading mode alignment` is experimental and may be affected by complex themes or other typography plugins

## Acknowledgments and licenses

- The README information structure is inspired by [Home Tab Plus](https://github.com/Moyf/home-tab-plus) by [Moyf](https://github.com/Moyf)
- The negative heading feature is based on and modified from [Negative Heading](https://github.com/cyne-wulf/obsidian-negative-heading) by Ashan Devine / [cyne-wulf](https://github.com/cyne-wulf), licensed under `GPL-3.0-or-later`
- The colorful highlight feature is inspired by and modified from [Colorful Highlights](https://github.com/Moyf/colorful-highlights) by [Moyf](https://github.com/Moyf), licensed under the MIT License

This project is distributed under `AGPL-3.0-or-later`. Third-party copyright and license notices are available in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). See [LICENSE](LICENSE) for the complete project license.

## Development

The project uses TypeScript and esbuild. Feature modules live under `src/`, while `src/main.ts` is limited to lifecycle and feature registration. Run the following commands before submitting a change:

```bash
npm run lint
npm run build
```
