// The Sunday agent: finds today's program, starts the service, opens the screen window on the projector and the Presenter
// view, and keeps looking until Record is pressed. Fixed steps, no AI. It only does what a person does with Start service.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supabase";
import { fetchLiveRow, programRefOf, readLocalService, runsOn, serviceDateLabel } from "../liveService";
import { PROGRAM_DRAFT_KEY } from "../orderLines";
import { OWNER_KEY } from "../programs";
import { markStarted, saveDeck, tellDeckChanged } from "../startService";
import { hasSecondScreen, listScreens, pickProjector, type Place } from "../projectorScreen";
import { loadBirthdayPeople } from "../birthdays";
import { loadDeck, type ProjDeck } from "../../pages/Projector";
import { readSunday, today, writeSunday } from "./prefs";
import { mayRebuild, type Known } from "./checks";
import { hasAdded } from "../addSong";

const LOOK_MS = 3000;       // how often the steps are tried
const PROGRAM_MS = 30_000;  // how often the program is read again
const SEEN_MS = 5000;       // the screen window answers every 2 s
type Row = { id: string; updated: string; date: string; data: unknown };
type State = Pick<Known, "program" | "programTitle" | "programDate" | "slides" | "changed" | "service" | "serviceError" | "mustChoose" | "blocked" | "opened" | "screen" | "presenter">;
const START: State = { program: "loading", programTitle: "", programDate: "", slides: null, changed: false, service: "no", serviceError: "", mustChoose: false, blocked: false, opened: false, screen: null, presenter: "wait" };

async function programOfDay(church: string, day: string): Promise<Row | null | "error"> {
  if (!supabase) return "error";
  const { data, error } = await supabase.from("programs").select("id, updated_at, data").eq("church_id", church).eq("service_date", day).limit(1);
  if (error) return "error";
  const r = data?.[0];
  return r ? { id: r.id as string, updated: (r.updated_at as string) ?? "", date: day, data: { ...(r.data as object), date: day } } : null;
}
// The date of the program open on this computer's Program page, when it is this person's and this church's
function selectedDate(church: string, userId: string): string {
  try { return localStorage.getItem(OWNER_KEY) === `${userId}/${church}` ? programRefOf(localStorage.getItem(PROGRAM_DRAFT_KEY))?.serviceDate ?? "" : ""; } catch { return ""; }
}
// Today's program. With none, the one selected on the Program page. A service already running keeps its own program,
// unless the agent only used it because today's was missing and today's is there now.
async function findProgram(church: string, userId: string, day: string): Promise<Row | null | "error"> {
  const own = readLocalService(), runs = own?.churchId === church && runsOn(own, day) ? own.serviceDate : "";
  if (!runs || runs === day || readSunday().stand === runs) {
    const v = await programOfDay(church, day);
    if (v) return v;
  }
  const other = runs || selectedDate(church, userId);
  return other && other !== day ? programOfDay(church, other) : null;
}
// A saved program (its data) as slides. Also used by Start service on the Live page.
export async function buildService(data: unknown, church: string): Promise<{ deck: ProjDeck | null; title: string; warnings: string[] }> {
  const [{ normalizeDraft }, { buildProgramDeck }] = await Promise.all([import("../../pages/Program"), import("../serviceDeck")]);
  const d = normalizeDraft(data);
  const wait = new Promise<null>((done) => setTimeout(() => done(null), 5000));
  const born = d.birthdays ? await Promise.race([loadBirthdayPeople(church).catch(() => null), wait]) : null;
  const { deck, result } = await buildProgramDeck(d, born?.data ?? []);
  return { deck, title: d.coverKind || "Service", warnings: [...result.warnings, ...(d.birthdays && (!born || born.error) ? ["The birthday slide could not be made."] : [])] };
}

// A pop-up window over the camera's preview only, so the controls stay in sight (and this page is never fully covered)
export function popupAt(r: DOMRect | null): string {
  const top = window.screenY + (window.outerHeight - window.innerHeight);
  return r ? `,left=${Math.round(window.screenX + r.left)},top=${Math.round(top + r.top)},width=${Math.round(r.width)},height=${Math.round(Math.max(360, r.height - 40))}` : ",width=1000,height=640";
}

export interface AgentInput { church: string; userId: string; admin: boolean; busy: boolean; stage: () => DOMRect | null; onStarted: () => void }

