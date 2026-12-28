import { useEffect, useState, type ReactNode } from "react";
import NavBar from "../components/NavBar";
import { useChurch } from "../lib/church";
import { type Lines } from "../lib/orderLines";
import { usePastor } from "../lib/pastor";
import { loadPrayerRequests, type PrayerRequest } from "../lib/prayer";
import { parseItems } from "../lib/servicePresentation";
import { supabase } from "../lib/supabase";
import { toast } from "../lib/toast";
import VisSwitch from "../components/VisSwitch";
import { addTitleToProgram, loadSermonPlans, saveSermonPlan, upcomingSundays, type SermonPlan } from "../lib/sermonPlan";
import { cacheGet, cacheSet } from "../lib/pastorCache";
import AdaptiveHint from "../components/AdaptiveHint";
import { useAdaptiveField } from "../lib/adaptive/useAdaptiveField";

// Pastor page (#pastor), for members marked Pastor on the Team page (supabase/pastors.sql). One calm feed of glass cards
// with a floating bottom menu: This Sunday (the sermon, and the prayer requests open on the Prayer page), My work, Plan.
// Prayer is handled on the Prayer page (#prayer), where pastors mark requests prayed. Approved sample: gemini-code-1796178839079.html
// (oceanic teal-navy and mist-teal). Colours come from the --ps-* tokens in index.css.

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const hello = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };

