import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react";
import { contrastText } from "../lib/richtext";
import type { FormatCardProps } from "./FormatCard";

// The desktop format row: the controls used most (marks, lists, verse, text colours, size) sit in one
// row above the text box, one click away. The rest (highlight, theme, align, auto size, clear, reset)
// sit behind the Style button. Takes the same props as FormatCard, so the phone card and the desktop
// row share one set of handlers. Hidden on phones (FormatCard covers them there).

// Keeps the text box's selection while a button is pressed (so B / I / U still act on it)
const keepSelection = (e: MouseEvent) => e.preventDefault();

const sameHex = (a?: string | null, b?: string | null) => !!a && !!b && a.toLowerCase() === b.toLowerCase();

const DOT_COUNT = 5;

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

  const dots = (p.textColours ?? []).slice(0, DOT_COUNT);
  const sizeText = p.sizeAuto ? `Auto (${p.size} pt)` : `${p.size} pt`;

  return (
    <div className="fr-row" role="toolbar" aria-label={`${p.label} controls`} ref={wrap} style={{ top: navH }}>
      {p.marks && (
        <div className="fr-group" role="group" aria-label="Character style">
          <button type="button" className="fr-btn" aria-pressed={p.marks.b} aria-label="Bold selected text" title="Bold (Ctrl+B)" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("b")}><b>B</b></button>
          <button type="button" className="fr-btn" aria-pressed={p.marks.i} aria-label="Italic selected text" title="Italic (Ctrl+I)" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("i")}><i>I</i></button>
          <button type="button" className="fr-btn" aria-pressed={p.marks.u} aria-label="Underline selected text" title="Underline (Ctrl+U)" onMouseDown={keepSelection} onClick={() => p.marks!.onMark("u")}><u>U</u></button>
        </div>
      )}
      {p.lists && (
        <div className="fr-group" role="group" aria-label="Lists">
          <button type="button" className="fr-btn" aria-pressed={p.lists.active === "ul"} aria-label="Bulleted list" title="Bulleted list" onMouseDown={keepSelection} onClick={() => p.lists!.onList("ul")}>• List</button>
          <button type="button" className="fr-btn" aria-pressed={p.lists.active === "ol"} aria-label="Numbered list" title="Numbered list" onMouseDown={keepSelection} onClick={() => p.lists!.onList("ol")}>1. List</button>
        </div>
      )}
      {p.verse && (
        <div className="fr-group" role="group" aria-label="Verse numbers">
          <button type="button" className="fr-btn" aria-pressed={p.verse.verse} title="Style the selected text like a verse number" onMouseDown={keepSelection} onClick={() => p.verse!.onVerse("v")}>Verse</button>
          <button type="button" className="fr-btn" aria-pressed={p.verse.normal} title="Show the selected text as normal text, not as a verse number" onMouseDown={keepSelection} onClick={() => p.verse!.onVerse("n")}>Normal</button>
        </div>
      )}
      {p.onText && dots.length > 0 && (
        <div className="fr-group fr-dots" role="group" aria-label="Text colour">
          {dots.map((c) => (
            <button key={c} type="button" className="fr-dot" aria-pressed={sameHex(c, p.text)} aria-label={`Text colour ${c}`} title={`Text ${c}`}
              style={{ background: c }} onMouseDown={keepSelection} onClick={() => p.onText!(c)} />
          ))}
        </div>
      )}
      <div className="fr-group fr-size" role="group" aria-label="Font size">
        <button type="button" className="fr-btn" aria-label="Smaller text" title="Smaller" onMouseDown={keepSelection} onClick={() => p.onSize(Math.max(20, p.size - 2))}>A−</button>
        <output className="fr-size-out" aria-live="polite">{sizeText}</output>
        <button type="button" className="fr-btn" aria-label="Larger text" title="Larger" onMouseDown={keepSelection} onClick={() => p.onSize(Math.min(200, p.size + 2))}>A+</button>
      </div>

      <button type="button" className="fr-btn fr-style" aria-expanded={menu} aria-haspopup="menu" aria-pressed={menu} onClick={() => setMenu((m) => !m)}>
        Style <span aria-hidden="true">▾</span>
      </button>

      {menu && (
        <div className="fr-menu" role="menu" aria-label="More formatting">
          {p.highlights?.length ? (
            <>
              <div className="fr-menu-label">Highlight</div>
              <div className="fr-menu-swatches">
                {p.highlights.slice(0, 10).map((c) => (
                  <button key={c} type="button" className="fr-dot fr-dot-bg" aria-pressed={sameHex(c, p.highlight)} aria-label={`Highlight colour ${c}`} title={`Highlight ${c}`}
                    style={{ background: c, color: contrastText(c) }} onMouseDown={keepSelection} onClick={() => p.onHighlight?.(c)}>A</button>
                ))}
              </div>
            </>
          ) : null}

          <div className="fr-menu-label">Theme</div>
          <div className="fr-menu-themes">
            {p.themes.slice(0, 10).map((t) => {
              const on = sameHex(t.bg, p.theme.bg) && sameHex(t.fg, p.theme.fg);
              return (
                <button key={t.name} type="button" className="fr-theme" aria-pressed={on} aria-label={t.name} title={t.name} onClick={() => p.onTheme(t)}>
                  <span className="fr-theme-dot" style={{ background: t.bg, color: t.fg }}>Aa</span>
                  <span>{t.name}</span>
                </button>
              );
            })}
          </div>

          {p.align && (
            <>
              <div className="fr-menu-label">Align</div>
              <div className="fr-menu-aligns" role="group" aria-label="Text alignment">
                {p.align.options.map((o) => (
                  <button key={o.v} type="button" className="fr-btn" aria-pressed={p.align!.value === o.v} onClick={() => p.align!.onChange(o.v)}>{o.label}</button>
                ))}
              </div>
            </>
          )}

          <div className="fr-menu-row">
            <button type="button" className="fr-btn" onClick={() => p.onSize(null)} disabled={p.sizeAuto}>Auto size</button>
          </div>
          {p.autoLabel && <p className="fr-hint">{p.autoLabel}</p>}

          {(p.onClear || p.onReset) && <div className="fr-menu-sep" />}
          {p.onClear && (
            <button type="button" className="fr-menu-item" onMouseDown={keepSelection} onClick={p.onClear}>Clear formatting of selection</button>
          )}
          {p.onReset && (
            <button type="button" className="fr-menu-item fr-danger" onClick={p.onReset}>Reset this slide</button>
          )}
        </div>
      )}
    </div>
  );
}
