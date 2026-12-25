import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import type { FormatCardProps } from "./FormatCard";
import PhotoBackground from "./PhotoBackground";
import { DEFAULT_SCRIM, slideBackground } from "../lib/background";

// The desktop format row: the controls used most (marks, lists, verse, text colours, size) sit in one
// row above the text box, one click away. The rest (highlight, theme, align, auto size, clear, reset)
// sit behind the Style button. Takes the same props as FormatCard, so the phone card and the desktop
// row share one set of handlers. Hidden on phones (FormatCard covers them there).

// Keeps the text box's selection while a button is pressed (so B / I / U still act on it)
const keepSelection = (e: MouseEvent) => e.preventDefault();

const sameHex = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

// Eight built-in colours per group; the custom picker sits beside them (one control, no extra buttons)
// Presets fill the space the row has (DOT_STEP is only a first guess before a dot is drawn).
// Alignment icons on the desktop row (same drawings as the phone sheet)
const ALIGN_ICON: Record<string, string> = {
  left: "M3 5h14M3 9h9M3 13h14",
  center: "M3 5h14M5.5 9h9M3 13h14",
  right: "M3 5h14M8 9h9M3 13h14",
  justify: "M3 5h14M3 9h14M3 13h14",
};

const DOT_STEP = 23;
const MIN_DOTS = 4;
const MAX_DOTS = 16;

// Same list icons as the phone bar (FormatCard)
function ListGlyph({ kind }: { kind: "ul" | "ol" }) {
  return (
    <svg viewBox="0 0 22 18" width="20" height="18" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d="M8 4h11M8 9h11M8 14h11" />
      {kind === "ul" ? (
        <g fill="currentColor" stroke="none"><circle cx="3" cy="4" r="1.3" /><circle cx="3" cy="9" r="1.3" /><circle cx="3" cy="14" r="1.3" /></g>
      ) : (
        <g fill="currentColor" stroke="none" fontSize="6.5" fontFamily="Arial, sans-serif"><text x="0" y="6">1</text><text x="0" y="11">2</text><text x="0" y="16">3</text></g>
      )}
    </svg>
  );
}

