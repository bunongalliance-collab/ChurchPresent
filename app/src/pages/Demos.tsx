import { useEffect, useRef, useState } from "react";
import NavBar from "../components/NavBar";
import { currentTheme, type Theme } from "../lib/theme";

// Demos page (#demos): the three demo loops from the home page (public/demo/*.html), all on one page,
// one after another, each on its own band. The shared navbar and the app's light/dark theme apply;
// each demo window follows the page theme. Language switch as on the home page.

type Lang = "en" | "vi";
type Which = "lyric" | "scripture" | "bible";

function demosLang(): Lang {
  try { const l = localStorage.getItem("homeLang"); if (l === "en" || l === "vi") return l; } catch { /* storage blocked */ }
  return "en";
}

const TEXT = {
  en: {
    title: "Demos · NauBrah",
    eyebrow: "See it at work",
    demos: {
      lyric: ["Lyric", "Pick a hymn from Nau Mpro and get slides ready for the projector."],
      scripture: ["Scripture", "Type a passage and NauBrah lays it out as readable slides."],
      bible: ["Bible", "Share a verse from Nau Brah Ndu Ngơi, and another member opens it from Latest shared."],
    } as Record<Which, [string, string]>,
    start: "Create Your First Slide", other: "Tiếng Việt", otherShort: "VI",
  },
  vi: {
    title: "Xem thử · NauBrah",
    eyebrow: "Xem ứng dụng hoạt động",
    demos: {
      lyric: ["Bài hát", "Chọn một bài hát trong Nau Mpro và có ngay trang chiếu cho máy chiếu."],
      scripture: ["Kinh Thánh", "Gõ một đoạn Kinh Thánh, NauBrah sắp xếp thành trang chiếu dễ đọc."],
      bible: ["Nau Brah", "Chia sẻ một câu từ Nau Brah Ndu Ngơi, người khác mở ở mục Mới chia sẻ."],
    } as Record<Which, [string, string]>,
    start: "Tạo trang chiếu đầu tiên", other: "English", otherShort: "EN",
  },
};

// One demo loop in a frame that grows to the demo's height (the demo posts its height to this page)
function DemoFrame({ which, label, theme, lang, eager }: { which: Which; label: string; theme: Theme; lang: Lang; eager: boolean }) {
  const [height, setHeight] = useState(760);
  const frame = useRef<HTMLIFrameElement>(null);
  const first = useRef({ theme, lang });
  useEffect(() => {
    const onMsg = (e: MessageEvent) => { if (e.origin === location.origin && e.data?.name === which && e.data.demoHeight) setHeight(e.data.demoHeight); };
    addEventListener("message", onMsg);
    return () => removeEventListener("message", onMsg);
  }, [which]);
  useEffect(() => { frame.current?.contentWindow?.postMessage({ demo: true, theme, lang }, location.origin); }, [theme, lang]);
  return (
    <iframe ref={frame} title={label} src={`/demo/${which}.html?name=${which}&theme=${first.current.theme}&lang=${first.current.lang}`}
      onLoad={() => frame.current?.contentWindow?.postMessage({ demo: true, theme, lang }, location.origin)}
      style={{ height }} loading={eager ? "eager" : "lazy"} />
  );
}

export default function Demos() {
  const [lang, setLangState] = useState<Lang>(demosLang);
  // The app's theme, kept in step with the navbar's light/dark button
  const [theme, setThemeState] = useState<Theme>(currentTheme);
  const t = TEXT[lang];
  const toggleLang = () => {
    const next: Lang = lang === "en" ? "vi" : "en";
    try { localStorage.setItem("homeLang", next); } catch { /* storage blocked */ }
    setLangState(next);
  };

  useEffect(() => {
    const obs = new MutationObserver(() => setThemeState(currentTheme()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    const before = document.title;
    document.title = t.title;
    window.scrollTo(0, 0);
    return () => { document.title = before; };
  }, [t.title]);

  const order: Which[] = ["lyric", "scripture", "bible"];
  return (
    <>
      <NavBar />
      <main className="dm-page" lang={lang}>
        <div className="dm-wrap">
          <div className="dm-head">
            <h1 className="dm-sr">{t.eyebrow}</h1>
            <nav className="dm-jump" aria-label={t.eyebrow}>
              {order.map((k, i) => <a key={k} href={`#demos:${k}`} onClick={(e) => { e.preventDefault(); document.getElementById(`demo-${k}`)?.scrollIntoView({ behavior: "smooth" }); }}>{i + 1}. {t.demos[k][0]}</a>)}
              <button type="button" className="dm-ctrl" onClick={toggleLang} aria-label={t.other} title={t.other}>{t.otherShort}</button>
            </nav>
          </div>

          {order.map((k, i) => (
            <section key={k} id={`demo-${k}`} className="dm-item">
              <p className="dm-eyebrow">{String(i + 1).padStart(2, "0")}</p>
              <h2>{t.demos[k][0]}</h2>
              <p className="dm-sub">{t.demos[k][1]}</p>
              <div className="dm-band"><DemoFrame which={k} label={t.demos[k][0]} theme={theme} lang={lang} eager={i === 0} /></div>
            </section>
          ))}

          <div className="dm-end">
            <a className="dm-cta" href="#lyrics-v2">{t.start}<span aria-hidden="true">→</span></a>
          </div>
        </div>
      </main>
    </>
  );
}
