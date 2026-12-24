import { askConfirm } from "../lib/dialog";
import { useEffect, useMemo, useState } from "react";
import { canDeleteWork, saveChurchId, useChurch } from "../lib/church";
import { shownInChurch, useRecheck } from "../lib/access";
import { onAuthChange, supabase } from "../lib/supabase";
import NavBar from "../components/NavBar";
import VisSwitch from "../components/VisSwitch";
import { toast } from "../lib/toast";
import { flatten, type Item, type PresentationData, type Settings } from "./Builder";
import { PROJECTOR_KEY } from "./Projector";
import { downloadDeckPptx } from "../lib/pptx";
import { NOTHING_CHANGED } from "../lib/outbox";

// One saved presentation, as listed on this page
interface Row {
  id: string;
  title: string;
  updated: string;
  data: PresentationData;
  owner: string;      // who made it
  church?: string;
  private: boolean;   // Only me: seen only by the person who made it (supabase/plans-only-me.sql)
}

type SortBy = "modified" | "name" | "date";
// Which decks the list shows: everyone's (All), shared with the team, only the maker's (Only me), or with a real service date
type VisFilter = "all" | "team" | "private" | "scheduled";
const VIS_PILLS: [VisFilter, string][] = [["all", "All"], ["team", "Team"], ["private", "Only me"], ["scheduled", "Scheduled"]];

// The service date is kept inside the presentation data (no database change)
const serviceDateOf = (r: Row) => (typeof r.data.serviceDate === "string" ? r.data.serviceDate : "");
// A real service date: YYYY-MM-DD with a sensible year (empty dates and years like 0002 don't count)
const hasServiceDate = (r: Row) => {
  const d = serviceDateOf(r);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const y = Number(d.slice(0, 4));
  return y >= 2000 && y <= 2100;
};

// Counts shown in the list, worked out from the saved items (no new table or columns)
function countsOf(data: PresentationData) {
  const items: Item[] = data.items ?? [];
  const songs = items.filter((i) => i.kind === "song").length;
  const scripture = items.filter((i) => i.kind === "scripture").length;
  const custom = items.filter((i) => i.kind === "custom").length;
  const settings = data as Settings;
  const total = flatten(items, settings, 84).slides.length;
  return { songs, scripture, custom, total };
}