interface Sunday { date: string; sermon: string }
type View = "work" | "sunday" | "plan";
// The bottom menu (Pastor page only). Only the active tab shows its label.
const DOCK: { v: View; label: string; icon: ReactNode }[] = [
  { v: "work", label: "My work", icon: <path d="M6 4h9l4 4v12H6zM15 4v4h4M9 13h7M9 17h5" /> },
  { v: "plan", label: "Plan", icon: <path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /> },
  { v: "sunday", label: "Sunday", icon: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M9 3v4M15 3v4" /></> },
];

// Sermon planner: a Sunday's status from what is filled in
const PLAN_LABEL = { ready: "Ready", need: "Needs work", empty: "Empty" } as const;
const planStatus = (p?: SermonPlan) => (!p || (!p.title && !p.passage) ? "empty" : p.title && p.passage ? "ready" : "need");
const fmtDay = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(iso + "T12:00").toLocaleDateString(undefined, opts);
interface Work { id: string; kind: "study" | "presentation"; title: string; updated: string; private: boolean }

// The sermon title from a program's Order of Worship (typed lines, or older rows)
function sermonOf(data: unknown): string {
  const d = (data ?? {}) as { lines?: Lines; rows?: { item: string; detail: string }[] };
  if (d.lines) return parseItems(d.lines).find((it) => /message|sermon|preach/i.test(it.name))?.subs[0]?.text ?? "";
  return (d.rows ?? []).find((r) => /message|sermon|preach/i.test(r.item))?.detail.trim() ?? "";
}

export default function Pastor() {
  const church = useChurch();
  const cur = church.current;
  const me = church.session?.user.id ?? "";
  const pastor = usePastor();
  const cid = cur?.status === "active" ? cur.id : "";
  const [prayers, setPrayers] = useState<PrayerRequest[] | null>(null);
  const [setup, setSetup] = useState(true);
  const [sunday, setSunday] = useState<Sunday | null>(null);
  const [work, setWork] = useState<Work[] | null>(null);
  const [busyWork, setBusyWork] = useState("");
  const [view, setView] = useState<View>("sunday");
  const [upcoming] = useState(() => upcomingSundays(6));
  const [planDate, setPlanDate] = useState(() => upcomingSundays(6)[0]);
  const [plans, setPlans] = useState<SermonPlan[] | null>(null);
  const [planErr, setPlanErr] = useState("");
  const [draft, setDraft] = useState({ title: "", passage: "", series: "", notes: "" });
  const [planMsg, setPlanMsg] = useState("");
  const [planSaving, setPlanSaving] = useState(false);
  // True when the last refresh failed and the saved copy is on screen
  const [offline, setOffline] = useState(false);

  useEffect(() => { document.title = "Pastor · Church Tools"; }, []);

  // Show the saved copy at once; the fresh copy from the server replaces it when it arrives
  useEffect(() => {
    if (!cid || !me) return;
    setPrayers(cacheGet<PrayerRequest[]>(`prayers|${cid}|${me}`) ?? null);
    setSunday(cacheGet<Sunday | null>(`sunday|${cid}`) ?? null);
    setWork(cacheGet<Work[]>(`work|${me}`) ?? null);
  }, [cid, me]);

  useEffect(() => {
    if (!supabase || !cid || !me || !pastor.isPastor) return;
    const sb = supabase;
    let live = true;
    void loadPrayerRequests(cid).then((r) => {
      if (!live) return;
      if (r.error) { setOffline(true); setPrayers((l) => l ?? []); return; }
      setOffline(false);
      setPrayers(r.data);
      cacheSet(`prayers|${cid}|${me}`, r.data);
      // Without prayer-feedback.sql the rows have no prayed_at at all
      setSetup(!r.data.length || r.data.some((p) => p.prayed_at !== undefined));
    });
    // The next Sunday's program. Its sermon is the typed line, or else the title from the Sermon Plan (the same entry)
    void sb.from("programs").select("service_date, data").eq("church_id", cid).gte("service_date", isoDay(new Date()))
      .order("service_date").limit(1).then(async ({ data, error }) => {
        if (!live || error) return;
        const p = (data ?? [])[0] as { service_date: string; data: unknown } | undefined;
        if (!p) { setSunday(null); cacheSet(`sunday|${cid}`, null); return; }
        const typed = sermonOf(p.data);
        const planned = typed ? "" : (await loadSermonPlans(cid, [p.service_date])).rows[0]?.title ?? "";
        if (!live) return;
        const next: Sunday = { date: p.service_date, sermon: typed || planned };
        setSunday(next);
        cacheSet(`sunday|${cid}`, next);
      });
    void Promise.all([
      sb.from("scripture_studies").select("id, study_title, updated_at, private").eq("owner_id", me).order("updated_at", { ascending: false }).limit(5),
      sb.from("presentations").select("id, title, updated_at, private").eq("owner_id", me).order("updated_at", { ascending: false }).limit(5),
    ]).then(([s, pr]) => {
      if (!live || (s.error && pr.error)) return;
      const list: Work[] = [
        ...((s.data ?? []) as { id: string; study_title: string; updated_at: string; private?: boolean }[])
          .map((r) => ({ id: r.id, kind: "study" as const, title: r.study_title || "Untitled study", updated: r.updated_at, private: !!r.private })),
        ...((pr.data ?? []) as { id: string; title: string; updated_at: string; private?: boolean }[])
          .map((r) => ({ id: r.id, kind: "presentation" as const, title: r.title || "Untitled presentation", updated: r.updated_at, private: !!r.private })),
      ].sort((a, b) => b.updated.localeCompare(a.updated)).slice(0, 5);
      setWork(list);
      cacheSet(`work|${me}`, list);
    });
    return () => { live = false; };
  }, [cid, me, pastor.isPastor]);

  // The planner's six Sundays, loaded when the Plan tab opens
  useEffect(() => {
    if (view !== "plan" || !cid || !pastor.isPastor) return;
    let live = true;
    setPlans(cacheGet<SermonPlan[]>(`plans|${cid}`) ?? null);
    void loadSermonPlans(cid, upcoming).then((r) => {
      if (!live) return;
      if (!r.error) cacheSet(`plans|${cid}`, r.rows);
      setPlans(r.error ? (cacheGet<SermonPlan[]>(`plans|${cid}`) ?? r.rows) : r.rows);
      setPlanErr(r.error);
      const pl = r.rows.find((x) => x.service_date === planDate);
      setDraft({ title: pl?.title ?? "", passage: pl?.passage ?? "", series: pl?.series ?? "", notes: pl?.notes ?? "" });
    });
    return () => { live = false; };
  }, [view, cid, pastor.isPastor]);

  // The series being preached lately, offered as a button on a Sunday that has none (lib/adaptive)
  const savedSeries = (plans ?? []).find((x) => x.service_date === planDate)?.series ?? "";
  const seriesHint = useAdaptiveField("sermon.series", plans && !planErr && !savedSeries ? "any" : null, {
    value: draft.series, setValue: (series) => setDraft((d) => ({ ...d, series })), form: planDate,
  });

  function pickPlan(date: string) {
    const pl = (plans ?? []).find((x) => x.service_date === date);
    setPlanDate(date);
    setDraft({ title: pl?.title ?? "", passage: pl?.passage ?? "", series: pl?.series ?? "", notes: pl?.notes ?? "" });
    setPlanMsg("");
  }
  async function savePlan() {
    if (!cid || !me) return;
    const plan: SermonPlan = { service_date: planDate, title: draft.title.trim(), passage: draft.passage.trim(), series: draft.series.trim(), notes: draft.notes.trim() };
    setPlanSaving(true);
    const err = await saveSermonPlan(cid, plan, me);
    setPlanSaving(false);
    if (err) { setPlanMsg(err); toast(`Could not save the plan: ${err}`, true); return; }
    if (plan.series !== savedSeries) seriesHint.record(plan.series);
    const nextPlans = [...(plans ?? []).filter((x) => x.service_date !== planDate), plan];
    setPlans(nextPlans);
    cacheSet(`plans|${cid}`, nextPlans);
    setPlanMsg("Saved");
    toast("Sermon plan saved");
    // The same title goes under the Message item of that Sunday's program, when the program has none yet
    void addTitleToProgram(cid, planDate, plan.title);
    setSunday((s) => (s && s.date === planDate && !s.sermon.trim() ? { ...s, sermon: plan.title } : s));
  }

  // Team or Only me for one of my studies or presentations (the same column the Scripture and Presentations pages set)
  async function setWorkPrivate(w: Work, on: boolean) {
    if (!supabase) return;
    setBusyWork(w.id);
    const table = w.kind === "study" ? "scripture_studies" : "presentations";
    const { data: hit, error } = await supabase.from(table).update({ private: on }).eq("id", w.id).select("id");
    setBusyWork("");
    if (error) {
      toast(/private/.test(error.message) && /column/i.test(error.message) ? "Only me isn't switched on yet. Ask the person who looks after the app." : "That didn't work. Check the connection and try again.", true);
      return;
    }
    if (!hit?.length) { toast("That didn't work. Check the connection and try again.", true); return; }
    const next = (work ?? []).map((x) => (x.id === w.id && x.kind === w.kind ? { ...x, private: on } : x));
    setWork(next);
    cacheSet(`work|${me}`, next);
    toast(on ? "Only you can see this now." : "Shared with the team.");
  }

  let gate: ReactNode = null;
  if (church.ready && !church.session) gate = <p className="ps-note">Sign in to see the Pastor page.</p>;
  else if (church.ready && !cid) gate = <p className="ps-note">The Pastor page belongs to a church. Join or start one on the <a href="/#team">Team page</a>.</p>;
  else if (pastor.ready && pastor.missing) gate = <p className="ps-note">The Pastor tag is not set up yet. Run supabase/pastors.sql in the Supabase SQL editor.</p>;
  else if (pastor.ready && !pastor.isPastor) gate = <p className="ps-note">This page is for pastors. An admin can mark you as Pastor on the <a href="/#team">Team page</a>.</p>;

  // Open requests no pastor has prayed for yet: counted on this page, listed on the Prayer page
  const open = (prayers ?? []).filter((p) => p.status === "open" && !p.prayed_at);

  const sunDate = sunday ? new Date(sunday.date + "T12:00").toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" }) : "";
  const goView = (v: View) => { setView(v); window.scrollTo({ top: 0 }); };
  // Phones: the tab bar closes after a tab is chosen, and a Menu button brings it back

  return (
    <>
      <NavBar />
      <main className="ps">
        {gate ?? (!pastor.ready ? <p className="ps-empty ps-card">Loading…</p> : (
          <>
            <header className="ps-head">
              <p className="ps-date">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
              <h1>{hello()}</h1>
            </header>
            {offline && <p className="ps-offline ps-card" role="status">Couldn’t refresh. Showing the last saved copy.</p>}
            {!setup && <p className="ps-note ps-card">To mark requests as prayed, run supabase/prayer-feedback.sql in the Supabase SQL editor.</p>}

            {view === "work" && (
              <section className="ps-view" aria-labelledby="ps-work-h">
                <h2 id="ps-work-h">My work</h2>
                {work === null ? <p className="ps-empty ps-card">Loading…</p> : work.length ? (
                  <ul className="ps-cards">
                    {work.map((w) => (
                      <li key={`${w.kind}-${w.id}`} className="ps-row ps-card">
                        <a className="ps-work-link" href={w.kind === "presentation" ? `/#builder:${w.id}` : `/#scripture:${w.id}`}>
                          <b>{w.title}</b>
                          <span>{w.kind === "study" ? "Scripture study" : "Presentation"}</span>
                        </a>
                        <VisSwitch isPrivate={w.private} canChange busy={busyWork === w.id} what={w.title} onChange={(on) => void setWorkPrivate(w, on)} />
                      </li>
                    ))}
                  </ul>
                ) : <p className="ps-empty ps-card">Your scripture studies and presentations show here.</p>}
              </section>
            )}

            {view === "plan" && (
              <section className="ps-view" aria-labelledby="ps-plan-h">
                <h2 id="ps-plan-h">Sermon planner</h2>
                {planErr && <p className="ps-note ps-card">The planner needs supabase/sermon-plans.sql. Run it in the Supabase SQL editor. ({planErr})</p>}
                {(() => {
                  const nd = upcoming[0];
                  const np = (plans ?? []).find((x) => x.service_date === nd);
                  const left = [np?.title, np?.passage, np?.notes].filter((v) => !v?.trim()).length;
                  return (
                    <div className="ps-card ps-next">
                      <span className="ps-next-k">Next up</span>
                      <span className="ps-next-t">{fmtDay(nd, { weekday: "long", month: "short", day: "numeric" })}: {np?.title || "Sermon title still needed"}</span>
                      <span className="ps-next-m">{np?.passage ? (left ? `Passage set · ${left} ${left === 1 ? "thing" : "things"} left` : "All set") : "Passage needed"}</span>
                    </div>
                  );
                })()}
                <div className="ps-plan-main">
                <ul className="ps-cards ps-plan-strip">
                  {upcoming.map((date) => {
                    const pl = (plans ?? []).find((x) => x.service_date === date);
                    const st = planStatus(pl);
                    return (
                      <li key={date}>
                        <button type="button" className="ps-plan-row" aria-current={planDate === date ? "true" : undefined} onClick={() => pickPlan(date)}>
                          <span className="ps-plan-day">{fmtDay(date, { weekday: "short", month: "short", day: "numeric" })}</span>
                          <span className="ps-plan-txt"><b>{pl?.title || "No title yet"}</b><span>{pl?.passage || "No passage yet"}</span></span>
                          <span className={`ps-plan-st ps-plan-${st}`}>{PLAN_LABEL[st]}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
                <div className="ps-card ps-plan-edit">
                  <h3>Sunday, {fmtDay(planDate, { month: "long", day: "numeric" })}</h3>
                  <label className="ps-lab" htmlFor="pl-title">Sermon title</label>
                  <input id="pl-title" className="ps-field" value={draft.title} maxLength={200} placeholder="Add a title" onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
                  <label className="ps-lab" htmlFor="pl-passage">Passage</label>
                  <input id="pl-passage" className="ps-field" value={draft.passage} maxLength={200} placeholder="Book chapter:verses" onChange={(e) => setDraft({ ...draft, passage: e.target.value })} />
                  <label className="ps-lab" htmlFor="pl-series">Series</label>
                  <input id="pl-series" className="ps-field" value={draft.series} maxLength={200} placeholder="Series name, if any" onChange={(e) => setDraft({ ...draft, series: e.target.value })} />
                  {seriesHint.mode && <div className="adh-row"><AdaptiveHint field={seriesHint} name="series" /></div>}
                  <label className="ps-lab" htmlFor="pl-notes">Notes</label>
                  <textarea id="pl-notes" className="ps-field ps-area" value={draft.notes} maxLength={4000} placeholder="Ideas, illustrations, things to follow up" onChange={(e) => setDraft({ ...draft, notes: e.target.value })} />
                  <ul className="ps-check" aria-label="Before Sunday">
                    {[["Title", draft.title], ["Passage", draft.passage], ["Notes", draft.notes]].map(([name, val]) => (
                      <li key={name as string}>
                        <span className={`ps-dot ${(val as string).trim() ? "on" : ""}`} aria-hidden="true">✓</span>
                        {name as string}{(val as string).trim() ? "" : " still to do"}
                      </li>
                    ))}
                  </ul>
                  <div className="ps-acts">
                    <button type="button" className="ps-solid" onClick={() => void savePlan()} disabled={planSaving || !!planErr}>{planSaving ? "Saving…" : "Save"}</button>
                    {planMsg && <span className="ps-hint">{planMsg}</span>}
                  </div>
                </div>
                </div>
              </section>
            )}

            {view === "sunday" && (
              <section className="ps-view" aria-labelledby="ps-sun-h">
                <h2 id="ps-sun-h">This Sunday</h2>
                <div className="ps-card">
                  <p className="ps-who">{sunday ? sunDate : "No program yet"}</p>
                  <p className="ps-body ps-title">{sunday ? sunday.sermon || "Sermon not filled in yet" : "Start Sunday's program on the Program page."}</p>
                  <div className="ps-acts">
                    <a className="ps-solid" href="/#program">Open Program</a>
                    {sunday && <a className="ps-btn" href="/#service">Service Slides</a>}
                  </div>
                </div>
                <div className="ps-card">
                  <p className="ps-who">Prayer requests</p>
                  <p className="ps-body">{open.length ? `${open.length} ${open.length === 1 ? "request" : "requests"} to pray for.` : "Everyone has been prayed for."}</p>
                  <div className="ps-acts">
                    <a className="ps-solid" href="/#prayer">Open Prayer</a>
                  </div>
                </div>
              </section>
            )}

            <nav className="ps-dock" aria-label="Pastor">
              {DOCK.map((d) => {
                const active = view === d.v;
                return (
                  <button key={d.v} type="button" aria-current={active ? "page" : undefined} onClick={() => goView(d.v)} aria-label={d.label}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">{d.icon}</svg>
                    <span className="ps-lbl" aria-hidden="true">{d.label}</span>
                  </button>
                );
              })}
            </nav>
          </>
        ))}
      </main>
    </>
  );
}
