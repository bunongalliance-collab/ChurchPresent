import { useEffect, useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { contrastText } from "../lib/richtext";
import type { ListKind } from "../lib/lists";
import { trackKeyboard } from "../lib/keyboard";
import PhotoBackground from "./PhotoBackground";
import { DEFAULT_SCRIM, slideBackground } from "../lib/background";

// The phone format card (approved sample): one slim bar at the bottom of the editor, and one sheet
// for everything else. Shown on phones only; the desktop format panel stays as it is.
// Used by Scripture, Readings and Lyric. Each page passes its own handlers, so the rules
// (selection needed for B / I / U, verse numbers, text colours) stay where they are.

export type FormatTheme = { name: string; bg: string; fg: string };
type Option = { v: string; label: string; path: string };

export type FormatCardProps = {
  label: string;                       // accessible name for the whole card
  themes: FormatTheme[];
  quickThemes?: FormatTheme[];           // the four swatches on the desktop row (defaults to the first four of themes)
  theme: { bg: string; fg: string };   // the current background and text colour
  onTheme: (t: FormatTheme) => void;
  photo?: string | null;               // Lyric: the background photo (none by default)
  scrim?: number;                      // its dark layer, 0 to 0.7
  onPhoto?: (url: string | null) => void; // shows the photo control when given
  onScrim?: (s: number) => void;
  textColours?: string[];              // shows the Text tab when given
  text?: string | null;                // the text colour at the selection, if any
  onText?: (hex: string) => void;
  highlights?: string[];
  highlight?: string | null;
  onHighlight?: (hex: string) => void;
  size: number;                        // the size shown (pt)
  sizeAuto: boolean;                   // true when the size is automatic
  autoLabel?: string;                  // what "Auto" means, shown under the slider
  onSize: (n: number | null) => void;  // null = automatic
  marks?: { b: boolean; i: boolean; u: boolean; onMark: (k: "b" | "i" | "u") => void };
  verse?: { normal: boolean; verse: boolean; onVerse: (m: "n" | "v") => void };
  align?: { value: string; options: Option[]; onChange: (v: string) => void };
  valign?: { value: string; options: Option[]; onChange: (v: string) => void };  // vertical position: Auto, Top, Middle, Bottom
  onClear?: () => void;
  onReset?: () => void;
  onBreak?: () => void;                // Scripture: Break+ splits the slide at the cursor
  onSplit?: () => void;                // Lyric: Split verses labels the verses and the chorus
  keepLines?: { state: "none" | "on" | "off"; onToggle: () => void };  // Keep lines: every line in the box starts a new line on the slide

  lists?: { active: ListKind | null; onList: (k: ListKind) => void };  // bulleted and numbered list buttons
  barThemeSize?: boolean;              // Lyric: Theme and Size buttons on the bar, each opening its own tab
  onPresent?: () => void;              // phones: a floating Present button above the bar, within thumb reach
  presentDisabled?: boolean;
};

// Bullet or number icon for the list buttons
function ListIcon({ kind }: { kind: ListKind }) {
  return (
    <svg viewBox="0 0 22 18" width="20" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d="M8 4h11M8 9h11M8 14h11" />
      {kind === "ul" ? (
        <g fill="currentColor" stroke="none">
          <circle cx="3" cy="4" r="1.3" /><circle cx="3" cy="9" r="1.3" /><circle cx="3" cy="14" r="1.3" />
        </g>
      ) : (
        <g fill="currentColor" stroke="none" fontSize="6.5" fontFamily="Arial, sans-serif">
          <text x="0" y="6" >1</text><text x="0" y="11">2</text><text x="0" y="16">3</text>
        </g>
      )}
    </svg>
  );
}

type Tab = "text" | "highlight" | "theme" | "size" | "more";

const ALIGN_PATHS: Record<string, string> = {
  left: "M3 5h14M3 9h9M3 13h14",
  center: "M3 5h14M5.5 9h9M3 13h14",
  right: "M3 5h14M8 9h9M3 13h14",
  justify: "M3 5h14M3 9h14M3 13h14",
};

function Icon({ path }: { path: string }): ReactNode {
  return (
    <svg viewBox="0 0 22 18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d={path} />
    </svg>
  );
}

// Keeps the text box's selection while a bar button is pressed (so B / I / U still act on it)
const keepSelection = (e: MouseEvent) => e.preventDefault();

// Touch and pen: pressing any bar or sheet button must not move focus out of the text box,
// or the phone hides the keyboard. Cancelling pointerdown keeps focus in place and the click still fires.
// Sliders and the Done / Present keys are left alone.
const keepEditor = (e: PointerEvent<HTMLElement>) => {
  const t = e.target as HTMLElement;
  if (t.closest("button") && !t.closest(".fc-float")) e.preventDefault();
};

export default function FormatCard(p: FormatCardProps) {
  // Lift the bar above the phone keyboard while the text box is typing (lib/keyboard.ts)
  useEffect(() => trackKeyboard(), []);
  const [open, setOpen] = useState<Tab | null>(null);
  const hasText = !!p.textColours?.length;
  const hasHighlight = !!p.highlights?.length;
  const hasThemes = p.themes.length > 0;
  // ⋯ is always on the rail: it holds whatever leaves the rail while the keyboard is up (see the CSS)
  const hasMore = true;
  const tabs: { id: Tab; label: string }[] = [
    ...(hasText ? [{ id: "text" as Tab, label: "Text" }] : []),
    ...(hasHighlight ? [{ id: "highlight" as Tab, label: "Highlight" }] : []),
    ...(p.barThemeSize ? [{ id: "theme" as Tab, label: "Theme" }, { id: "size" as Tab, label: "Size" }] : []),
    ...(hasMore ? [{ id: "more" as Tab, label: "More" }] : []),
  ];
  const [tab, setTab] = useState<Tab>("text");

  // Escape closes the sheet
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Dock the bar (and the sheet) right on top of the on-screen keyboard, like a keyboard accessory bar.
  // The visual viewport shrinks by the keyboard's height while the layout viewport (innerHeight) stays put,
  // so that difference is the keyboard height. Exposed as --kb-inset on <html>; the CSS reads it for `bottom`.
  // Works the same on iOS Safari and Android Chrome (the viewport meta's interactive-widget=resizes-visual).
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const root = document.documentElement;
    let raf = 0;
    const apply = () => {
      raf = 0;
      const inset = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
      root.style.setProperty("--kb-inset", `${inset}px`);
    };
    const onChange = () => { if (!raf) raf = requestAnimationFrame(apply); };
    vv.addEventListener("resize", onChange);
    vv.addEventListener("scroll", onChange);
    apply();
    return () => {
      vv.removeEventListener("resize", onChange);
      vv.removeEventListener("scroll", onChange);
      if (raf) cancelAnimationFrame(raf);
      root.style.setProperty("--kb-inset", "0px");
    };
  }, []);

  const show = (t: Tab) => { setTab(t); setOpen(t); };
  const sameHex = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const sizeText = p.sizeAuto ? `Auto (${p.size} pt)` : `${p.size} pt`;
  // The theme swatches: one list, used by the Theme tab and the More menu
  const themeChips = (
    <div className="fc-chips">
      {p.themes.map((t) => {
        const on = sameHex(t.bg, p.theme.bg) && sameHex(t.fg, p.theme.fg);
        return (
          <button key={t.name} type="button" className="fc-chip" aria-pressed={on} aria-label={t.name} onClick={() => { p.onTheme(t); setOpen(null); }}>
            <span className="fc-dot" style={{ background: slideBackground(t.bg), color: t.fg }}>Aa</span>
          </button>
        );
      })}
    </div>
  );

  return (
    <>
      <div className="fc-spacer" aria-hidden="true" />
      {/* The rail: floats on the left edge of the phone. While the keyboard is up, the .fc-hide-kb controls
          leave it (they stay in ⋯, in .fc-kb-only) and it moves above the keyboard (CSS, driven by html.kb-open). */}
      {createPortal(<div className="fc-bar" role="toolbar" aria-orientation="vertical" aria-label={`${p.label} controls`} onPointerDown={keepEditor}>
        {p.marks && (
          <div className="fc-group fc-hide-kb">
            <button type="button" className="fc-btn" aria-pressed={p.marks.b} aria-label="Bold selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("b")}><b>B</b></button>
            <button type="button" className="fc-btn" aria-pressed={p.marks.i} aria-label="Italic selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("i")}><i>I</i></button>
            <button type="button" className="fc-btn" aria-pressed={p.marks.u} aria-label="Underline selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("u")}><u>U</u></button>
          </div>
        )}
        {p.marks && <span className="fc-sep fc-hide-kb" aria-hidden="true" />}
        {p.barThemeSize && (
          <>
            <button type="button" className="fc-btn fc-theme-btn" aria-label="Theme" aria-expanded={open === "theme"} aria-controls="fc-sheet"
              onClick={() => (open === "theme" ? setOpen(null) : show("theme"))}>
              <span className="fc-theme-dot" style={{ background: slideBackground(p.theme.bg), color: p.theme.fg }} aria-hidden="true">Aa</span>
            </button>
            <button type="button" className="fc-btn fc-size-btn fc-hide-kb" aria-label="Text size" aria-expanded={open === "size"} aria-controls="fc-sheet"
              onClick={() => (open === "size" ? setOpen(null) : show("size"))}>Sz</button>
            <button type="button" className="fc-btn fc-step" aria-label="Smaller text" onClick={() => p.onSize(Math.max(20, p.size - 2))}>A−</button>
            <button type="button" className="fc-btn fc-step" aria-label="Larger text" onClick={() => p.onSize(Math.min(200, p.size + 2))}>A+</button>
          </>
        )}
        {hasText && (
          <button type="button" className="fc-btn fc-txt" aria-label="Text colour" aria-expanded={open === "text"} aria-controls="fc-sheet"
            style={{ borderBottom: `3px solid ${p.text ?? "currentColor"}` }}
            onClick={() => (open === "text" ? setOpen(null) : show("text"))}>A</button>
        )}
        {hasHighlight && (
          <button type="button" className="fc-btn fc-hl" aria-label="Highlight colour" aria-expanded={open === "highlight"} aria-controls="fc-sheet"
            style={p.highlight ? { background: p.highlight, color: contrastText(p.highlight) } : undefined}
            onClick={() => (open === "highlight" ? setOpen(null) : show("highlight"))}>A</button>
        )}
        {p.lists && (
          <>
            <span className="fc-sep fc-hide-kb" aria-hidden="true" />
            <div className="fc-group fc-hide-kb">
              {(["ul", "ol"] as const).map((k) => (
                <button key={k} type="button" className="fc-btn" aria-pressed={p.lists!.active === k}
                  aria-label={k === "ul" ? "Bulleted list" : "Numbered list"} title={k === "ul" ? "Bulleted list" : "Numbered list"}
                  onMouseDown={keepSelection} onClick={() => p.lists!.onList(k)}>
                  <ListIcon kind={k} />
                </button>
              ))}
            </div>
          </>
        )}
        {hasMore && (
          <button type="button" className="fc-btn fc-more" aria-label="More options" aria-expanded={open === "more"} aria-controls="fc-sheet" onClick={() => (open === "more" ? setOpen(null) : show("more"))}>⋯</button>
        )}
      </div>, document.body)}

      {/* Floating keys above the bar: Present when the keyboard is closed, Done when it is open (CSS picks one) */}
      {createPortal(<div className="fc-float">
        {p.onPresent && (
          <button type="button" className="fc-float-present" disabled={p.presentDisabled} onClick={p.onPresent}>Present</button>
        )}
        <button type="button" className="fc-float-done" aria-label="Done, hide the keyboard" onClick={() => (document.activeElement as HTMLElement | null)?.blur()}>Done</button>
      </div>, document.body)}

      {/* The sheet and its scrim sit on the page itself, so they stay at the bottom of the screen */}
      {createPortal(<>
      <div className={`fc-scrim${open ? " on" : ""}`} onClick={() => setOpen(null)} aria-hidden="true" />
      <div className={`fc-sheet${open ? " on" : ""}`} id="fc-sheet" role="dialog" aria-label={`${p.label} options`} aria-hidden={!open} onPointerDown={keepEditor}>
        <div className="fc-grab" aria-hidden="true" />
        <button type="button" className="fc-close" aria-label="Close options" onClick={() => setOpen(null)}>×</button>
        <div className="fc-seg" role="tablist" aria-label="Format sections">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} aria-controls={`fc-p-${t.id}`} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>

        {tab === "text" && hasText && (
          <div className="fc-pane" role="tabpanel" id="fc-p-text">
            <div className="fc-label">Text colour</div>
            <div className="fc-swatches">
              {p.textColours!.map((c) => (
                <button key={c} type="button" className="fc-sw" aria-pressed={sameHex(c, p.text)} aria-label={`Text colour ${c}`} style={{ color: c }} onMouseDown={keepSelection} onClick={() => { p.onText?.(c); setOpen(null); }}>A</button>
              ))}
            </div>
          </div>
        )}

        {tab === "highlight" && hasHighlight && (
          <div className="fc-pane" role="tabpanel" id="fc-p-highlight">
            <div className="fc-label">Highlight</div>
            <div className="fc-swatches">
              {p.highlights!.map((c) => (
                <button key={c} type="button" className="fc-sw fc-sw-bg" aria-pressed={sameHex(c, p.highlight)} aria-label={`Highlight colour ${c}`} style={{ background: c, color: contrastText(c) }} onMouseDown={keepSelection} onClick={() => { p.onHighlight?.(c); setOpen(null); }}>A</button>
              ))}
            </div>
          </div>
        )}

        {tab === "theme" && p.barThemeSize && (
          <div className="fc-pane" role="tabpanel" id="fc-p-theme">
            {p.onPhoto && p.onScrim
              ? <PhotoBackground photo={p.photo ?? null} scrim={p.scrim ?? DEFAULT_SCRIM} onPhoto={p.onPhoto} onScrim={p.onScrim} themeSlot={themeChips} />
              : themeChips}
          </div>
        )}

        {(tab === "more" || tab === "size") && (
          <div className="fc-pane" role="tabpanel" id="fc-p-layout">
            <div className="fc-label">Size</div>
            <div className="fc-slider">
              <button type="button" className="fc-btn" aria-label="Smaller text" onClick={() => p.onSize(Math.max(20, p.size - 2))}>A−</button>
              <input type="range" min={20} max={200} step={1} value={p.size} onChange={(e) => p.onSize(parseInt(e.target.value, 10))} aria-label="Font size in points" />
              <button type="button" className="fc-btn" aria-label="Larger text" onClick={() => p.onSize(Math.min(200, p.size + 2))}>A+</button>
            </div>
            <div className="fc-sizebar">
              <output className="fc-size-out">{sizeText}</output>
              <button type="button" className="fc-auto" disabled={p.sizeAuto} onClick={() => { p.onSize(null); setOpen(null); }}>Auto</button>
            </div>
            {p.autoLabel && <p className="fc-hint">{p.autoLabel}</p>}
            {p.align && (
              <>
                <div className="fc-label">Align</div>
                <div className="fc-aligns" role="group" aria-label="Text alignment">
                  {p.align.options.map((o) => (
                    <button key={o.v} type="button" className="fc-align" aria-pressed={p.align!.value === o.v} aria-label={o.label} onClick={() => { p.align!.onChange(o.v); setOpen(null); }}>
                      {ALIGN_PATHS[o.v] || o.path ? <Icon path={ALIGN_PATHS[o.v] ?? o.path} /> : null}
                      <span>{o.label}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
            {p.valign && (
              <>
                <div className="fc-label">Vertical</div>
                <div className="fc-aligns" role="group" aria-label="Vertical position">
                  {p.valign.options.map((o) => (
                    <button key={o.v} type="button" className="fc-align" aria-pressed={p.valign!.value === o.v} aria-label={o.label} onClick={() => { p.valign!.onChange(o.v); setOpen(null); }}>
                      <span>{o.label}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {tab === "more" && hasMore && (
          <div className="fc-pane" role="tabpanel" id="fc-p-more">
            {hasThemes && (
              <>
                <div className="fc-label">Theme</div>
                {p.onPhoto && p.onScrim && !p.barThemeSize
                  ? <PhotoBackground photo={p.photo ?? null} scrim={p.scrim ?? DEFAULT_SCRIM} onPhoto={p.onPhoto} onScrim={p.onScrim} themeSlot={themeChips} />
                  : themeChips}
              </>
            )}
            {/* With the keyboard up, B / I / U and the lists move here from the rail (CSS shows this only then) */}
            <div className="fc-kb-only">
              {p.marks && (
                <>
                  <div className="fc-label">Format</div>
                  <div className="fc-marks">
                    <button type="button" className="fc-btn" aria-pressed={p.marks.b} aria-label="Bold selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("b")}><b>B</b></button>
                    <button type="button" className="fc-btn" aria-pressed={p.marks.i} aria-label="Italic selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("i")}><i>I</i></button>
                    <button type="button" className="fc-btn" aria-pressed={p.marks.u} aria-label="Underline selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("u")}><u>U</u></button>
                  </div>
                </>
              )}
              {p.lists && (
                <>
                  <div className="fc-label">Lists</div>
                  <div className="fc-marks">
                    {(["ul", "ol"] as const).map((k) => (
                      <button key={k} type="button" className="fc-btn" aria-pressed={p.lists!.active === k}
                        aria-label={k === "ul" ? "Bulleted list" : "Numbered list"} title={k === "ul" ? "Bulleted list" : "Numbered list"}
                        onMouseDown={keepSelection} onClick={() => p.lists!.onList(k)}>
                        <ListIcon kind={k} />
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <div className="fc-list">
              {p.verse && (
                <>
                  <button type="button" className="fc-row" aria-pressed={p.verse.normal} onMouseDown={keepSelection} onClick={() => { p.verse!.onVerse("n"); setOpen(null); }}>Normal text (not a verse number)</button>
                  <button type="button" className="fc-row" aria-pressed={p.verse.verse} onMouseDown={keepSelection} onClick={() => { p.verse!.onVerse("v"); setOpen(null); }}>Verse number style</button>
                </>
              )}
              {p.onClear && <button type="button" className="fc-row" onMouseDown={keepSelection} onClick={() => { p.onClear!(); setOpen(null); }}>Clear formatting of selection</button>}
              {p.onBreak && <button type="button" className="fc-row" onMouseDown={keepSelection} onClick={() => { p.onBreak!(); setOpen(null); }}>Break+: new slide at the cursor</button>}
              {p.onSplit && <button type="button" className="fc-row" onMouseDown={keepSelection} onClick={() => { p.onSplit!(); setOpen(null); }}>Split verses: label the verses and chorus</button>}
              {p.keepLines && <button type="button" className="fc-row" aria-pressed={p.keepLines.state === "on"} disabled={p.keepLines.state === "none"} onMouseDown={keepSelection} onClick={() => { p.keepLines!.onToggle(); setOpen(null); }}>Keep lines: every line starts a new line</button>}
              {p.onReset && <button type="button" className="fc-row fc-danger" onClick={() => { p.onReset!(); setOpen(null); }}>Reset this slide</button>}
            </div>
          </div>
        )}
      </div>
      </>, document.body)}
    </>
  );
}
