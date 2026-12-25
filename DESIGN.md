---
name: NauBrah
description: Worship service tools for a Bunong church, from the program to the projector
colors:
  canvas-mist: "#EDF2F7"
  panel-white: "#FFFFFF"
  sunken-slate: "#E4EBF2"
  hairline-slate: "#D3DCE7"
  control-slate: "#B5C2D1"
  ink: "#0B1730"
  slate-text: "#475569"
  muted-slate: "#5B6B80"
  obsidian-blue: "#3B82F6"
  obsidian-blue-deep: "#2563EB"
  obsidian-on-soft: "#1E40AF"
  song-blue: "#1D5FA8"
  reading-violet: "#6A3FA0"
  scripture-amber: "#B65A00"
  private-orange: "#C2410C"
  private-peach: "#FDE7D6"
  confirmed-green: "#126E35"
  danger-red: "#B42318"
  night-canvas: "#060912"
  night-panel: "#0B1120"
  night-sunken: "#121C33"
  night-line: "rgba(147, 197, 253, 0.24)"
  night-ink: "#F1F5F9"
  night-muted: "#8B98AD"
  night-blue: "#3B82F6"
  night-blue-text: "#60A5FA"
  print-burgundy: "#86151B"
  hymnal-paper: "#FBF9F4"
  hymnal-pine: "#1F5F4A"
  bible-paper: "#EFF4FB"
  bible-sage: "#2563EB"
typography:
  section:
    fontFamily: '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "1.15rem"
    fontWeight: 600
    lineHeight: 1.3
  title:
    fontFamily: '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "0.9rem"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "14.5px"
    fontWeight: 400
    lineHeight: 1.65
  control:
    fontFamily: '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.2
  field-phone:
    fontFamily: '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "16px"
    fontWeight: 400
  label:
    fontFamily: '"Source Sans 3", system-ui, -apple-system, "Segoe UI", sans-serif'
    fontSize: "12px"
    fontWeight: 400
  song:
    fontFamily: 'Alegreya, Georgia, "Times New Roman", serif'
    fontSize: "1.02rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  control: "6px"
  row: "8px"
  panel: "10px"
  card: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "12px"
  xl: "16px"
components:
  button-primary:
    backgroundColor: "{colors.obsidian-blue}"
    textColor: "{colors.panel-white}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "6px 14px"
    height: "32px"
  button-primary-hover:
    backgroundColor: "{colors.obsidian-blue-deep}"
  button-secondary:
    backgroundColor: "{colors.sunken-slate}"
    textColor: "{colors.ink}"
    typography: "{typography.control}"
    rounded: "{rounded.control}"
    padding: "6px 14px"
    height: "32px"
  field:
    backgroundColor: "{colors.sunken-slate}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "4px 10px"
    height: "32px"
  field-phone:
    typography: "{typography.field-phone}"
    height: "44px"
  panel:
    backgroundColor: "{colors.panel-white}"
    rounded: "{rounded.panel}"
    padding: "14px"
---

# Design System: NauBrah

<!-- Recorded from the code on 22 December 2026 by /impeccable document. The North Star, the colour names and the rule names are proposals and have not been confirmed by the owner. The values are measured. -->

## Overview

**Creative North Star: "The Sound Desk"**

NauBrah's team app is a desk of clearly labelled controls that a volunteer works from while the service is going on. The interface stays quiet so the slides, the songs and the scripture are the brightest things on the screen. Cool slate surfaces hold the work, thin lines separate it, and one Obsidian Blue marks the thing to press.

It is a working tool, so familiar patterns win: tabs across the top, fields with labels, lists that open an editor, a preview that matches the projector exactly. Light is the default and dark is complete, because the same pages are used in an office and in a dim room.

