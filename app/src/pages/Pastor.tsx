import { useEffect, useState, type ReactNode } from "react";
import NavBar from "../components/NavBar";
import { useChurch } from "../lib/church";
import { type Lines } from "../lib/orderLines";
import { usePastor } from "../lib/pastor";
import { loadPrayerRequests, markPrayed, MAX_NOTE, unmarkPrayed, type PrayerRequest } from "../lib/prayer";
import { parseItems } from "../lib/servicePresentation";
import { supabase } from "../lib/supabase";
import { toast } from "../lib/toast";
import { loadSermonPlans, saveSermonPlan, upcomingSundays, type SermonPlan } from "../lib/sermonPlan";
import { cacheGet, cacheSet } from "../lib/pastorCache";

// Pastor page (#pastor), for members marked Pastor on the Team page (supabase/pastors.sql). One calm feed of glass cards
// with a floating bottom menu: Pray (Sunday card, a search, the Pastors-only filter, then open requests no pastor has
// prayed for, with "I prayed" and an optional note the sender sees in Nau Mpro; supabase/prayer-feedback.sql), Prayed
// (last two weeks, Undo), My work and Sunday. Approved sample: gemini-code-1796178839079.html (oceanic teal-navy and
// mist-teal). Colours come from the --ps-* tokens in index.css.

const isoDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ago = (iso: string) => {
  const min = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 60) return min <= 1 ? "just now" : `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "yesterday" : d < 7 ? `${d} days ago` : new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
};
const hello = () => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; };
const WEEK2 = 14 * 86400e3;
const LONG = 150;

interface Sunday { date: string; sermon: string }
type View = "pray" | "prayed" | "work" | "sunday" | "plan";
// The bottom menu (Pastor page only). Only the active tab shows its label.
const DOCK: { v: View; label: string; icon: ReactNode }[] = [
  { v: "pray", label: "Pray", icon: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /> },
  { v: "prayed", label: "Prayed", icon: <path d="M5 12.5l4.5 4.5L19 7.5" /> },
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

const initials = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.length ? parts.map((s) => s[0].toUpperCase()).join("") : "?";
};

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
  const [noteFor, setNoteFor] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState("");
  const [view, setView] = useState<View>("pray");
  const [expanded, setExpanded] = useState("");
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
    void sb.from("programs").select("service_date, data").eq("church_id", cid).gte("service_date", isoDay(new Date()))
      .order("service_date").limit(1).then(({ data, error }) => {
        if (!live || error) return;
        const p = (data ?? [])[0] as { service_date: string; data: unknown } | undefined;
        const next: Sunday | null = p ? { date: p.service_date, sermon: sermonOf(p.data) } : null;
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
    const nextPlans = [...(plans ?? []).filter((x) => x.service_date !== planDate), plan];
    setPlans(nextPlans);
    cacheSet(`plans|${cid}`, nextPlans);
    setPlanMsg("Saved");
    toast("Sermon plan saved");
  }

  async function prayed(p: PrayerRequest, withNote = "") {
    setBusy(p.id);
    const err = await markPrayed(p.id, withNote);
    setBusy("");
    if (err) { toast(err, true); return; }
    const nextPrayers = (prayers ?? []).map((x) => (x.id === p.id ? { ...x, prayed_at: new Date().toISOString(), prayed_by: me, pastor_note: withNote.trim() } : x));
    setPrayers(nextPrayers);
    cacheSet(`prayers|${cid}|${me}`, nextPrayers);
    setNoteFor(""); setNote("");
    toast(withNote.trim() ? "Prayed, and your note was sent" : "Marked as prayed");
  }
  async function undo(p: PrayerRequest) {
    const err = await unmarkPrayed(p.id);
    if (err) { toast(err, true); return; }
    const nextPrayers = (prayers ?? []).map((x) => (x.id === p.id ? { ...x, prayed_at: null, prayed_by: null, pastor_note: "" } : x));
    setPrayers(nextPrayers);
    cacheSet(`prayers|${cid}|${me}`, nextPrayers);
  }

  let gate: ReactNode = null;
  if (church.ready && !church.session) gate = <p className="ps-note">Sign in to see the Pastor page.</p>;
  else if (church.ready && !cid) gate = <p className="ps-note">The Pastor page belongs to a church. Join or start one on the <a href="/#team">Team page</a>.</p>;
  else if (pastor.ready && pastor.missing) gate = <p className="ps-note">The Pastor tag is not set up yet. Run supabase/pastors.sql in the Supabase SQL editor.</p>;
  else if (pastor.ready && !pastor.isPastor) gate = <p className="ps-note">This page is for pastors. An admin can mark you as Pastor on the <a href="/#team">Team page</a>.</p>;

  const open = (prayers ?? []).filter((p) => p.status === "open" && !p.prayed_at);
  const done = (prayers ?? []).filter((p) => p.prayed_at && Date.now() - new Date(p.prayed_at).getTime() < WEEK2);
  const who = (p: PrayerRequest) => p.name || "Anonymous";

  const shownOpen = open;
  const shownDone = done;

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

            {view === "pray" && (
              <section className="ps-view" aria-labelledby="ps-today">
                <button type="button" className="ps-card ps-sun" onClick={() => goView("sunday")}>
                  <span className="ps-chead">
                    <span className="ps-mono" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20"><rect x="3" y="4" width="18" height="18" rx="3" /><path d="M16 2v4M8 2v4M3 10h18" /></svg></span>
                    <span className="ps-ttl"><b>{sunday ? sunDate : "This Sunday"}</b><span className="ps-sub">{sunday ? "Service" : "No program yet"}</span></span>
                    <span className="ps-stat">{sunday && sunday.sermon ? "Sermon ready" : "Sermon needed"}</span>
                  </span>
                  <span className="ps-copy">
                    <span className="ps-kick ps-kick-gold">{sunday && sunday.sermon ? "Sermon:" : "Sermon needed:"}</span>
                    {sunday ? (sunday.sermon || "Add the sermon title and passage in the program.") : "Start Sunday's program on the Program page."}
                    <span className="ps-inline">Open →</span>
                  </span>
                </button>

                <h2 id="ps-today">Pray today{open.length > 0 && <span className="ps-n">{open.length}</span>}</h2>
                {prayers === null ? <p className="ps-empty ps-card">Loading…</p> : shownOpen.length ? (
                  <ul className="ps-cards">
                    {shownOpen.map((p) => {
                      const long = p.body.length > LONG;
                      const isOpen = expanded === p.id;
                      return (
                        <li className="ps-card" key={p.id}>
                          <div className="ps-chead">
                            <span className="ps-mono" aria-hidden="true">{initials(who(p))}</span>
                            <span className="ps-ttl"><b>{who(p)}</b><span className="ps-sub">{ago(p.created_at)} · {p.pastors_only ? "Private" : "Congregation"}</span></span>
                            {p.pastors_only && <span className="ps-stat"><svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>Pastors</span>}
                          </div>
                          <p className={`ps-copy${long && !isOpen ? " ps-clamp" : ""}`}>
                            <span className="ps-kick ps-kick-mint">Prayer request:</span>{p.body}
                            {long && <> <button type="button" className="ps-inline ps-linkbtn" onClick={() => setExpanded(isOpen ? "" : p.id)}>{isOpen ? "Show less" : "Read more"}</button></>}
                          </p>
                          <form className="ps-foot" onSubmit={(e) => { e.preventDefault(); void prayed(p, noteFor === p.id ? note : ""); }}>
                            <label className="ps-pill-in">
                              <span className="ps-av" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15"><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg></span>
                              <input className="ps-field ps-input" value={noteFor === p.id ? note : ""} maxLength={MAX_NOTE} disabled={!setup}
                                placeholder="Send an encouragement…" aria-label={`Note to ${who(p)}`}
                                onFocus={() => { if (noteFor !== p.id) { setNoteFor(p.id); setNote(""); } }}
                                onChange={(e) => { setNoteFor(p.id); setNote(e.target.value); }}
                                onKeyDown={(e) => { if (e.key === "Escape") { setNoteFor(""); setNote(""); } }} />
                            </label>
                            <button type="submit" className="ps-pray" disabled={busy === p.id || !setup}>
                              <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" /></svg>
                              I prayed
                            </button>
                          </form>
                          {noteFor === p.id && note.trim() && <p className="ps-hint">{p.source === "app" ? `${p.name || "The sender"} sees this in Nau Mpro.` : "Added by the team, so only the team sees this note."}</p>}
                        </li>
                      );
                    })}
                  </ul>
                ) : open.length ? <p className="ps-empty ps-card">No requests match this search or filter.</p>
                  : <p className="ps-empty ps-card">{(prayers ?? []).length ? "Everyone has been prayed for. Thank you." : "No prayer requests yet."}</p>}
              </section>
            )}

            {view === "prayed" && (
              <section className="ps-view" aria-labelledby="ps-prayed-h">
                <h2 id="ps-prayed-h">Prayed in the last two weeks</h2>
                {shownDone.length ? (
                  <ul className="ps-cards">
                    {shownDone.map((p) => (
                      <li className="ps-row ps-card" key={p.id}>
                        <b>{who(p)}</b>
                        <button className="ps-linkbtn" onClick={() => void undo(p)}>Undo</button>
                        <span>{p.body}</span>
                        {p.pastor_note && <q>{p.pastor_note}</q>}
                      </li>
                    ))}
                  </ul>
                ) : <p className="ps-empty ps-card">{done.length ? "No requests match this search." : "Nothing yet. Requests you pray for show here."}</p>}
              </section>
            )}

            {view === "work" && (
              <section className="ps-view" aria-labelledby="ps-work-h">
                <h2 id="ps-work-h">My work</h2>
                {work === null ? <p className="ps-empty ps-card">Loading…</p> : work.length ? (
                  <ul className="ps-cards">
                    {work.map((w) => (
                      <li key={`${w.kind}-${w.id}`}>
                        <a className="ps-row ps-card" href={w.kind === "presentation" ? `/#builder:${w.id}` : "/scripture/"}>
                          <b>{w.title}</b><span className="ps-tag">{w.private ? "Only me" : "Team"}</span>
                          <span>{w.kind === "study" ? "Scripture study" : "Presentation"}</span>
                        </a>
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
              </section>
            )}

            <nav className="ps-dock" aria-label="Pastor">
              {DOCK.map((d) => {
                const active = view === d.v;
                const count = d.v === "pray" && open.length > 0 ? ` (${open.length})` : "";
                return (
                  <button key={d.v} type="button" aria-current={active ? "page" : undefined} onClick={() => goView(d.v)} aria-label={`${d.label}${count}`}>
                    <svg viewBox="0 0 24 24" aria-hidden="true">{d.icon}</svg>
                    <span className="ps-lbl" aria-hidden="true">{d.label}{active ? count : ""}</span>
                    {d.v === "pray" && !active && open.length > 0 && <span className="ps-badge">{open.length}</span>}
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
