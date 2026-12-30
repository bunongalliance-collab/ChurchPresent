import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import NavBar from "../components/NavBar";
import { useChurch } from "../lib/church";
import { askConfirm } from "../lib/dialog";
import { addMembers, dateWords, deleteMember, initials, loadMembers, MONTHS, photoUrl, saveMember, splitGroups, toDate, useMembersAccess, type Profile } from "../lib/members";
import { formLink, linkFamily, loadFormCode, loadWaiting, mergeSent, newFormCode, removeSubmission, stillWaiting, turnFormOff, type Changed, type Submission } from "../lib/memberForm";
import { decodeCsv, FIELDS, findTwins, guessField, parseCsv, readPeople, toProfiles, type Field } from "../lib/membersCsv";
import { saveFile } from "../lib/recorder/markers";
import { qrSvg } from "../lib/remote";
import { supabase } from "../lib/supabase";
import { toast } from "../lib/toast";
import "@fontsource/source-serif-4/400.css";
import "@fontsource/source-serif-4/600.css";
import "./Members.css";

// Members page (#members): the people of the church. Admins add, change, import and delete; pastors can look.
// Approved plan and sample: the "Members page plan" doc and the "Members page sample" artifact (Dec 24, 2026).
// QR code and Review: people send their own information (src/member/), and an admin checks it here first
// ("Member QR code plan" and "Member QR code sample", Dec 29, 2026).

const DISCARD = "Your changes weren't saved. Leave them?";
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

export default function Members() {
  const church = useChurch();
  const cur = church.current;
  const access = useMembersAccess();
  useEffect(() => { document.title = "Members · Church Tools"; }, []);

  let notice: React.ReactNode = null;
  if (!supabase) notice = "Saving needs the Supabase settings in app/.env.local.";
  else if (!access.ready) notice = "Loading members…";
  else if (!church.session) notice = "Sign in to see members.";
  else if (!cur) notice = <>Members belong to a church. Join or start one on the <a href="#team">Team page</a>.</>;
  else if (cur.status !== "active") notice = `${cur.name} is waiting to be accepted. Members open once it is.`;
  else if (!access.view) notice = "Only this church's admins and pastors can see members.";

  return (
    <>
      <NavBar />
      <main className="mb">
        <h1 className="sr-only">Members</h1>
        {notice ? <p className="mb-panel mb-notice">{notice}</p> : <MemberList key={cur!.id} churchId={cur!.id} churchName={cur!.name} edit={access.edit} />}
      </main>
    </>
  );
}