export default function FormatRow(p: FormatCardProps) {
  const [menu, setMenu] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const [navH, setNavH] = useState(0);

  // The row sticks just under the navbar, whose height depends on the screen width
  useLayoutEffect(() => {
    const measure = () => setNavH(document.querySelector(".tn-top")?.getBoundingClientRect().height ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Closes the Style menu on an outside click or Escape
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: globalThis.MouseEvent) => { if (!wrap.current?.contains(e.target as Node)) setMenu(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(false); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [menu]);

  // Count the presets that fit the colour row's width (more room, more colours; never more than the list holds)
  const colourRow = useRef<HTMLDivElement>(null);
  const themeGroup = useRef<HTMLDivElement>(null);
  const [perGroup, setPerGroup] = useState(MIN_DOTS);
  useLayoutEffect(() => {
    const el = colourRow.current;
    if (!el) return;
    const fit = () => {
      // Measure what is not a dot (glyph, picker, divider, padding) from the page, so the estimate is exact
      const groups = Array.from(el.querySelectorAll<HTMLElement>(".fr-dots"));
      const themeW = themeGroup.current?.offsetWidth ?? 0;
      if (groups.length === 0) return;
      let fixed = 0;
      let step = DOT_STEP;
      for (const g of groups) {
        const dotEls = g.querySelectorAll<HTMLElement>(".fr-dot");
        if (dotEls.length) step = dotEls[0].offsetWidth + 3; // one dot plus the gap after it
        fixed += g.offsetWidth - dotEls.length * step;
      }
      // Row gaps between the groups and a little slack
      const room = el.clientWidth - themeW - fixed - 2 * 8 - 6;
      const n = Math.floor(room / groups.length / step);
      setPerGroup(Math.max(MIN_DOTS, Math.min(MAX_DOTS, n)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [p.onText, p.onHighlight]);
  const dots = (p.textColours ?? []).slice(0, perGroup);
  const highlightDots = (p.highlights ?? []).slice(0, perGroup);

  return (
    <div className="fr-row" role="toolbar" aria-label={`${p.label} controls`} ref={wrap} style={{ top: navH }}>
      {p.marks && (
        <div className="fr-group" role="group" aria-label="Character style">
          <button type="button" className="fr-btn" aria-pressed={p.marks.b} aria-label="Bold selected text" title="Bold (Ctrl+B)" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("b")}><b>B</b></button>
          <button type="button" className="fr-btn" aria-pressed={p.marks.i} aria-label="Italic selected text" title="Italic (Ctrl+I)" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("i")}><i>I</i></button>
          <button type="button" className="fr-btn" aria-pressed={p.marks.u} aria-label="Underline selected text" title="Underline (Ctrl+U)" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("u")}><u>U</u></button>
        </div>
      )}
      {p.valign && (
        <div className="fr-group fr-valign" role="group" aria-label="Vertical position">
          {p.valign.options.map((o) => (
            <button key={o.v} type="button" className="fr-btn" aria-pressed={p.valign!.value === o.v} aria-label={o.label} title={o.label}
              onMouseDown={keepSelection} onClick={() => p.valign!.onChange(o.v)}>{o.label}</button>
          ))}
        </div>
      )}
      {p.align && (
        <div className="fr-group fr-align" role="group" aria-label="Text alignment">
          {p.align.options.map((o) => (
            <button key={o.v} type="button" className="fr-btn fr-icon" aria-pressed={p.align!.value === o.v} aria-label={o.label} title={o.label}
              onMouseDown={keepSelection} onClick={() => p.align!.onChange(o.v)}>
              {ALIGN_ICON[o.v] || o.path ? (
                <svg viewBox="0 0 22 18" width="18" height="16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
                  <path d={ALIGN_ICON[o.v] ?? o.path} />
                </svg>
              ) : o.label}
            </button>
          ))}
        </div>
      )}
      {p.lists && (
        <div className="fr-group" role="group" aria-label="Lists">
          <button type="button" className="fr-btn fr-icon" aria-pressed={p.lists.active === "ul"} aria-label="Bulleted list" title="Bulleted list" onMouseDown={keepSelection} onClick={() => p.lists!.onList("ul")}><ListGlyph kind="ul" /></button>
          <button type="button" className="fr-btn fr-icon" aria-pressed={p.lists.active === "ol"} aria-label="Numbered list" title="Numbered list" onMouseDown={keepSelection} onClick={() => p.lists!.onList("ol")}><ListGlyph kind="ol" /></button>
        </div>
      )}
      {p.verse && (
        <div className="fr-group" role="group" aria-label="Verse numbers">
          <button type="button" className="fr-btn" aria-pressed={p.verse.verse} title="Style the selected text like a verse number" onMouseDown={keepSelection} onClick={() => p.verse!.onVerse("v")}>Verse</button>
          <button type="button" className="fr-btn" aria-pressed={p.verse.normal} title="Show the selected text as normal text, not as a verse number" onMouseDown={keepSelection} onClick={() => p.verse!.onVerse("n")}>Normal</button>
        </div>
      )}
      <div className="fr-group fr-size" role="group" aria-label="Font size">
        <button type="button" className="fr-btn" aria-label="Smaller text" title="Smaller" onMouseDown={keepSelection} onClick={() => p.onSize(Math.max(20, p.size - 2))}>A−</button>
        <output className="fr-size-out" aria-live="polite">{p.size}</output>
        <button type="button" className="fr-btn" aria-label="Larger text" title="Larger" onMouseDown={keepSelection} onClick={() => p.onSize(Math.min(200, p.size + 2))}>A+</button>
      </div>

      {p.onReset && (
        <button type="button" className="fr-btn fr-reset" title="Reset this slide" onClick={p.onReset}>Reset</button>
      )}

      {p.onBreak && (
        <button type="button" className="fr-btn fr-break" title="Break+: start a new slide at the cursor" onMouseDown={keepSelection} onClick={p.onBreak}>Break+</button>
      )}

      <button type="button" className="fr-btn fr-style" aria-expanded={menu} aria-haspopup="menu" aria-pressed={menu} onClick={() => setMenu((m) => !m)}>
        Style <span aria-hidden="true">▾</span>
      </button>

      {menu && (
        <div className="fr-menu" role="menu" aria-label="More formatting">
          <div className="fr-menu-label">Theme</div>
          <div className="fr-menu-themes">
            {p.themes.map((t) => {
              const on = sameHex(t.bg, p.theme.bg) && sameHex(t.fg, p.theme.fg);
              return (
                <button key={t.name} type="button" className="fr-theme" aria-pressed={on} aria-label={t.name} title={t.name} onClick={() => p.onTheme(t)}>
                  <span className="fr-theme-dot" style={{ background: slideBackground(t.bg), color: t.fg }}>Aa</span>
                  <span>{t.name}</span>
                </button>
              );
            })}
          </div>

          <div className="fr-menu-row">
            <button type="button" className="fr-btn" onClick={() => p.onSize(null)} disabled={p.sizeAuto}>Auto size</button>
          </div>
          {p.autoLabel && <p className="fr-hint">{p.autoLabel}</p>}

          {p.onClear && <div className="fr-menu-sep" />}
          {p.onClear && (
            <button type="button" className="fr-menu-item" onMouseDown={keepSelection} onClick={p.onClear}>Clear formatting of selection</button>
          )}
        </div>
      )}
      <div className="fr-colours" ref={colourRow}>
      {p.onText && (
        <div className="fr-group fr-dots" role="group" aria-label="Text colour">
          <span className="fr-glyph" aria-hidden="true" title="Text colour">
            <span className="fr-glyph-a">A</span>
            <span className="fr-glyph-bar" style={{ background: p.text ?? "var(--text)" }} />
          </span>
          {dots.map((c) => (
            <button key={c} type="button" className="fr-dot" aria-pressed={sameHex(c, p.text)} aria-label={`Text colour ${c}`} title={`Text ${c}`}
              style={{ background: c }} onMouseDown={keepSelection} onClick={() => p.onText!(c)} />
          ))}
          <label className="fr-custom" title="Custom text colour">
            <span className="visually-hidden-fr">Custom text colour</span>
            <input type="color" aria-label="Custom text colour" value={p.text ?? "#222222"} onChange={(e) => p.onText!(e.target.value)} />
          </label>
        </div>
      )}
      {p.onHighlight && (
        <div className="fr-group fr-dots" role="group" aria-label="Highlight colour">
          <span className="fr-glyph" aria-hidden="true" title="Highlight">
            <svg viewBox="0 0 22 18" width="18" height="16" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round" strokeLinecap="round">
              <path d="M5 13l4-8 4 4-5 5H5z" /><path d="M11 5l4 4" />
            </svg>
            <span className="fr-glyph-bar" style={{ background: p.highlight ?? "transparent", border: p.highlight ? "none" : "1px dashed var(--line-strong)" }} />
          </span>
          {highlightDots.map((c) => (
            <button key={c} type="button" className="fr-dot fr-dot-hl" aria-pressed={sameHex(c, p.highlight)} aria-label={`Highlight colour ${c}`} title={`Highlight ${c}`}
              style={{ background: c }} onMouseDown={keepSelection} onClick={() => p.onHighlight!(c)} />
          ))}
          <label className="fr-custom fr-custom-hl" title="Custom highlight colour">
            <span className="visually-hidden-fr">Custom highlight colour</span>
            <input type="color" aria-label="Custom highlight colour" value={p.highlight ?? "#fff176"} onChange={(e) => p.onHighlight!(e.target.value)} />
          </label>
        </div>
      )}
      {/* Up to ten quick theme swatches; the full list stays in Style */}
      {(p.quickThemes ?? p.themes).length > 0 && (
        <div className="fr-group fr-themes" role="group" aria-label="Theme" ref={themeGroup}>
          {/* Backgrounds first, then the theme swatches, then the photo controls: one row that wraps on a phone */}
          {(() => {
            const swatches = (
              <>
                <span className="fr-label">Theme</span>
                {(p.quickThemes ?? p.themes).slice(0, 10).map((t) => {
                  const on = sameHex(t.bg, p.theme.bg) && sameHex(t.fg, p.theme.fg);
                  return (
                    <button key={t.name} type="button" className="fr-swatch" aria-pressed={on} aria-label={`${t.name} theme`} title={t.name}
                      style={{ background: slideBackground(t.bg), color: t.fg }} onClick={() => p.onTheme(t)} />
                  );
                })}
              </>
            );
            return p.onPhoto && p.onScrim
              ? <PhotoBackground photo={p.photo ?? null} scrim={p.scrim ?? DEFAULT_SCRIM} onPhoto={p.onPhoto} onScrim={p.onScrim} themeSlot={swatches} />
              : swatches;
          })()}
        </div>
      )}
      </div>
    </div>
  );
}