export function useSundayAgent(input: AgentInput) {
  const [active, setActive] = useState(false);
  const [state, setState] = useState<State>(START);
  const patch = useCallback((p: Partial<State>) => setState((s) => ({ ...s, ...p })), []);
  const now = useRef(input); now.current = input;
  const seen = useRef({ at: 0, index: null as number | null, since: 0 });
  const row = useRef<{ at: number; value: Row | null | "error" } | null>(null);
  const made = useRef<{ id: string; updated: string } | null>(null);   // the program version the slides were made from
  const opened = useRef(false);
  const presenterDue = useRef(false);   // the Presenter still has to be opened. Closing it later is the person's choice.
  const presenterAt = useRef(0);        // when the Presenter last answered, or was opened
  const takeOver = useRef(false);
  const working = useRef(false);
  const run = useRef(0);
  const began = useRef(false);   // the service was seen running here since the agent started
  const startDay = useRef("");

  // The screen window's own reports. Listening goes on while recording, so the list is right afterwards.
  useEffect(() => {
    if (!active || typeof BroadcastChannel === "undefined") return;
    const ch = new BroadcastChannel("church-projector");
    seen.current = { at: 0, index: null, since: Date.now() };
    ch.onmessage = (e: MessageEvent) => {
      const m = e.data as { type?: string; index?: number; place?: Place } | null;
      if (m?.type === "presenter") {
        presenterAt.current = Date.now(); presenterDue.current = false;
        setState((s) => (s.presenter === "open" ? s : { ...s, presenter: "open" }));
      }
      if (m?.type !== "state") return;
      seen.current.at = Date.now(); seen.current.index = m.index ?? 0;
      setState((s) => (s.screen && s.screen.place === m.place ? s : { ...s, screen: m.place ? { place: m.place } : {} }));
    };
    const ask = () => {
      ch.postMessage({ type: "hello" });
      if (Date.now() - seen.current.at > SEEN_MS) setState((s) => (s.screen ? { ...s, screen: null } : s));
      if (opened.current && Date.now() - seen.current.since > SEEN_MS) setState((s) => (s.opened ? s : { ...s, opened: true }));
      if (!presenterDue.current && Date.now() - presenterAt.current > SEEN_MS) setState((s) => (s.presenter === "closed" ? s : { ...s, presenter: "closed" }));
    };
    ask();
    const t = window.setInterval(ask, 2000);
    return () => { window.clearInterval(t); ch.close(); };
  }, [active]);

  // Opens one or both windows. The Presenter view covers only the preview, so the checks and Record stay in sight, and
  // this page is never fully covered (Chrome may stop the camera's picture then). Without its pop-up permission Chrome
  // opens one window for each click, so each window is tried and reported on its own.
  const openWindows = useCallback((want: { screen?: boolean; presenter?: boolean }) => {
    const base = import.meta.env.BASE_URL;
    const at = popupAt(now.current.stage());
    // With one monitor the screen window goes behind the Presenter: the lower third follows it, and it moves to the
    // projector if one is switched on later
    const one = hasSecondScreen() === false;
    const presenter = () => {
      if (!want.presenter) return;
      const ok = !!window.open(`${base}#projector:presenter`, "churchPresenter", `popup${at}`);
      if (ok) { presenterDue.current = false; presenterAt.current = Date.now(); }
      patch({ presenter: ok ? "wait" : "blocked" });
    };
    const screen = () => {
      if (!want.screen) return;
      try { sessionStorage.setItem("projectorIndex", String(seen.current.index ?? 0)); } catch { /* storage blocked */ }   // the new window starts where the last one was
      const ok = !!window.open(`${base}#projector:fill`, "churchAudience", `popup${one ? at : ",width=960,height=540"}`);
      if (ok) { opened.current = true; seen.current.since = Date.now(); }
      patch({ blocked: !ok, opened: false });   // "closed" is said only once it had time to answer
    };
    if (one) { screen(); presenter(); } else { presenter(); screen(); }
  }, [patch]);

  const step = useCallback(async () => {
    const { church, userId, admin, busy } = now.current;
    if (busy || !admin || !church || working.current) return;
    working.current = true;
    const mine = run.current, day = today();
    // A page left open to another day, or a service ended on the Program page: never start one again by itself
    const own = readLocalService(), here = !!own && own.churchId === church && runsOn(own, day);
    if (day !== startDay.current || (began.current && !here)) { working.current = false; setActive(false); return; }
    const stale = () => mine !== run.current || now.current.busy || now.current.church !== church;
    try {
      if (!row.current || Date.now() - row.current.at > PROGRAM_MS) {
        const value = await findProgram(church, userId, day);
        if (stale()) return;
        // A dropped connection does not take away a program already read
        row.current = { at: Date.now(), value: value === "error" && row.current?.value && row.current.value !== "error" ? row.current.value : value };
      }
      const p = row.current.value;
      if (!p || p === "error") { patch({ program: p ? "error" : "none", slides: null }); return; }
      patch({ program: "ready", programDate: p.date === day ? "" : serviceDateLabel(p.date) });

      let local = readLocalService();
      const running = () => !!local && local.churchId === church && runsOn(local, day);
      if (!running() && !takeOver.current) {
        const live = await fetchLiveRow(church);
        if (stale()) return;
        if (live?.active && runsOn(live, day)) { patch({ service: "elsewhere" }); return; }
      }
      const reuse = running() && !!loadDeck();
      if (reuse && !made.current) made.current = readSunday().built;   // what the slides on the screen were made from
      if (reuse && !made.current) made.current = { id: p.id, updated: p.updated };   // started on the Program page
      const same = !!made.current && made.current.id === p.id && made.current.updated === p.updated;
      // Slides that may already be on the projector are only changed before the service has moved on
      const wait = reuse && Date.now() - seen.current.since < SEEN_MS && !seen.current.at;
      if (wait) return;
      if (reuse && !same && !mayRebuild({ busy: false, index: seen.current.at ? seen.current.index : null, added: hasAdded(loadDeck()) })) { patch({ service: "running", changed: true }); }
      else if (!reuse || !same) {
        const b = await buildService(p.data, church);
        if (stale()) return;
        patch({ programTitle: b.title, slides: { count: b.deck?.slides.length ?? 0, warnings: b.warnings }, changed: false });
        if (!b.deck) return;
        // The slides moved on while these were being made
        if (reuse && !mayRebuild({ busy: false, index: seen.current.at ? seen.current.index : null, added: hasAdded(loadDeck()) })) return;
        saveDeck(b.deck);
        made.current = { id: p.id, updated: p.updated };
        writeSunday({ built: made.current, day, stand: p.date === day ? "" : p.date });
        if (reuse) {
          tellDeckChanged();
          if (local?.serviceDate !== p.date) { const r = await markStarted(church, userId, b.title, p.date); patch({ serviceError: r.error }); }
        }
        else {
          const r = await markStarted(church, userId, b.title, p.date);
          local = r.local;
          seen.current.index = 0;
          patch({ serviceError: r.error });
        }
      }
      patch({ service: "running" });
      if (!began.current) { began.current = true; now.current.onStarted(); }
      if (stale()) return;
      setState((s) => (s.slides ? s : { ...s, slides: { count: loadDeck()?.slides.length ?? 0, warnings: [] } }));

      // The two windows: each opened once, unless it is there already. Closing one is the person's choice.
      const answering = Date.now() - seen.current.at < SEEN_MS;
      if (answering) { opened.current = true; patch({ opened: true, blocked: false }); }
      if ((opened.current && !presenterDue.current) || Date.now() - seen.current.since < (reuse ? SEEN_MS : 0)) return;
      const list = opened.current || hasSecondScreen() === false ? null : await listScreens();
      if (stale()) return;
      const choose = !!list && pickProjector(list.screens, readSunday().monitor) === "choose";
      patch({ mustChoose: choose });
      openWindows({ screen: !choose && !opened.current, presenter: presenterDue.current });
    } catch { patch({ program: "error" }); } finally { working.current = false; }
  }, [openWindows, patch]);

  useEffect(() => {
    if (!active || input.busy) return;
    void step();
    const t = window.setInterval(() => void step(), LOOK_MS);
    return () => window.clearInterval(t);
  }, [active, input.busy, input.admin, input.church, step]);

  const reset = useCallback(() => {
    run.current++; row.current = null; made.current = null; opened.current = false; takeOver.current = false; began.current = false; presenterDue.current = true; presenterAt.current = 0;
    setState(START);
  }, []);
  // Another church: stop, so switching church never starts that church's service. The first church to load is not a switch.
  const lastChurch = useRef(input.church);
  useEffect(() => {
    if (!input.church) return;   // the sign-in is being read again: it waits, and carries on with the same church
    const before = lastChurch.current;
    lastChurch.current = input.church;
    if (before && before !== input.church) { reset(); setActive(false); }
  }, [input.church, reset]);

  // The screen must not go to sleep while the service is on it
  useEffect(() => {
    if (!active) return;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    let lock: { release: () => Promise<void> } | null = null, gone = false;
    const get = () => { if (document.visibilityState === "visible") nav.wakeLock?.request("screen").then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => {}); };
    get();
    document.addEventListener("visibilitychange", get);
    return () => { gone = true; document.removeEventListener("visibilitychange", get); void lock?.release().catch(() => {}); };
  }, [active]);

  return {
    active, state,
    start: useCallback(() => {
      reset();
      startDay.current = today();
      seen.current = { at: 0, index: null, since: Date.now() };   // a screen window already showing the service gets time to answer
      setActive(true);
      void step();
    }, [reset, step]),
    here: useCallback(() => { takeOver.current = true; patch({ service: "no" }); void step(); }, [patch, step]),
    windows: useCallback(() => openWindows({ screen: true }), [openWindows]),
    presenter: useCallback(() => openWindows({ presenter: true }), [openWindows]),
    // The projector was chosen in Settings: open there
    recheck: useCallback(() => { patch({ mustChoose: false }); void step(); }, [patch, step]),
  };
}