function MemberList({ churchId, churchName, edit }: { churchId: string; churchName: string; edit: boolean }) {
  const [list, setList] = useState<Profile[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [group, setGroup] = useState("");
  const [openId, setOpenId] = useState("");              // the person tapped; on a phone their profile replaces the list
  const [form, setForm] = useState<Profile | "new" | null>(null);
  const [file, setFile] = useState<{ name: string; rows: string[][] } | null>(null);
  const [view, setView] = useState<"" | "qr" | "review">("");
  const [waiting, setWaiting] = useState<Submission[]>([]);   // sent with the member form, not checked yet
  const dirty = useRef(false);
  const picker = useRef<HTMLInputElement>(null);
  const detail = useRef<HTMLElement>(null);

  const reload = useCallback(async () => {
    const r = await loadMembers(churchId);
    setError(r.error ?? "");
    if (!r.error) setList(r.data);
  }, [churchId]);
  useEffect(() => { void reload(); }, [reload]);
  const reloadWaiting = useCallback(async () => {
    const w = edit ? await loadWaiting(churchId) : null;
    if (w) setWaiting(w);
  }, [churchId, edit]);
  useEffect(() => {
    void reloadWaiting();
    // More may arrive while the page is open: check every minute, and when the page comes back into view. Not during a
    // review, or the person on screen could change while an admin types.
    if (view === "review") return;
    const again = () => { if (document.visibilityState === "visible") void reloadWaiting(); };
    const t = window.setInterval(again, 60000);
    document.addEventListener("visibilitychange", again);
    return () => { window.clearInterval(t); document.removeEventListener("visibilitychange", again); };
  }, [reloadWaiting, view]);

  const all = useMemo(() => list ?? [], [list]);
  const statuses = useMemo(() => [...new Set(all.map((p) => p.status).filter(Boolean))].sort(), [all]);
  const groups = useMemo(() => [...new Set(all.flatMap((p) => p.groups))].sort(), [all]);
  const find = q.trim().toLowerCase(), number = find.replace(/[\s().+-]/g, "");
  const shown = all.filter((p) => (!status || p.status === status) && (!group || p.groups.includes(group))
    && (!find || p.name.toLowerCase().includes(find) || p.email.toLowerCase().includes(find)
      || (/^\d+$/.test(number) && p.phone.replace(/\D/g, "").includes(number))));
  // On a desktop the first person shows until someone is picked
  const person = all.find((p) => p.id === openId) ?? shown[0];

  // True when nothing typed would be lost, or the person chose to lose it
  const mayLeave = async () => {
    if (dirty.current && !(await askConfirm(DISCARD, { ok: "Leave them", cancel: "Keep editing" }))) return false;
    dirty.current = false;
    setForm(null);
    return true;
  };
  // Leaving through a link (the navbar) or closing the tab asks too
  useEffect(() => {
    if (!form && view !== "review") return;
    const unload = (e: BeforeUnloadEvent) => { if (dirty.current) e.preventDefault(); };
    const click = (e: MouseEvent) => {
      const link = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
      if (!dirty.current || !link || link.target === "_blank" || e.ctrlKey || e.metaKey || e.shiftKey) return;
      e.preventDefault(); e.stopPropagation();
      void askConfirm(DISCARD, { ok: "Leave them", cancel: "Keep editing" }).then((yes) => { if (yes) { dirty.current = false; link.click(); } });
    };
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", unload); document.removeEventListener("click", click, true); };
  }, [form, view]);
  const show = () => window.setTimeout(() => {
    detail.current?.focus({ preventScroll: true });
    if (window.matchMedia("(max-width: 767px)").matches) window.scrollTo(0, 0);
  });
  async function open(id: string) { if (await mayLeave()) { setOpenId(id); show(); } }
  async function back() {
    const id = openId;
    if (!(await mayLeave())) return;
    setOpenId("");
    window.setTimeout(() => document.getElementById(`mb-${id}`)?.focus());
  }
  async function add() { if (await mayLeave()) { setForm("new"); show(); } }

  async function choose(f: File | undefined) {
    if (picker.current) picker.current.value = "";   // so the same file can be chosen again
    if (!f) return;
    const rows = parseCsv(decodeCsv(new Uint8Array(await f.arrayBuffer())));
    if (/\.(xlsx?|numbers|ods)$/i.test(f.name)) toast("That is a spreadsheet file. In Excel or Google Sheets, save it as CSV first.", true);
    else if (rows.length < 2) toast("That file has no people in it. The first row should be the column names.", true);
    else if (await mayLeave()) { setFile({ name: f.name, rows }); window.scrollTo(0, 0); }
  }

  async function remove(p: Profile) {
    if (!(await askConfirm(`Delete ${p.name} and their photo? This can't be undone.`))) return;
    const err = await deleteMember(p);
    toast(err ?? `Deleted ${p.name}.`, !!err);
    if (!err) setOpenId("");
    void reload();
  }

  async function saved(p: Profile) {
    dirty.current = false;
    await reload();
    setForm(null); setOpenId(p.id); show();
    toast(`Saved ${p.name}.`);
  }

  async function openView(v: "" | "qr" | "review") { if (await mayLeave()) { setView(v); window.scrollTo(0, 0); } }
  // One person is checked: the family's others are offered the same household, and the next one opens
  async function checked(s: Submission, p: Profile | null) {
    if (p) await linkFamily(s, p.id);
    const err = await removeSubmission(s.id);
    if (err) toast(p ? `${p.name} is saved, but still shows as waiting. Discard it. ${err}` : err, true);
    else toast(p ? `Saved ${p.name}.` : `Discarded what ${s.name} sent.`);
    dirty.current = false;
    await reload();
    // The next form opens now, so it needs the household before the list is read again
    if (!err) setWaiting((w) => w.filter((x) => x.id !== s.id).map((x) => (p && s.family && x.family === s.family ? { ...x, relative_id: p.id } : x)));
    await reloadWaiting();
  }

  if (view === "qr") return <QrPanel churchId={churchId} churchName={churchName} onClose={() => setView("")} />;
  if (view === "review") return waiting.length
    ? <Review key={waiting[0].id} sent={waiting[0]} left={waiting.length} all={all} statuses={statuses} churchId={churchId} onDirty={() => { dirty.current = true; }}
        mayLeave={mayLeave} onDone={checked} onGone={() => { dirty.current = false; return reloadWaiting(); }} onClose={() => void openView("")} />
    : (
      <section className="mb-panel mb-import" aria-label="Review">
        <h2>All checked</h2>
        <p>No one is waiting. New ones show here and as a number on the Members tab.</p>
        <div className="mb-end"><button type="button" className="primary" onClick={() => setView("")}>Back to members</button></div>
      </section>
    );
  if (file) return <Import name={file.name} rows={file.rows} existing={all} churchId={churchId} onClose={(n) => { setFile(null); show(); if (n) { toast(`Added ${people(n)}.`); void reload(); } }} />;
  if (error && !list) return <div className="mb-panel mb-notice"><p className="status error" role="alert">{error}</p><button type="button" className="secondary" onClick={() => void reload()}>Try again</button></div>;
  if (!list) return <p className="mb-panel mb-notice">Loading members…</p>;

  const buttons = edit && (
    <>
      <button type="button" className="secondary" onClick={() => void openView("qr")}>QR code</button>
      <button type="button" className="secondary" onClick={() => picker.current?.click()}>Import CSV</button>
      <button type="button" className="primary" onClick={() => void add()}>Add member</button>
    </>
  );
  return (
    <div className={openId || form ? "is-open" : undefined}>
      <input ref={picker} type="file" accept=".csv,.txt,text/csv" hidden aria-label="CSV file" onChange={(e) => void choose(e.target.files?.[0])} />
      <div className="mb-bar">
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, phone or email" aria-label="Search members" />
        <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Every status</option>{statuses.map((s) => <option key={s}>{s}</option>)}</select>
        <select value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group"><option value="">Every group</option>{groups.map((g) => <option key={g}>{g}</option>)}</select>
        <span className="mb-count" role="status">{people(shown.length)}</span>
        <span className="mb-grow" />
        {buttons}
      </div>
      {waiting.length > 0 && (
        <div className="mb-panel mb-wait">
          <p><b>{people(waiting.length)} sent their information.</b> Check it before it goes in the list.</p>
          <button type="button" className="primary" onClick={() => void openView("review")}>Review</button>
        </div>
      )}
      {!all.length && !form ? (
        <div className="mb-panel mb-notice">{edit ? "No members yet. Add someone, import a list you already have as a CSV file, or let people send their own information with the QR code." : "No members yet. An admin can add them."}</div>
      ) : (
        <div className="mb-grid">
          <div className="mb-panel mb-listwrap">
            <ul className="mb-list" aria-label="Members">
              {shown.map((p) => (
                <li key={p.id}>
                  <button type="button" className="mb-row" id={`mb-${p.id}`} aria-current={form !== "new" && p.id === person?.id ? "true" : undefined} onClick={() => void open(p.id)}>
                    <span className="mb-av" aria-hidden="true">{initials(p.name)}</span>
                    <span><b>{p.name}</b><small>{[p.status, p.phone].filter(Boolean).join(" · ")}</small></span>
                  </button>
                </li>
              ))}
              {!shown.length && <li className="mb-none">No one matches. Clear the search or the filters.</li>}
            </ul>
          </div>
          {(form || person) && (
            <section className="mb-panel mb-detail" aria-label="Member" ref={detail} tabIndex={-1}>
              <button type="button" className="secondary mb-back" onClick={() => void back()}>All members</button>
              {form ? (
                <MemberForm key={form === "new" ? "new" : form.id} person={form === "new" ? null : form} all={all} statuses={statuses} churchId={churchId}
                  onDirty={() => { dirty.current = true; }} onSaved={(p) => void saved(p)} onCancel={() => void mayLeave().then((ok) => { if (ok) show(); })} />
              ) : person && (
                <Details key={person.id} p={person} family={all.filter((x) => person.household_id && x.household_id === person.household_id && x.id !== person.id)}
                  onOpen={(id) => void open(id)} onEdit={edit ? () => { setOpenId(person.id); setForm(person); show(); } : undefined} onDelete={() => void remove(person)} />
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}

function Details({ p, family, onOpen, onEdit, onDelete }: { p: Profile; family: Profile[]; onOpen: (id: string) => void; onEdit?: () => void; onDelete: () => void }) {
  const [photo, setPhoto] = useState<string | null>(null);
  useEffect(() => {
    if (!p.has_photo) { setPhoto(null); return; }
    let live = true;
    void photoUrl(p).then((u) => { if (live) setPhoto(u); });
    return () => { live = false; };
  }, [p]);
  const facts: [string, React.ReactNode][] = [
    ["Phone", p.phone && <a href={`tel:${p.phone.replace(/[^\d+]/g, "")}`}>{p.phone}</a>],
    ["Email", p.email && <a href={`mailto:${p.email}`}>{p.email}</a>],
    ["Birthday", dateWords(p.birthday)], ["Joined", dateWords(p.joined)], ["Address", p.address], ["Groups", p.groups.join(", ")],
    ["Household", family.length > 0 && <span className="mb-family">{family.map((f) => <button type="button" className="secondary" key={f.id} onClick={() => onOpen(f.id)}>{f.name}</button>)}</span>],
    ["Notes", p.notes],
  ];
  return (
    <>
      <div className="mb-head">
        {photo ? <img className="mb-photo" src={photo} alt={`Photo of ${p.name}`} onError={() => setPhoto(null)} /> : <span className="mb-photo" aria-hidden="true">{initials(p.name)}</span>}
        <div><h2>{p.name}</h2><p>{p.status}</p></div>
        {onEdit && (
          <div className="mb-acts">
            <button type="button" className="secondary" onClick={onEdit}>Edit</button>
            <button type="button" className="secondary" onClick={onDelete}>Delete</button>
          </div>
        )}
      </div>
      <dl className="mb-facts">{facts.map(([k, v]) => v && <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <p className="mb-private">Only this church's admins and pastors can see members.</p>
    </>
  );
}

interface FormProps { person: Profile | null; all: Profile[]; statuses: string[]; churchId: string; onDirty: () => void; onSaved: (p: Profile) => void; onCancel: () => void;
  review?: { sent: Submission; check: () => Promise<string | null>; onDiscard: () => void } }   // filled in from what someone sent
function MemberForm({ person, all, statuses, churchId, onDirty, onSaved, onCancel, review }: FormProps) {
  const [id] = useState(() => person?.id ?? crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dateError, setDateError] = useState("");
  const { values: v, was } = review ? mergeSent(review.sent, person) : { values: person, was: {} as Partial<Record<Changed, string>> };
  // Under a field that will change: what the list says now
  const now = (k: Changed) => was[k] !== undefined && <p className="mb-hint mb-was" id={`mb-${k}-w`}>{was[k] ? `Now in the list: ${k === "birthday" ? dateWords(was[k]) : was[k]}` : "New. Nothing in the list yet."}</p>;
  const nowId = (k: Changed) => (was[k] !== undefined ? `mb-${k}-w` : undefined);
  const [by, bm, bd] = v?.birthday?.match(/^(\d{4}|-)-(\d{2})-(\d{2})$/)?.slice(1) ?? ["", "", ""];
  const relative = person?.household_id ? all.find((x) => x.household_id === person.household_id && x.id !== person.id)
    : review?.sent.relative_id ? all.find((x) => x.id === review.sent.relative_id && x.id !== person?.id) : undefined;

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const d = new FormData(e.currentTarget);
    const text = (k: string) => String(d.get(k) ?? "").trim();
    const [month, day, year] = [text("month"), text("day"), text("year")];
    const birthday = month || day || year ? toDate(year ? Number(year) : null, Number(month), Number(day)) : null;
    if ((month || day || year) && !birthday) {
      setDateError("Choose a month and a day that exist. The year needs four digits, or leave it empty.");
      (e.currentTarget.elements.namedItem(month ? "day" : "month") as HTMLElement).focus();
      return;
    }
    if (!text("name")) { setError("Type a name first."); return; }
    setDateError(""); setError(""); setBusy(true);
    const stop = await review?.check();
    if (stop) { setBusy(false); setError(stop); return; }
    const photo = d.get("photo");
    const p: Profile = {
      id, church_id: churchId, name: text("name"), status: text("status") || "Member", phone: text("phone"), email: text("email"), birthday,
      joined: text("joined") || null, address: text("address"), groups: splitGroups(text("groups")), household_id: null, has_photo: person?.has_photo ?? false, notes: text("notes"),
    };
    const err = await saveMember(p, !person, all.find((x) => x.id === text("household")) ?? null, photo instanceof File && photo.size ? photo : null);
    setBusy(false);
    if (err) setError(err); else onSaved(p);
  }

  return (
    <>
      {!review && <h2>{person ? `Edit ${person.name}` : "Add a member"}</h2>}
      <form className="mb-form" onSubmit={(e) => void submit(e)} onChange={onDirty}>
        <div><label htmlFor="mb-name">Name (required)</label><input id="mb-name" name="name" type="text" required maxLength={200} autoComplete="off" defaultValue={v?.name} /></div>
        <div><label htmlFor="mb-status">Status</label><input id="mb-status" name="status" type="text" list="mb-statuses" maxLength={60} autoComplete="off" defaultValue={v?.status ?? "Member"} />
          <datalist id="mb-statuses">{[...new Set(["Member", "Visitor", "Inactive", ...statuses])].map((s) => <option key={s} value={s} />)}</datalist></div>
        <div><label htmlFor="mb-phone">Phone</label><input id="mb-phone" name="phone" type="tel" autoComplete="off" aria-describedby={nowId("phone")} defaultValue={v?.phone} />{now("phone")}</div>
        <div><label htmlFor="mb-email">Email</label><input id="mb-email" name="email" type="email" autoComplete="off" aria-describedby={nowId("email")} defaultValue={v?.email} />{now("email")}</div>
        <div className="mb-field" role="group" aria-labelledby="mb-bday" aria-describedby={dateError ? "mb-bday-e" : nowId("birthday")}>
          <span id="mb-bday">Birthday (year optional)</span>
          <div className="mb-date">
            <select name="month" aria-label="Birth month" defaultValue={bm}><option value="">Month</option>{MONTHS.map((m, i) => <option key={m} value={String(i + 1).padStart(2, "0")}>{m}</option>)}</select>
            <input name="day" type="text" inputMode="numeric" maxLength={2} placeholder="Day" aria-label="Birth day" autoComplete="off" defaultValue={bd && Number(bd)} />
            <input name="year" type="text" inputMode="numeric" maxLength={4} placeholder="Year" aria-label="Birth year" autoComplete="off" defaultValue={by === "-" ? "" : by} />
          </div>
          {dateError && <p className="mb-hint mb-error" id="mb-bday-e" role="alert">{dateError}</p>}
          {now("birthday")}
        </div>
        <div><label htmlFor="mb-joined">Join date</label><input id="mb-joined" name="joined" type="date" defaultValue={person?.joined ?? ""} /></div>
        <div className="mb-wide"><label htmlFor="mb-address">Address</label><textarea id="mb-address" name="address" rows={2} autoComplete="off" aria-describedby={nowId("address")} defaultValue={v?.address} />{now("address")}</div>
        <div><label htmlFor="mb-groups">Groups</label><input id="mb-groups" name="groups" type="text" autoComplete="off" aria-describedby="mb-groups-h" defaultValue={person?.groups.join(", ")} />
          <p className="mb-hint" id="mb-groups-h">Separate groups with commas, for example Choir, Youth.</p></div>
        <div><label htmlFor="mb-household">Same household as</label>
          <select id="mb-household" name="household" defaultValue={relative?.id ?? ""}><option value="">No one</option>{all.filter((x) => x.id !== id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>
        <div className="mb-wide"><label htmlFor="mb-photo">Photo</label><input id="mb-photo" name="photo" type="file" accept="image/*" /></div>
        <div className="mb-wide"><label htmlFor="mb-notes">Notes</label><textarea id="mb-notes" name="notes" defaultValue={person?.notes} /></div>
        {error && <p className="mb-wide status error" role="alert">{error}</p>}
        <div className="mb-wide mb-end">
          <button type="submit" className="primary" disabled={busy}>{busy ? "Saving…" : person ? "Save changes" : "Add member"}</button>
          {review && <button type="button" className="secondary" disabled={busy} onClick={review.onDiscard}>Discard</button>}
          <button type="button" className="secondary" disabled={busy} onClick={onCancel}>{review ? "Back to members" : "Cancel"}</button>
        </div>
      </form>
    </>
  );
}

// One person who sent the member form: new, or an update of someone in the list. Nothing is in the list until it is saved here.
function Review({ sent, left, all, statuses, churchId, onDirty, mayLeave, onDone, onGone, onClose }: {
  sent: Submission; left: number; all: Profile[]; statuses: string[]; churchId: string; onDirty: () => void; mayLeave: () => Promise<boolean>;
  onDone: (s: Submission, p: Profile | null) => Promise<void>; onGone: () => Promise<void>; onClose: () => void;
}) {
  const [twins] = useState(() => findTwins(sent, all, true));
  const [pick, setPick] = useState(twins[0]?.sure ? twins[0].person.id : "");
  const relative = all.find((x) => x.id === sent.relative_id);
  const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.focus({ preventScroll: true }); window.scrollTo(0, 0); }, []);

  async function discard() {
    if (await askConfirm(`Discard what ${sent.name} sent? This can't be undone.`, { ok: "Discard" })) await onDone(sent, null);
  }
  // Two admins may be checking at once
  async function check() {
    const { yes, error } = await stillWaiting(sent.id);
    if (error) return error;
    if (yes) return null;
    toast(`Another admin already checked ${sent.name}.`);
    await onGone();
    return "Another admin already checked this person.";
  }
  const choice = (id: string, label: string) => (
    <label><input type="radio" name="mb-who" checked={pick === id} onChange={() => void mayLeave().then((ok) => { if (ok) setPick(id); })} />{label}</label>
  );

  return (
    <section className="mb-panel mb-import" aria-label="Review" ref={top} tabIndex={-1}>
      <h2>{sent.name}</h2>
      <p>{left} waiting. Sent {new Date(sent.created_at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{relative && `, with ${relative.name}`}.</p>
      {twins.length > 0 && (
        <div className="mb-match" role="radiogroup" aria-labelledby="mb-who">
          <p id="mb-who">{twins[0].sure ? "Someone in the list has the same name, and the same phone, email or birthday." : "Someone in the list has the same name. Check whether it is the same person."}</p>
          {twins.map(({ person: p }) => <span key={p.id}>{choice(p.id, `Update ${p.name}${twins.length > 1 && (p.phone || p.birthday) ? ` (${p.phone || dateWords(p.birthday)})` : ""}`)}</span>)}
          {choice("", "Add as a new person")}
        </div>
      )}
      <MemberForm key={pick} person={all.find((p) => p.id === pick) ?? null} all={all} statuses={statuses} churchId={churchId} onDirty={onDirty}
        onSaved={(p) => void onDone(sent, p)} onCancel={onClose} review={{ sent, check, onDiscard: () => void discard() }} />
    </section>
  );
}

// The church's QR code for the member form: turn on, print, save, copy, replace, turn off
function QrPanel({ churchId, churchName, onClose }: { churchId: string; churchName: string; onClose: () => void }) {
  const [code, setCode] = useState<string | null | undefined>();   // null: the form is off
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const top = useRef<HTMLElement>(null);
  const link = code ? formLink(code) : "";
  const qr = useMemo(() => (link ? qrSvg(link) : ""), [link]);

  const load = useCallback(async () => {
    setError("");
    const r = await loadFormCode(churchId);
    if (r.error) setError(r.error); else setCode(r.code);
  }, [churchId]);
  useEffect(() => { top.current?.focus({ preventScroll: true }); void load(); }, [load]);

  async function fresh(ask: boolean) {
    if (ask && !(await askConfirm("Make a new code? The old one stops working, and so does every sheet already printed.", { ok: "Make a new code" }))) return;
    setBusy(true); setError("");
    const r = await newFormCode(churchId);
    setBusy(false);
    if (r.error) setError(r.error); else { setCode(r.code); if (ask) toast("New code made. The old one no longer works."); }
  }
  async function off() {
    if (!(await askConfirm("Turn off the form? The code stops working. Turning it on again makes a new code.", { ok: "Turn off" }))) return;
    setBusy(true); setError("");
    const err = await turnFormOff(churchId);
    setBusy(false);
    if (err) setError(err); else setCode(null);
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); toast("Link copied."); } catch { toast(`Couldn't copy. The link is ${link}`, true); }
  }
  // The sheet is hidden on screen, so its font is loaded first (English and Vietnamese letters)
  async function print() {
    await Promise.all(["400", "600"].map((w) => document.fonts.load(`${w} 16px "Source Serif 4"`, "Aạ"))).catch(() => { /* prints in the next font */ });
    window.print();
  }
  // A large PNG, sharp enough for a slide or a poster
  async function picture() {
    const img = new Image();
    img.src = `data:image/svg+xml,${encodeURIComponent(qr.replace("<svg", '<svg width="1200" height="1200"'))}`;
    try { await img.decode(); } catch { toast("Couldn't make the picture. Print the sheet or copy the link instead.", true); return; }
    const c = document.createElement("canvas");
    c.width = c.height = 1200;
    c.getContext("2d")!.drawImage(img, 0, 0, 1200, 1200);
    saveFile("member-form-qr-code.png", c.toDataURL("image/png"));
  }

  return (
    <section className="mb-panel mb-import" aria-label="QR code" ref={top} tabIndex={-1}>
      <h2>QR code for the member form</h2>
      <p>People scan it, fill in their own information on their phone and send it to you. No account is needed. They can't see anyone in the list.</p>
      {error && <p className="status error" role="alert">{error}</p>}
      {code === undefined ? (error ? <div className="mb-end"><button type="button" className="secondary" onClick={() => void load()}>Try again</button></div> : <p>Loading…</p>)
      : code === null ? (
        <>
          <p>The form is off. Turn it on to get your church's code. What people send waits for you to review it.</p>
          <div className="mb-end"><button type="button" className="primary" disabled={busy} onClick={() => void fresh(false)}>Turn on</button></div>
        </>
      ) : (
        <div className="mb-qrgrid">
          <div className="mb-qr" role="img" aria-label="QR code that opens the member form" dangerouslySetInnerHTML={{ __html: qr }} />
          <div>
            <div className="mb-end">
              <button type="button" className="primary" onClick={() => void print()}>Print the sheet</button>
              <button type="button" className="secondary" onClick={() => void picture()}>Save picture</button>
              <button type="button" className="secondary" onClick={() => void copy()}>Copy link</button>
            </div>
            <p className="mb-hint">The picture can go on a slide or in the printed program. A phone reads the code from about ten times its width: 1 inch in the hand, or a 3 foot code on the screen from 30 feet.</p>
            <h2 className="mb-sub">If the code gets into the wrong hands</h2>
            <p className="mb-hint">A new code stops the old one, and every sheet already printed. Turning it off stops the form until you turn it on again. People already waiting for review stay.</p>
            <div className="mb-end">
              <button type="button" className="secondary" disabled={busy} onClick={() => void fresh(true)}>Make a new code</button>
              <button type="button" className="secondary" disabled={busy} onClick={() => void off()}>Turn off</button>
            </div>
          </div>
        </div>
      )}
      <div className="mb-end"><button type="button" className="secondary" onClick={onClose}>Back to members</button></div>
      {code && createPortal(
        <div className="mb-print" aria-hidden="true">
          <p className="mb-print-c">{churchName}</p>
          <h1>Add your information to the church list</h1>
          <p className="mb-print-vi" lang="vi">Thêm thông tin của bạn vào danh sách hội thánh</p>
          <div className="mb-print-qr" dangerouslySetInnerHTML={{ __html: qr }} />
          <div className="mb-print-s">
            <ol><li>Open the camera on your phone.</li><li>Point it at the code, then tap the link.</li><li>Fill in the form and send it.</li></ol>
            <ol lang="vi"><li>Mở máy ảnh trên điện thoại.</li><li>Hướng vào mã, rồi chạm vào liên kết.</li><li>Điền mẫu và gửi.</li></ol>
          </div>
          <p>No account needed. Only the church's admins and pastors can read it.<br /><span lang="vi">Không cần tài khoản. Chỉ quản trị viên và mục sư của hội thánh đọc được.</span></p>
        </div>, document.body)}
    </section>
  );
}

// Match the file's columns, check the people, then add the ticked ones together
function Import({ name, rows, existing, churchId, onClose }: { name: string; rows: string[][]; existing: Profile[]; churchId: string; onClose: (added: number) => void }) {
  const [header, body] = [rows[0], useMemo(() => rows.slice(1), [rows])];
  const [map, setMap] = useState<Field[]>(() => header.map(guessField));
  const [dayFirst, setDayFirst] = useState(false);
  const [flipped, setFlipped] = useState<Set<number>>(new Set());   // rows whose tick the admin changed
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const found = useMemo(() => readPeople(header, body, map, dayFirst, existing), [header, body, map, dayFirst, existing]);
  const ticked = found.filter((r, i) => !r.blocked && r.tick !== flipped.has(i));
  const flip = (i: number) => setFlipped((s) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; });

  const top = useRef<HTMLElement>(null);
  useEffect(() => { top.current?.focus({ preventScroll: true }); }, []);

  async function go() {
    setBusy(true); setError("");
    const err = await addMembers(toProfiles(ticked, churchId));
    setBusy(false);
    if (err) setError(`No one was added. ${err}`); else onClose(ticked.length);
  }

  return (
    <section className="mb-panel mb-import" aria-label="Import members" ref={top} tabIndex={-1}>
      <h2>Match the columns</h2>
      <p>{name} has {people(body.length)}. Check that each column goes to the right place. Columns you skip are not imported.</p>
      <div className="mb-map">
        {header.map((h, i) => (
          <div key={i}>
            <label htmlFor={`mb-c${i}`}>{h || `Column ${i + 1}`}</label>
            <select id={`mb-c${i}`} value={map[i]} onChange={(e) => { setMap(map.map((f, k) => (k === i ? e.target.value as Field : f))); setFlipped(new Set()); }}>{FIELDS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}</select>
            <p className="mb-hint">For example: {body.find((r) => r[i])?.[i].slice(0, 60) ?? "empty"}</p>
          </div>
        ))}
        <div>
          <label htmlFor="mb-order">Dates are written</label>
          <select id="mb-order" value={dayFirst ? "day" : "month"} onChange={(e) => { setDayFirst(e.target.value === "day"); setFlipped(new Set()); }}><option value="month">Month first (3/14/1990)</option><option value="day">Day first (14/3/1990)</option></select>
        </div>
      </div>
      <h2>Check the people</h2>
      <p>Only ticked rows are added. A date that can't be read is kept in the person's notes.</p>
      <div className="mb-scroll" tabIndex={0} role="region" aria-label="People in the file">
        <table className="mb-table">
          <thead><tr><th>Add</th><th>Name</th><th>Phone</th><th>Birthday</th><th>Household</th></tr></thead>
          <tbody>
            {found.map((r, i) => (
              <tr key={i}>
                <td><label className="mb-tick"><input type="checkbox" aria-label={`Add ${r.person.name || `row ${i + 1}`}`} checked={!r.blocked && r.tick !== flipped.has(i)} disabled={r.blocked} onChange={() => flip(i)} /></label></td>
                <td>{r.person.name.slice(0, 200)}{r.notes.map((n) => <small key={n}>{n}</small>)}</td>
                <td>{r.person.phone}</td><td>{dateWords(r.person.birthday)}</td><td>{r.household}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p className="status error" role="alert">{error}</p>}
      <div className="mb-end">
        <button type="button" className="primary" disabled={busy || !ticked.length} onClick={() => void go()}>{busy ? "Importing…" : `Import ${ticked.length} ${ticked.length === 1 ? "member" : "members"}`}</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => onClose(0)}>Cancel</button>
      </div>
    </section>
  );
}