const dateText = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function Presentations() {
  const [rows, setRows] = useState<Row[]>([]);
  const [userId, setUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortBy>("modified");
  const [vis, setVis] = useState<VisFilter>("all");
  const [, setStatus] = useState("");
  const [, setError] = useState(false);
  const [busyId, setBusyId] = useState("");

  const say = (m: string, e = false) => { setStatus(m); setError(e); toast(m, e); };

  // Only me / Share with the team (only the person who made it can change this)
  async function setPrivate(row: Row, on: boolean) {
    if (!supabase) return;
    setBusyId(row.id);
    const { data: hit, error: err } = await supabase.from("presentations").update({ private: on }).eq("id", row.id).select("id");
    setBusyId("");
    if (!err && !hit?.length) { say(NOTHING_CHANGED, true); await load(); return; }
    if (err) { say(/private/.test(err.message) && /column/i.test(err.message) ? "Only me isn't switched on yet. Ask the person who looks after the app." : "That didn't work. Check the connection and try again.", true); return; }
    setRows((cur) => cur.map((x) => (x.id === row.id ? { ...x, private: on } : x)));
    say(on ? `"${row.title || "Untitled"}" is now only for you. Your team can't see it until you share it.` : `"${row.title || "Untitled"}" is shared with your team.`);
  }

  // Reads only the signed-in user's rows (RLS also restricts them to the owner)
  // quiet: a background re-read, so the list follows what others share or stop sharing
  async function load(quiet = false) {
    if (!supabase) { setLoading(false); return; }
    if (!quiet) setLoading(true);
    // "private" exists once plans-only-me.sql is run; before that the list loads without it
    let res = await supabase.from("presentations").select("id, title, updated_at, data, owner_id, church_id, private").order("updated_at", { ascending: false });
    if (res.error && /private/.test(res.error.message)) res = await supabase.from("presentations").select("id, title, updated_at, data, owner_id, church_id").order("updated_at", { ascending: false }) as typeof res;
    setLoading(false);
    if (res.error) { if (!quiet) say("Could not load presentations: " + res.error.message, true); return; }
    setRows((res.data || []).map((r) => ({ id: r.id, title: r.title, updated: r.updated_at, data: r.data as PresentationData, owner: r.owner_id ?? "", church: r.church_id ?? "", private: !!(r as { private?: boolean }).private })));
  }

  useEffect(() => {
    if (!supabase) { setLoading(false); return; }
    supabase.auth.getSession().then(({ data }) => {
      setUserId(data.session?.user.id ?? null);
      load();
    });
    const unsubAuth = onAuthChange((s) => {
      setUserId(s?.user.id ?? null);
      load();
    });
    return unsubAuth;
    // load() reads only; subscribing once is enough
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useRecheck(() => void load(true), !!userId);
  // The lists show the chosen church's presentations
  const churchId = useChurch().current?.id;
  const listed = useMemo(() => rows.filter((r) => shownInChurch(r.church, churchId)), [rows, churchId]);

  // Search by title and the visibility pill, then sort what is left
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = listed.filter((r) => {
      if (q && !r.title.toLowerCase().includes(q)) return false;
      if (vis === "team") return !r.private;
      if (vis === "private") return r.private;
      if (vis === "scheduled") return hasServiceDate(r);
      return true;
    });
    return list.sort((a, b) => {
      if (sortBy === "name") return a.title.localeCompare(b.title, undefined, { numeric: true });
      if (sortBy === "date") {
        // Latest service first; presentations without a date go last
        const da = serviceDateOf(a), db = serviceDateOf(b);
        if (!da && !db) return b.updated.localeCompare(a.updated);
        if (!da) return 1;
        if (!db) return -1;
        return db.localeCompare(da);
      }
      return b.updated.localeCompare(a.updated);
    });
  }, [listed, query, vis, sortBy]);

  const filtersOn = query.trim() !== "" || vis !== "all";
  const clearFilters = () => { setQuery(""); setVis("all"); };

  // ---------- Actions ----------
  // Open in Builder: the builder reads the id from the address (#builder:<id>) and restores everything
  function openInBuilder(id: string) {
    window.location.hash = `#builder:${id}`;
  }

  // Present: the same projector hand-off the builder uses
  function present(row: Row) {
    const deck = flatten(row.data.items ?? [], row.data as Settings, 84);
    try { localStorage.setItem(PROJECTOR_KEY, JSON.stringify(deck)); } catch { /* storage blocked */ }
    window.open(`${import.meta.env.BASE_URL}#projector`, "_blank");
  }

  // Download .pptx: the same slides, colours and formatting as Present
  function download(row: Row) {
    const deck = flatten(row.data.items ?? [], row.data as Settings, 84);
    downloadDeckPptx(deck, row.title);
  }

  // Duplicate: opens a small form for the copy's title and service date
  const [dupFor, setDupFor] = useState<Row | null>(null);
  const [dupTitle, setDupTitle] = useState("");
  const [dupDate, setDupDate] = useState("");
  function startDuplicate(row: Row) {
    setDupFor(row);
    setDupTitle(`${row.title} (copy)`);
    setDupDate(serviceDateOf(row));
  }

  // Creates an independent copy of the whole presentation, with its own title and date
  async function createCopy() {
    if (!dupFor) return;
    if (!supabase || !userId) { say("Sign in to duplicate presentations.", true); return; }
    if (!dupTitle.trim()) { say("Give the copy a title.", true); return; }
    setBusyId(dupFor.id);
    const copy = JSON.parse(JSON.stringify(dupFor.data)) as PresentationData;
    copy.serviceDate = dupDate || undefined;
    const { error: err } = await supabase
      .from("presentations")
      .insert({ title: dupTitle.trim(), data: copy, owner_id: userId, church_id: saveChurchId() });
    setBusyId("");
    if (err) { say("Could not duplicate: " + err.message, true); return; }
    say(`Copied "${dupFor.title}" as "${dupTitle.trim()}".`);
    setDupFor(null);
    await load();
  }

  // Sets or clears a presentation's service date
  async function setServiceDate(row: Row, date: string) {
    if (!supabase || !userId) { say("Sign in to change dates.", true); return; }
    const data = { ...row.data, serviceDate: date || undefined };
    const { data: hit, error: err } = await supabase.from("presentations").update({ data }).eq("id", row.id).select("id");
    if (!err && !hit?.length) { say(NOTHING_CHANGED, true); await load(); return; }
    if (err) { say("Could not save the date: " + err.message, true); return; }
    await load();
  }

  async function remove(row: Row) {
    if (!supabase || !userId) { say("Sign in to delete presentations.", true); return; }
    if (!(await askConfirm(`Delete "${row.title}"? This cannot be undone.`))) return;
    setBusyId(row.id);
    const { data: hit, error: err } = await supabase.from("presentations").delete().eq("id", row.id).select("id");
    setBusyId("");
    if (!err && !hit?.length) { say(NOTHING_CHANGED, true); await load(); return; }
    if (err) { say("Could not delete: " + err.message, true); return; }
    say(`Deleted "${row.title}".`);
    await load();
  }

  // ---------- Pieces ----------
  function Table({ list }: { list: Row[] }) {
    // Closes the "More" menu after one of its actions is chosen
    const closeMenu = (e: React.MouseEvent<HTMLButtonElement>) => {
      (e.currentTarget.closest("details") as HTMLDetailsElement | null)?.removeAttribute("open");
    };
    return (
      <div className="pl-table" role="table" aria-label="Presentations">
        <div className="pl-head" role="row">
          <span role="columnheader">Title</span>
          <span role="columnheader">Service date</span>
          <span role="columnheader">Last modified</span>
          <span role="columnheader">Songs</span>
          <span role="columnheader">Scripture</span>
          <span role="columnheader">Custom</span>
          <span role="columnheader">Slides</span>
          <span role="columnheader">Actions</span>
        </div>
        {list.map((r) => {
          const c = countsOf(r.data);
          const busy = busyId === r.id;
          return (
            <div className={`pl-row${r.private ? " is-private" : ""}`} role="row" key={r.id}>
              <span role="cell" className="pl-title" data-label="Title" title={r.private ? "Only you can see this." : undefined}>
                <strong title={r.title || "(untitled)"}>{r.title || "(untitled)"}</strong>
                <span className="pl-vis">
                  <VisSwitch isPrivate={r.private} canChange={r.owner === userId} busy={busy} what={r.title || "this presentation"} onChange={(on) => void setPrivate(r, on)} />
                </span>
              </span>
              <span role="cell" data-label="Service date">
                <input
                  type="date"
                  className={`pl-date${serviceDateOf(r) && !hasServiceDate(r) ? " is-bad" : ""}`}
                  value={serviceDateOf(r)}
                  onChange={(e) => setServiceDate(r, e.target.value)}
                  aria-label="Service date"
                  title={serviceDateOf(r) && !hasServiceDate(r) ? "Check the service year (outside 2000–2100)" : undefined}
                  disabled={!!busyId}
                />
              </span>
              <span role="cell" data-label="Last modified">{dateText(r.updated)}</span>
              <span role="cell" data-label="Songs">{c.songs}</span>
              <span role="cell" data-label="Scripture">{c.scripture}</span>
              <span role="cell" data-label="Custom">{c.custom}</span>
              <span role="cell" data-label="Slides">{c.total}</span>
              <span role="cell" className="pl-actions">
                <button className="primary small" onClick={() => openInBuilder(r.id)} disabled={busy} aria-label={`Open in Builder: ${r.title || "presentation"}`}>Open</button>
                <button className="secondary small" onClick={() => present(r)} disabled={busy || c.total === 0}>Present</button>
                <details className="pl-more">
                  <summary aria-label={`More actions for ${r.title || "this presentation"}`}>•••</summary>
                  <div className="pl-menu">
                    <button onClick={(e) => { closeMenu(e); download(r); }} disabled={busy || c.total === 0}>Download .pptx</button>
                    <button onClick={(e) => { closeMenu(e); startDuplicate(r); }} disabled={busy}>Duplicate</button>
                    {canDeleteWork(r) && <button className="danger" onClick={(e) => { closeMenu(e); remove(r); }} disabled={busy}>Delete</button>}
                  </div>
                </details>
              </span>
            </div>
          );
        })}
      </div>
    );
  }

  // ---------- Layout ----------
  const empty = !loading && listed.length === 0;

  return (
    <>
      <NavBar />
      <main className="pl-page lt">
        <header className="pl-top">
          <div>
            <h1 className="sr-only">Presentations</h1>
          </div>
          <button className="primary" onClick={() => { window.location.hash = "#builder"; }}>New presentation</button>
        </header>

        {!supabase && <p className="status error">Saving needs the Supabase settings in app/.env.local.</p>}
        {supabase && !userId && !loading && (
          <p className="status">Sign in on the Lyrics page to see your presentations.</p>
        )}

        {loading && <p className="empty">Loading presentations…</p>}

        {empty && userId && (
          <div className="pl-empty">
            <h2>No presentations saved yet</h2>
            <p>A presentation is one order of songs, scripture and your own slides. Create one in the Presentation Builder, then save it to see it here.</p>
            <button onClick={() => { window.location.hash = "#builder"; }}>Create a presentation</button>
          </div>
        )}

        {!empty && listed.length > 0 && (
          <>
            <section className="pl-section pl-all">
              <div className="pl-tools">
                <h2>All presentations</h2>
                <p className="pl-count tabular-nums" aria-live="polite">{listed.length} {listed.length === 1 ? "deck" : "decks"} · {filtered.length} shown</p>
                <div className="pl-pills" role="group" aria-label="Show">
                  {VIS_PILLS.map(([k, label]) => (
                    <button key={k} type="button" className={`pl-pill${vis === k ? " on" : ""}`} aria-pressed={vis === k} onClick={() => setVis(k)}>{label}</button>
                  ))}
                </div>
                <input type="search" placeholder="Search by title" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search by title" />
                <label className="pl-sort">Sort by
                  <select value={sortBy} onChange={(e) => setSortBy(e.target.value as SortBy)}>
                    <option value="modified">Last modified</option>
                    <option value="date">Service date</option>
                    <option value="name">Name (A–Z)</option>
                  </select>
                </label>
              </div>
              {dupFor && (
                <div className="pl-dup">
                  <strong>Copy "{dupFor.title}"</strong>
                  <input value={dupTitle} onChange={(e) => setDupTitle(e.target.value)} aria-label="Copy title" placeholder="New title" />
                  <input type="date" value={dupDate} onChange={(e) => setDupDate(e.target.value)} aria-label="Copy service date" />
                  <button className="primary small" onClick={createCopy} disabled={!!busyId}>Create copy</button>
                  <button className="secondary small" onClick={() => setDupFor(null)}>Cancel</button>
                </div>
              )}
              {filtered.length === 0 && (
                <div className="pl-nomatch">
                  <p>No presentations match{query.trim() ? <> "{query.trim()}"</> : null}{vis !== "all" ? <> in {VIS_PILLS.find(([k]) => k === vis)?.[1]}</> : null}.</p>
                  {filtersOn && <button type="button" className="secondary small" onClick={clearFilters}>Clear filters</button>}
                </div>
              )}
              {sortBy === "date" && filtered.length > 0 ? (
                // Grouped by service month, latest first
                Array.from(new Set(filtered.map((r) => (serviceDateOf(r) ? serviceDateOf(r).slice(0, 7) : "")))).map((month) => {
                  const group = filtered.filter((r) => (serviceDateOf(r) ? serviceDateOf(r).slice(0, 7) : "") === month);
                  const label = month ? new Date(`${month}-01T12:00:00`).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : "No service date";
                  return (
                    <div key={month || "none"} className="pl-group">
                      <h3>{label} <span className="empty">({group.length})</span></h3>
                      <Table list={group} />
                    </div>
                  );
                })
              ) : (
                filtered.length > 0 && <Table list={filtered} />
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