Every app shares the obsidian blue surfaces: the team app, Nau Mpro, the Bible reader, the Pastor page (with gold for its actions) and Home in dark mode (thatch and hanging Bunong letters over the obsidian gradient). Home in light mode is linen. The printed program is serif with burgundy headings and takes no blue. The app icons are one family: a mark in white, pale blue or gold on the obsidian gradient (#2A5BC4, #14306E, #0A1734, #060912).

**Key Characteristics:**
- Cool slate canvas, white panels, thin outlines
- One Obsidian Blue accent for actions and selection
- One control size per device
- Small, plain type with a 12px floor
- Slides shown exactly as the projector shows them

## Colors

Deep obsidian blue surfaces with cool slate text and a single Obsidian Blue accent (#3B82F6). Components use the CSS tokens in `app/src/index.css`, never raw values.

### Primary
- **Obsidian Blue** (#3B82F6, both modes): the main action, the current step and selection. Token `--accent`. White text on it passes contrast only at 600 weight; text-bearing fills use **Obsidian Blue Deep** (#2563EB) where a check fails.
- **Obsidian Blue Deep** (#2563EB): hover on Obsidian Blue fills. Token `--accent-hover`.
- **Obsidian Blue Text**: Obsidian Blue as text, icons and focus rings. Token `--accent-text`: #2563EB in light mode, #60A5FA in dark mode (both pass 4.5:1 on their canvas).

### Secondary
- **Private Orange** (#C2410C on #FDE7D6): "Only me" items. Tokens `--private*`.
- **Confirmed Green** (#126E35): saved, live and confirmed. Token `--ok`.
- **Danger Red** (#B42318): deleting and errors. Token `--danger`.
- **Source colours:** songs blue (#1D5FA8), readings violet (#6A3FA0), scripture amber (#B65A00), used only to tell kinds of item apart. Tokens `--recent-*`.

### Tertiary
- **Print Burgundy** (#86151B): headings and small accents in the printed program only.
- **Hymnal Pine** (#1F5F4A) on **Hymnal Paper** (#FBF9F4): Nau Mpro only, from `app/src/reader/reader.css`.
- **Bible Sage** (#5F7A63) on **Bible Paper** (#FAF8F3): the Bible reader only, from `app/src/bible/bible.css`.

### Neutral
- **Canvas Mist** (#EDF2F7) behind everything, **Panel White** (#FFFFFF) for panels, **Sunken Slate** (#E4EBF2) for fields and secondary buttons.
- **Hairline Slate** (#D3DCE7) for panel outlines, **Control Slate** (#B5C2D1) for control outlines.
- **Ink** (#0F172A) for text, **Slate Text** (#475569) and **Muted Slate** (#526177) for supporting text.
- Dark mode: **Night Canvas** (#0B0D14), **Night Panel** (#111420), **Night Sunken** (#161A29), **Night Line** (#23283D), **Night Ink** (#F8FAFC), **Night Muted** (#8B98AD).

### Named Rules
**The Fill or Text Rule.** `--accent` fills shapes. `--accent-text` colours words and icons. Mixing them makes dark mode unreadable.

**The Orange Means Private Rule.** `--private` marks "Only me" and nothing else. It is never decoration or a warning.

## Typography

**Interface Font:** Source Sans 3 (with system-ui, Segoe UI)
**Song Font:** Alegreya (with Georgia, Times New Roman), for lyrics being typed and for Nau Mpro
**Slide Fonts:** Arial, Times New Roman, Verdana, Georgia and Calibri, chosen per deck

The interface is small and even; weight does the work of hierarchy, not size. The root size is 90.625% (14.5px).

### Hierarchy
- **Section** (600, 1.15rem, 1.3): the main heading inside a page, such as "Order of worship".
- **Title** (600, 0.9rem, 1.2): panel and step headings.
- **Body** (400, 14.5px, 1.65): running text.
- **Control** (500, 13px, 1.2): buttons and desktop fields. 14px on phone buttons, 16px in phone fields.
- **Label** (400, 12px): captions, field labels, status.
- **Song** (400, 1.02rem, 1.6): lyrics in the editor, 16px on phones.

Most page titles are read by screen readers but not shown, because the current tab already names the page.

### Named Rules
**The Twelve Floor Rule.** No interface text is smaller than 12px. The printed brochure and slide previews are drawn to scale and are the only exceptions.

**The Sixteen on Phones Rule.** Fields use 16px text on phones, or iPhones zoom the page.

## Layout

- The navbar is full width: a sticky top row, then page tabs that wrap. Phones get one row and a menu sheet.
- Pages are at most 1280px wide with equal side margins. Lyric, Readings and Scripture use the full window with 16px margins.
- Lyric, Readings and Scripture show their steps side by side on desktop and as swipeable cards with step tabs on phones.
- Gaps are 6 to 8px inside a group, 12px between groups and 16px between panels.
- Phone layouts start below 860, 767 or 720px depending on the page. New work should use 767px.
- Pages never scroll sideways.

## Elevation & Depth

Depth comes from tone and thin lines: canvas, then panel, then sunken fields. In light mode panels also have one soft shadow; in dark mode they have none.

### Shadow Vocabulary
- **Panel, light mode only** (`0 1px 2px rgb(15 23 42 / 0.06), 0 8px 24px -12px rgb(15 23 42 / 0.18)`): token `--card-shadow`.
- **Selected** (`inset 0 0 0 1px var(--accent)`): a chosen row or card.

### Named Rules
**The One Shadow Rule.** Use `--card-shadow` or nothing. No glows and no stacked shadows.

## Shapes

Gently rounded rectangles: 6px for controls, 8px for rows, 10px for panels, 12 to 14px for larger cards. Full rounding is for step tabs, filter chips, round icon buttons and, on Program, Builder and Presentations, the main buttons.

Known inconsistency: main buttons have 6px corners on the slide pages and are fully rounded on Program, Builder and Presentations. New buttons should match the page they are on until one shape is chosen.

### Named Rules
**The Whole Outline Rule.** State is shown with a full outline or a tint, never a thick bar on one side.

## Components

### Buttons
Compact and plain, named by their action.
- **Size:** 32px high on desktop, 40px on phones, 6px by 14px padding.
- **Primary:** Obsidian Blue fill, white text, Obsidian Blue Deep on hover. One main action per area.
- **Secondary:** sunken slate fill, control outline, ink text.
- **Disabled:** sunken fill with slate text, still readable.
- **Focus:** a visible ring in `--focus`.

### Chips
Filters and categories. The chosen chip must be clearly different from the rest and carries `aria-pressed`.

### Cards / Containers
White panel, hairline outline, 14px padding, `--card-shadow` in light mode. Panels are not placed inside panels.

### Inputs / Fields
Sunken slate fill, 6 to 8px corners, 32px high on desktop, 44px on phones. Every field has a label. Dropdowns keep 30px on the right for their arrow.

### Navigation
Text tabs at 600 weight in muted slate; the current page is in ink with an Obsidian Blue underline. The phone menu lists every page and Sign in.

### Step tabs (signature)
On phones, Lyric, Readings, Scripture, Builder and Service Slides show their steps in the top bar as one segmented control with an Obsidian Blue marker, inside a 44px touch area.

### Slide preview (signature)
A 16:9 stage that uses the same layout code as the projector and the PowerPoint export. Its padding, text size and line breaks follow `CLAUDE.md` and are not styled per page.

## Do's and Don'ts

### Do:
- **Do** use the tokens in `app/src/index.css` and check light and dark.
- **Do** keep text at 4.5:1 contrast or better.
- **Do** keep fields 44px high with 16px text on phones.
- **Do** keep the slide preview identical to the projector.
- **Do** show a sample before changing the design of a page.

### Don't:
- **Don't** use text under 12px in the interface.
- **Don't** use `--accent` for text; use `--accent-text`.
- **Don't** draw a coloured bar down one side of a card, row or message.
- **Don't** turn rows, cards or menu items into full pills.
- **Don't** shrink, split or clip words on a slide.
- **Don't** use the private orange (#C2410C) for anything except "Only me".
- **Don't** bring the slate and Obsidian Blue into the printed program or Home's light mode.
