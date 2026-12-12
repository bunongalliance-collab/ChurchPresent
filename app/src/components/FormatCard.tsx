import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { contrastText } from "../lib/richtext";
import type { ListKind } from "../lib/lists";

// The phone format card (approved sample): one slim bar at the bottom of the editor, and one sheet
// for everything else. Shown on phones only; the desktop format panel stays as it is.
// Used by Scripture, Readings and Lyric. Each page passes its own handlers, so the rules
// (selection needed for B / I / U, verse numbers, text colours) stay where they are.

export type FormatTheme = { name: string; bg: string; fg: string };
type Option = { v: string; label: string; path: string };

export type FormatCardProps = {
  label: string;                       // accessible name for the whole card
  themes: FormatTheme[];
  theme: { bg: string; fg: string };   // the current background and text colour
  onTheme: (t: FormatTheme) => void;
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
  onClear?: () => void;
  onReset?: () => void;
  lists?: { active: ListKind | null; onList: (k: ListKind) => void };  // bulleted and numbered list buttons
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

type Tab = "theme" | "text" | "layout" | "more";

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

export default function FormatCard(p: FormatCardProps) {
  const [open, setOpen] = useState<Tab | null>(null);
  const hasText = !!p.textColours?.length;
  const hasMore = !!(p.verse || p.onClear || p.onReset);
  const tabs: { id: Tab; label: string }[] = [
    { id: "theme", label: "Theme" },
    ...(hasText ? [{ id: "text" as Tab, label: "Text" }] : []),
    { id: "layout", label: "Layout" },
    ...(hasMore ? [{ id: "more" as Tab, label: "More" }] : []),
  ];
  const [tab, setTab] = useState<Tab>("theme");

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
  const toggleSheet = (t: Tab) => (open ? setOpen(null) : show(t));
  const sameHex = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
  const sizeText = p.sizeAuto ? `Auto (${p.size} pt)` : `${p.size} pt`;

  return (
    <>
      <div className="fc-spacer" aria-hidden="true" />
      {createPortal(<div className="fc-bar" role="toolbar" aria-label={`${p.label} controls`}>
        {p.marks && (
          <div className="fc-group">
            <button type="button" className="fc-btn" aria-pressed={p.marks.b} aria-label="Bold selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("b")}><b>B</b></button>
            <button type="button" className="fc-btn" aria-pressed={p.marks.i} aria-label="Italic selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("i")}><i>I</i></button>
            <button type="button" className="fc-btn" aria-pressed={p.marks.u} aria-label="Underline selected text" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("u")}><u>U</u></button>
          </div>
        )}
        {p.marks && <span className="fc-sep" aria-hidden="true" />}
        <button type="button" className="fc-btn fc-aa" aria-expanded={open === "theme" || open === "text" || open === "layout"} aria-controls="fc-sheet" onClick={() => toggleSheet("theme")}>
          Aa <span className="fc-chev" aria-hidden="true">▲</span>
        </button>
        {p.lists && (
          <>
            <span className="fc-sep" aria-hidden="true" />
            <div className="fc-group">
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
          <button type="button" className="fc-btn fc-more" aria-label="More options" aria-expanded={open === "more"} aria-controls="fc-sheet" onClick={() => toggleSheet("more")}>⋯</button>
        )}
      </div>, document.body)}

      {/* The sheet and its scrim sit on the page itself, so they stay at the bottom of the screen */}
      {createPortal(<>
      {open && <div className="fc-scrim" onClick={() => setOpen(null)} aria-hidden="true" />}
      <div className={`fc-sheet${open ? " on" : ""}`} id="fc-sheet" role="dialog" aria-label={`${p.label} options`} aria-hidden={!open}>
        <div className="fc-grab" aria-hidden="true" />
        <div className="fc-seg" role="tablist" aria-label="Format sections">
          {tabs.map((t) => (
            <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} aria-controls={`fc-p-${t.id}`} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>

        {tab === "theme" && (
          <div className="fc-pane" role="tabpanel" id="fc-p-theme">
            <div className="fc-themes">
              {p.themes.map((t) => {
                const on = sameHex(t.bg, p.theme.bg) && sameHex(t.fg, p.theme.fg);
                return (
                  <button key={t.name} type="button" className="fc-theme" aria-pressed={on} aria-label={t.name} onClick={() => p.onTheme(t)}>
                    <span className="fc-dot" style={{ background: t.bg, color: t.fg }}>Aa</span>
                    <span>{t.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {tab === "text" && hasText && (
          <div className="fc-pane" role="tabpanel" id="fc-p-text">
            <div className="fc-label">Text colour</div>
            <div className="fc-swatches">
              {p.textColours!.map((c) => (
                <button key={c} type="button" className="fc-sw" aria-pressed={sameHex(c, p.text)} aria-label={`Text colour ${c}`} style={{ color: c }} onMouseDown={keepSelection} onClick={() => p.onText?.(c)}>A</button>
              ))}
            </div>
            {p.highlights?.length ? (
              <>
                <div className="fc-label">Highlight</div>
                <div className="fc-swatches">
                  {p.highlights.map((c) => (
                    <button key={c} type="button" className="fc-sw fc-sw-bg" aria-pressed={sameHex(c, p.highlight)} aria-label={`Highlight colour ${c}`} style={{ background: c, color: contrastText(c) }} onMouseDown={keepSelection} onClick={() => p.onHighlight?.(c)}>A</button>
                  ))}
                </div>
              </>
            ) : null}
          </div>
        )}

        {tab === "layout" && (
          <div className="fc-pane" role="tabpanel" id="fc-p-layout">
            <div className="fc-label">Size</div>
            <div className="fc-slider">
              <button type="button" className="fc-btn" aria-label="Smaller text" onClick={() => p.onSize(Math.max(20, p.size - 2))}>A−</button>
              <input type="range" min={20} max={200} step={1} value={p.size} onChange={(e) => p.onSize(parseInt(e.target.value, 10))} aria-label="Font size in points" />
              <button type="button" className="fc-btn" aria-label="Larger text" onClick={() => p.onSize(Math.min(200, p.size + 2))}>A+</button>
            </div>
            <div className="fc-sizebar">
              <output className="fc-size-out">{sizeText}</output>
              <button type="button" className="fc-auto" disabled={p.sizeAuto} onClick={() => p.onSize(null)}>Auto</button>
            </div>
            {p.autoLabel && <p className="fc-hint">{p.autoLabel}</p>}
            {p.align && (
              <>
                <div className="fc-label">Align</div>
                <div className="fc-aligns" role="group" aria-label="Text alignment">
                  {p.align.options.map((o) => (
                    <button key={o.v} type="button" className="fc-align" aria-pressed={p.align!.value === o.v} aria-label={o.label} onClick={() => p.align!.onChange(o.v)}>
                      <Icon path={ALIGN_PATHS[o.v] ?? o.path} />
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
            <div className="fc-list">
              {p.verse && (
                <>
                  <button type="button" className="fc-row" aria-pressed={p.verse.normal} onMouseDown={keepSelection} onClick={() => p.verse!.onVerse("n")}>Normal text (not a verse number)</button>
                  <button type="button" className="fc-row" aria-pressed={p.verse.verse} onMouseDown={keepSelection} onClick={() => p.verse!.onVerse("v")}>Verse number style</button>
                </>
              )}
              {p.onClear && <button type="button" className="fc-row" onMouseDown={keepSelection} onClick={p.onClear}>Clear formatting of selection</button>}
              {p.onReset && <button type="button" className="fc-row fc-danger" onClick={p.onReset}>Reset this slide</button>}
            </div>
          </div>
        )}
      </div>
      </>, document.body)}
    </>
  );
}
