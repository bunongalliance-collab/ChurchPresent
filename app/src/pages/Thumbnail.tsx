import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "../lib/toast";
import NavBar from "../components/NavBar";
import { STYLES, renderTo, extractFromPdf, parseProgram, W, H } from "../lib/thumbnail";
import { VW, VH, buildScene, drawVideoFrame, loadAdFonts, adMime, recordVideo, animsFor } from "../lib/adVideo";
import { AD_SECONDS, AD_STYLES, AD_STYLE_LABEL, pickBatchStyles, type AdStyle } from "../lib/adVideoTiming";
import { todayScripture } from "../lib/programPdf";
import type { Draft } from "./Program";
import { supabase } from "../lib/supabase";
import { useChurch } from "../lib/church";
import { shownInChurch } from "../lib/access";

// The scripture for the thumbnail: today's scripture from the program, or a saved scripture study
interface SavedStudy { id: string; label: string; ref: string; text: string; church?: string }
function studyText(data: unknown): string {
  const slides = (data as { slides?: { kind?: string; text?: string }[] } | null)?.slides ?? [];
  return slides.filter((x) => x.kind === "passage" && x.text).map((x) => (x.text ?? "").replace(/\*\*|~~|__|\{#?[^}]*\}|\{\/\}|[\u0001-\u0003]/g, "").trim()).join(" ");
}
function loadProgramDraft(): Draft | null {
  try { return JSON.parse(localStorage.getItem("serviceProgramDraft5") || "null"); } catch { return null; }
}

// Sermon thumbnail maker: upload the program PDF, the details are read automatically,
// pick a design and a photo, then download the image. It also makes a 10-second ad video
// (1920x1080, 30 fps) from the text in section 5, one entry style per video.

const PDFJS = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js";
const PDFJS_WORKER = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
const JOHN = "John Bumbre";
const CHURCH = "Montagnard Bunong Alliance Church";

// Load pdf.js once, from cdnjs
function loadPdfJs(): Promise<void> {
  return new Promise((resolve, reject) => {
    if ((window as any).pdfjsLib) { resolve(); return; }
    const s = document.createElement("script");
    s.src = PDFJS;
    s.onload = () => {
      (window as any).pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      resolve();
    };
    s.onerror = () => reject(new Error("pdf.js could not be loaded"));
    document.head.appendChild(s);
  });
}

// The date for "this Sunday" (today when it is Sunday) or "next Sunday"
function sundayText(weeksAhead: number) {
  const d = new Date();
  d.setDate(d.getDate() + ((7 - d.getDay()) % 7) + weeksAhead * 7);
  return d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" });
}

interface Data { title: string; verseText: string; verseRef: string; dateText: string; pastor: string; church: string }
type Colors = { bg: string; text: string; hi: string };

export default function Thumbnail() {
  const [data, setData] = useState<Data>({ title: "", verseText: "", verseRef: "", dateText: sundayText(0), pastor: JOHN, church: CHURCH });
  const [styleKey, setStyleKey] = useState("naturalFade");
  const [colors, setColors] = useState<Colors>({ ...STYLES.naturalFade.colors });
  const [photoMode, setPhotoMode] = useState("");
  const [cinematic, setCinematic] = useState(false);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  const [pdfName, setPdfName] = useState("");
  const [photoName, setPhotoName] = useState("");
  // Messages show in the banner at the top of the screen (each time, even when repeated); errors stay until closed
  const setStatus = (m: string) => toast(m, /^(Could not|That image could not)/.test(m));
  const [dateChoice, setDateChoice] = useState("this");
  const [pastorChoice, setPastorChoice] = useState(JOHN);
  const [programDraft] = useState<Draft | null>(() => loadProgramDraft());
  const [studies, setStudies] = useState<SavedStudy[]>([]);
  const churchId = useChurch().current?.id;
  const listedStudies = studies.filter((st) => shownInChurch(st.church, churchId));   // the chosen church's
  const [scripture, setScripture] = useState<string>(() => (loadProgramDraft() ? "program" : "custom"));
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Video: uses this page's text, design, colours and photo. Options and preview:
  const [batchCount, setBatchCount] = useState(1);
  const [previewStyle, setPreviewStyle] = useState<AdStyle>("slide");
  const [scrub, setScrub] = useState(0);
  // Autoplay: the preview plays through once when the page opens and when the style changes
  const [playing, setPlaying] = useState(true);
  useEffect(() => { setScrub(0); setPlaying(true); }, [previewStyle]);
  useEffect(() => {
    if (!playing) return;
    const start = performance.now() - scrub * 1000;
    let frame = 0;
    const tick = () => {
      const t = Math.min(AD_SECONDS, (performance.now() - start) / 1000);
      setScrub(t);
      if (t >= AD_SECONDS) { setPlaying(false); return; }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);
  const [adBusy, setAdBusy] = useState(false);
  const adCanvasRef = useRef<HTMLCanvasElement>(null);

  // Opening the page fills in today's scripture and its reader from the program
  useEffect(() => {
    if (programDraft) chooseScripture("program");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Saved scripture studies (signed in: the database)
  useEffect(() => {
    if (!supabase) return;
    supabase.from("scripture_studies").select("id, study_title, reference, data, church_id").order("updated_at", { ascending: false })
      .then(({ data: rows }) => setStudies((rows ?? []).map((x) => ({
        id: x.id, church: x.church_id ?? "", label: x.reference || x.study_title || "(untitled)", ref: x.reference || x.study_title || "", text: studyText(x.data),
      }))));
  }, []);

  // Choosing a scripture fills in the reference and verse text
  function chooseScripture(value: string) {
    setScripture(value);
    if (value === "custom") return;
    if (value === "program" && programDraft) {
      const t = todayScripture(programDraft);
      // The reader of today's scripture is the name shown as the pastor on the thumbnail
      setData((cur) => ({ ...cur, verseRef: t.ref, verseText: t.text, ...(t.reader ? { pastor: t.reader.split(" ").map((w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w)).join(" ") } : {}) }));
      if (t.reader) setPastorChoice("custom");
      return;
    }
    const st = studies.find((x) => x.id === value);
    if (st) setData((cur) => ({ ...cur, verseRef: st.ref, verseText: st.text }));
  }
  const miniRefs = useRef<Record<string, HTMLCanvasElement | null>>({});
  const styleKeys = useMemo(() => Object.keys(STYLES), []);
  const effectiveMode = photoMode || STYLES[styleKey].mode;

  // Draw the main preview and the style gallery whenever something changes
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        await document.fonts.load("800 40px Montserrat");
        await document.fonts.load('italic 500 40px "Playfair Display"');
        await document.fonts.load('700 40px "Playfair Display"');
      } catch { /* fall back to system fonts */ }
      if (cancelled) return;
      const c = canvasRef.current?.getContext("2d");
      if (c && canvasRef.current) {
        canvasRef.current.width = W; canvasRef.current.height = H;
        renderTo(c, styleKey, W, H, data, colors, effectiveMode, cinematic, photo);
      }
      for (const key of styleKeys) {
        const cv = miniRefs.current[key];
        const mc = cv?.getContext("2d");
        if (cv && mc) renderTo(mc, key, 320, 180, data, STYLES[key].colors, STYLES[key].mode, cinematic, photo);
      }
    })();
    return () => { cancelled = true; };
  }, [data, styleKey, colors, effectiveMode, cinematic, photo, styleKeys]);

  // The video input: the same text, design, colours, cinematic setting and photo as the PNG
  const videoInput = { data, styleKey, colors, mode: effectiveMode, cine: cinematic, photo };

  // Video preview: the frame at the chosen time
  useEffect(() => {
    let cancelled = false;
    (async () => {
      await loadAdFonts();
      const cv = adCanvasRef.current;
      if (cancelled || !cv) return;
      cv.width = VW; cv.height = VH;
      const c = cv.getContext("2d");
      if (!c) return;
      const scene = buildScene(c, videoInput);
      drawVideoFrame(c, scene, animsFor(previewStyle, scene.ids), scrub);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, styleKey, colors, effectiveMode, cinematic, photo, previewStyle, scrub]);

  // One video per style in the batch. Each is recorded in real time (12 s) and downloaded.
  async function downloadAdVideos() {
    if (adBusy) return;
    const mime = adMime();
    if (!mime) { setStatus("This browser cannot record video. Try Chrome, Edge or Firefox."); return; }
    const styles = pickBatchStyles(batchCount);
    const slug = (data.title.trim() || "sermon").slice(0, 40).replace(/[^\w]+/g, "-").replace(/^-|-$/g, "") || "sermon";
    const ext = mime.startsWith("video/mp4") ? "mp4" : "webm";
    setAdBusy(true);
    try {
      for (let i = 0; i < styles.length; i++) {
        setStatus(`Recording video ${i + 1} of ${styles.length}: ${AD_STYLE_LABEL[styles[i]]} (${AD_SECONDS} seconds)`);
        const blob = await recordVideo(videoInput, styles[i], mime);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `video-${slug}-${styles[i]}.${ext}`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        await new Promise((r) => setTimeout(r, 400));
      }
      setStatus(`Done: ${styles.length} video${styles.length > 1 ? "s" : ""} downloaded (${styles.map((s) => AD_STYLE_LABEL[s]).join(", ")}).`);
    } catch (err) {
      console.error(err);
      setStatus("Could not record the video. Keep this tab open and try again.");
    } finally {
      setAdBusy(false);
    }
  }

  function pickStyle(key: string) {
    setStyleKey(key);
    setColors({ ...STYLES[key].colors });
    setPhotoMode("");
  }

  async function handlePdf(file?: File) {
    if (!file) return;
    setPdfName(file.name);
    setStatus("Reading program…");
    try {
      await loadPdfJs();
      const found = parseProgram(await extractFromPdf(file));
      setData((cur) => ({
        ...cur,
        title: found.title,
        dateText: found.dateText || cur.dateText,
        // The verse from the PDF is used only when no scripture is chosen from the list
        ...(scripture === "custom" ? { verseText: found.verseText, verseRef: found.verseRef } : {}),
      }));
      const missing = (["title", "verseRef", "dateText"] as const).filter((k) => !found[k]);
      setStatus(missing.length ? `Found most details. Please check: ${missing.join(", ")}.` : "Details found. Review them, then pick a style.");
    } catch (err) {
      console.error(err);
      setStatus("Could not read this PDF. If it is a scanned image, type the details below.");
     
    }
  }

  function handlePhoto(file?: File) {
    if (!file) return;
    setPhotoName(file.name);
    const img = new Image();
    img.onload = () => setPhoto(img);
    img.onerror = () => { setStatus("That image could not be opened."); };
    img.src = URL.createObjectURL(file);
  }

  function download(type: "image/jpeg" | "image/png") {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ext = type === "image/png" ? "png" : "jpg";
    const name = (data.title.trim() || "sermon").slice(0, 40).replace(/[^\w]+/g, "-").replace(/^-|-$/g, "");
    canvas.toBlob((blob) => {
      if (!blob) return;
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `thumbnail-${name}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }, type, 0.92);
  }

  const setField = (k: keyof Data) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setData((cur) => ({ ...cur, [k]: e.target.value }));

  return (
    <>
      <NavBar />
    <main className="th lt">
      <h1 className="sr-only">Sermon thumbnail</h1>

      <div className="th-grid">
        <section className="th-card">
          <h2>1. Program PDF</h2>
          <label className="th-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); handlePdf(e.dataTransfer.files[0]); }}>
            <strong>Drop the program PDF here</strong>
            <small>or click to choose a file</small>
            <input type="file" accept="application/pdf" onChange={(e) => handlePdf(e.target.files?.[0])} />
          </label>
          {pdfName && <div className="th-file">{pdfName}</div>}

          <h2>2. Details</h2>
          <label htmlFor="th-sermon-title">Sermon title</label>
          <textarea id="th-sermon-title" className="th-field" rows={2} value={data.title} onChange={setField("title")} />
          <label htmlFor="th-scripture">Scripture</label>
          <select id="th-scripture" className="th-field" value={scripture} onChange={(e) => chooseScripture(e.target.value)}>
            {programDraft && <option value="program">Today’s scripture (from the program)</option>}
            {listedStudies.length > 0 && <optgroup label="Saved scriptures">
              {listedStudies.map((st) => <option key={st.id} value={st.id}>{st.label}</option>)}
            </optgroup>}
            <option value="custom">Type or read from the PDF</option>
          </select>
          <label htmlFor="th-verse-text">Verse text</label>
          <textarea id="th-verse-text" className="th-field" rows={3} value={data.verseText} onChange={setField("verseText")} />
          <label htmlFor="th-verse-reference">Verse reference</label>
          <input id="th-verse-reference" className="th-field" value={data.verseRef} placeholder="John 3:16" onChange={setField("verseRef")} />
          <label htmlFor="th-service-date">Service date</label>
          <select id="th-service-date" className="th-field" value={dateChoice} onChange={(e) => {
            setDateChoice(e.target.value);
            if (e.target.value === "this") setData((cur) => ({ ...cur, dateText: sundayText(0) }));
            if (e.target.value === "next") setData((cur) => ({ ...cur, dateText: sundayText(1) }));
          }}>
            <option value="this">This Sunday ({sundayText(0).replace(/^\w+, /, "").replace(/, \d{4}$/, "")})</option>
            <option value="next">Next Sunday ({sundayText(1).replace(/^\w+, /, "").replace(/, \d{4}$/, "")})</option>
            <option value="custom">Custom (type below)</option>
          </select>
          <label htmlFor="th-date">Date</label>
          <input id="th-date" className="th-field" value={data.dateText} placeholder="Sunday, November 9, 2026" onChange={(e) => { setDateChoice("custom"); setData((cur) => ({ ...cur, dateText: e.target.value })); }} />
          <label htmlFor="th-pastor">Pastor</label>
          <select id="th-pastor" className="th-field" value={pastorChoice} onChange={(e) => {
            setPastorChoice(e.target.value);
            if (e.target.value !== "custom") setData((cur) => ({ ...cur, pastor: e.target.value }));
          }}>
            <option value={JOHN}>{JOHN}</option>
            <option value="custom">Custom (type below)</option>
          </select>
          <label htmlFor="th-pastor-name">Pastor name</label>
          <input id="th-pastor-name" className="th-field" value={data.pastor} placeholder="Pastor name" onChange={(e) => { setPastorChoice("custom"); setField("pastor")(e); }} />
          <label htmlFor="th-church-name">Church name (optional)</label>
          <input id="th-church-name" className="th-field" value={data.church} placeholder="Church name" onChange={setField("church")} />

          <h2>3. Pastor photo</h2>
          <label className="th-drop" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); handlePhoto(e.dataTransfer.files[0]); }}>
            <strong>Drop a photo here</strong>
            <small>JPG or PNG, face centered works best</small>
            <input type="file" accept="image/*" onChange={(e) => handlePhoto(e.target.files?.[0])} />
          </label>
          {photoName && <div className="th-file">{photoName}</div>}

          <h2>4. Design</h2>
          <label htmlFor="th-style">Style</label>
          <select id="th-style" className="th-field" value={styleKey} onChange={(e) => pickStyle(e.target.value)}>
            {styleKeys.map((k) => <option key={k} value={k}>{STYLES[k].label}</option>)}
          </select>
          <label htmlFor="th-photo-effect">Photo effect</label>
          <select id="th-photo-effect" className="th-field" value={photoMode} onChange={(e) => setPhotoMode(e.target.value)}>
            <option value="">Style default</option>
            <option value="circle">Circle with ring</option>
            <option value="arch">Arch window</option>
            <option value="rect">Plain rectangle</option>
            <option value="duotone">Navy duotone, fade bottom</option>
            <option value="fade-left">Fade into background (left edge)</option>
            <option value="fade-bottom">Fade into background (bottom)</option>
            <option value="fade-edges">Soft fade on all edges</option>
          </select>
          <label className="th-check"><input type="checkbox" checked={cinematic} onChange={(e) => setCinematic(e.target.checked)} /> Cinematic look (grade, vignette, grain, bars)</label>

          <details>
            <summary>Colors</summary>
            <div className="th-colors">
              <label>Background <input type="color" value={colors.bg} onChange={(e) => setColors({ ...colors, bg: e.target.value })} /></label>
              <label>Text <input type="color" value={colors.text} onChange={(e) => setColors({ ...colors, text: e.target.value })} /></label>
              <label>Highlight <input type="color" value={colors.hi} onChange={(e) => setColors({ ...colors, hi: e.target.value })} /></label>
            </div>
          </details>

          <h2>5. Video</h2>
          <div className="th-ad-note">The video uses the design, text, colours and photo above, at 1920 × 1080, 12 seconds, 30 fps. Each video in a batch gets a different entry style, picked at random. Everything arrives by 4.2 s, holds, leaves from 8.6 s, and fades to black at the end.</div>
        </section>

        <section className="th-card th-preview">
          <h2>Preview (1280 × 720)</h2>
          <canvas className="th-main" role="img" aria-label="Thumbnail preview" ref={canvasRef} width={W} height={H} />
          <div className="th-btns">
            <button className="th-btn primary" onClick={() => download("image/jpeg")}>Download JPG</button>
            <button className="th-btn secondary" onClick={() => download("image/png")}>Download PNG</button>
          </div>
          <div className="th-gallery-label">Compare styles (uses your current text and photo)</div>
          <div className="th-gallery">
            {styleKeys.map((k) => (
              <button key={k} aria-pressed={k === styleKey} className={`th-mini${k === styleKey ? " active" : ""}`} onClick={() => pickStyle(k)}>
                <canvas ref={(el) => { miniRefs.current[k] = el; }} width={320} height={180} />
                {STYLES[k].label}
              </button>
            ))}
          </div>

          <h2>Video ad preview (1920 × 1080)</h2>
          <canvas className="th-ad-canvas" role="img" aria-label="Video preview" ref={adCanvasRef} width={VW} height={VH} />
          <input className="th-scrub" type="range" min={0} max={AD_SECONDS} step={0.1} value={scrub} onChange={(e) => { setPlaying(false); setScrub(Number(e.target.value)); }} aria-label="Preview time" />
          <div className="th-ad-row">
            <button className="th-btn secondary" onClick={() => { if (!playing && scrub >= AD_SECONDS) setScrub(0); setPlaying(!playing); }}>
              {playing ? "Pause" : scrub >= AD_SECONDS ? "Replay" : "Play"}
            </button>
            <span className="th-ad-note">{scrub.toFixed(1)} s</span>
            <select className="th-field" value={previewStyle} onChange={(e) => setPreviewStyle(e.target.value as AdStyle)} aria-label="Preview entry style">
              {AD_STYLES.map((k) => <option key={k} value={k}>{AD_STYLE_LABEL[k]}</option>)}
            </select>
          </div>
          <div className="th-ad-row">
            <select className="th-field" value={batchCount} onChange={(e) => setBatchCount(Number(e.target.value))} aria-label="Number of videos">
              {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n} video{n > 1 ? "s" : ""}</option>)}
            </select>
            <button className="th-btn primary" disabled={adBusy} onClick={downloadAdVideos}>
              {adBusy ? "Recording…" : batchCount > 1 ? `Download ${batchCount} videos` : "Download video"}
            </button>
          </div>
          <div className="th-ad-note">Each video records in real time (12 seconds). Keep this tab open and visible while the batch records.</div>
        </section>
      </div>
    </main>
    </>
  );
}
