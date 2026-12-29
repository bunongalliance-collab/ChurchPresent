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

<!-- impeccable:design-map -->
Name: NauBrah
Colors (values in the list above, tokens in app/src/index.css): primary: obsidian-blue #3B82F6, hover obsidian-blue-deep #2563EB; as text #2563EB in light mode, #60A5FA in dark mode; secondary: song-blue #1D5FA8; tertiary: print-burgundy #86151B; neutral: canvas-mist #EDF2F7
Fonts: Source Sans 3 (section, title, body, control, field-phone, label); Alegreya (song)
Type sizes: section 1.15rem, title 0.9rem, body 14.5px, control 13px, field-phone 16px, label 12px, song 1.02rem
Spacing: xs 4px, sm 6px, md 8px, lg 12px, xl 16px
Radius: control 6px, row 8px, panel 10px, card 14px, pill 999px
North Star: "The Sound Desk"
Rules:
- The Fill or Text Rule. `--accent` fills shapes. `--accent-text` colours words and icons.
- The Orange Means Private Rule. `--private` marks "Only me" and nothing else.
- The Twelve Floor Rule. No interface text is smaller than 12px.
- The Sixteen on Phones Rule. Fields use 16px text on phones, or iPhones zoom the page.
- The One Shadow Rule. Use `--card-shadow` or nothing.
- The Whole Outline Rule. State is shown with a full outline or a tint, never a thick bar on one side.
Elevation:
- Panel, light mode only: 0 1px 2px rgb(15 23 42 / 0.06), 0 8px 24px -12px rgb(15 23 42 / 0.18)
- Selected: inset 0 0 0 1px var(--accent)
Don't:
- Don't use text under 12px in the interface.
- Don't use `--accent` for text; use `--accent-text`.
- Don't draw a coloured bar down one side of a card, row or message.
- Don't turn rows, cards or menu items into full pills.
- Don't shrink, split or clip words on a slide.
- Don't use the private orange (#C2410C) for anything except "Only me".
- Don't bring the slate and Obsidian Blue into the printed program or Home's light mode.
Do:
- Do use the tokens in `app/src/index.css` and check light and dark.
- Do keep text at 4.5:1 contrast or better.
- Do keep fields 44px high with 16px text on phones.
- Do keep the slide preview identical to the projector.
- Do show a sample before changing the design of a page.
Components (11): Buttons, Chips, Navigation, Step tabs (signature), Slide preview (signature), Primary Button, Secondary Button, Text Field, Page Tabs, Step Tabs, Panel
Map: app/src/index.css
Map: app/src/reader/reader.css
Map: app/src/bible/bible.css
Map: CLAUDE.md
Full: .impeccable/design-full.md (read a section when you need its detail)
