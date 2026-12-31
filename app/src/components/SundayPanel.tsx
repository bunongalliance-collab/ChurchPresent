// The Sunday agent on the Live page: the list of checks with Get ready, and its settings for this computer.
import { useEffect, useRef, useState } from "react";
import { buildChecks, headline, type Check, type Known, type Mark } from "../lib/sunday/checks";
import type { useSundayAgent } from "../lib/sunday/useSundayAgent";
import type { SundayPrefs } from "../lib/sunday/prefs";
import { askSummary, helperPlan, nextOpening, saveHelperPlan, type HelperPlan } from "../lib/sunday/helper";
import { canPickFolder, pickFolder, type Folder } from "../lib/sunday/folder";
import { listScreens, screenKey, type Scr } from "../lib/projectorScreen";

const MARKS: Record<Mark, { sign: string; words: string }> = { ok: { sign: "✓", words: "Ready" }, wait: { sign: "…", words: "Waiting" }, warn: { sign: "!", words: "Check this" } };
const SETTLE_MS = 4000, AGAIN_MS = 30_000;

// One or two sentences from the AI on this computer. It is asked once things have settled, and what it says is shown
// only while the same checks still need a look.
function useSummary(checks: Check[], on: boolean, token: string, church: string): string {
  const key = checks.some((c) => c.mark === "wait") ? "" : `k${checks.filter((c) => c.mark === "warn").map((c) => c.id).join()}`;
  const [said, setSaid] = useState({ key: "", text: "" });
  const latest = useRef(checks); latest.current = checks;
  const askedAt = useRef(0);
  const has = said.key === key;
  useEffect(() => {
    if (!on || !key || !church || has) return;
    const gone = new AbortController();
    const t = window.setTimeout(() => {
      askedAt.current = Date.now();
      void askSummary(token, church, latest.current, gone.signal).then((text) => { if (!gone.signal.aborted) setSaid({ key, text }); });
    }, Math.max(SETTLE_MS, askedAt.current + AGAIN_MS - Date.now()));
    return () => { window.clearTimeout(t); gone.abort(); };
  }, [on, key, church, token, has]);
  return on && key && has ? said.text : "";
}

export default function SundayPanel({ agent, look, onSlate, onClearTitle, token, church, ai }: { agent: ReturnType<typeof useSundayAgent>; look: () => Known; onSlate: (on: boolean) => void; onClearTitle: () => void; token: string; church: string; ai: boolean }) {
  const { active } = agent;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => tick((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  const checks = active ? buildChecks(look()) : [];
  const head = headline(checks);
  const names = checks.filter((c) => c.mark === "warn").map((c) => c.label).join(", ");
  const summary = useSummary(checks, active && ai, token, church);
  // Open while something needs a look; folds to one line when all is ready
  const all = active && head === "Ready to record";
  const [open, setOpen] = useState(true);
  useEffect(() => { setOpen(!all); }, [all]);

  if (!active) return (
    <section className="st-card sun-start" aria-label="Get ready">
      <button type="button" className="st-btn st-accent" onClick={agent.start}>Get ready</button>
      <p className="st-hint">Starts today's service, fills the projector and checks the camera and sound.</p>
    </section>
  );
  return (
    <details className="rc-group sun" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary><span role="status">{head}{names && <span className="st-hint">: {names}</span>}</span></summary>
      <div className="rc-group-body">
        {summary && <p className="sun-said">{summary}</p>}
        <ul className="sun-list" aria-label="Checks">
          {checks.map((c) => (
            <li key={c.id} className={`sun-${c.mark}`}>
              <i aria-hidden="true">{MARKS[c.mark].sign}</i>
              <div>
                <strong>{c.label}<span className="sr-only">: {MARKS[c.mark].words}</span></strong>
                <p className="st-hint">{c.say}</p>
                {c.more?.map((m) => <p key={m} className="st-hint">{m}</p>)}
                {c.fix === "windows" && <button type="button" className="st-btn" onClick={agent.windows}>Open the screen window</button>}
                {c.fix === "presenter" && <button type="button" className="st-btn" onClick={agent.presenter}>Open the Presenter</button>}
                {c.fix === "slate" && <button type="button" className="st-btn" onClick={() => onSlate(true)}>Use the Pastor slate</button>}
                {c.fix === "today" && <button type="button" className="st-btn" onClick={() => onSlate(false)}>Use today's program</button>}
                {c.fix === "title" && <button type="button" className="st-btn" onClick={onClearTitle}>Clear the title</button>}
                {c.fix === "here" && <button type="button" className="st-btn" onClick={agent.here}>Start here instead</button>}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </details>
  );
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
type Slate = "full" | "simple" | "none";
export function SundaySettings({ prefs, onPrefs, token, church, isAdmin, open, folder, folderOk, onFolder, slate, onSlate, disabled }: {
  prefs: SundayPrefs; onPrefs: (p: Partial<SundayPrefs>) => void; token: string; church: string; isAdmin: boolean; open: boolean;
  folder: Folder | null; folderOk: boolean; onFolder: (f: Folder) => void; slate: Slate; onSlate: (s: Slate) => void; disabled: boolean;
}) {
  const [plan, setPlan] = useState<HelperPlan | null>(null);
  const [problem, setProblem] = useState("");
  const [screens, setScreens] = useState<Scr[]>([]);
  const wants = open && isAdmin;
  useEffect(() => {
    if (!wants) return;
    let gone = false;
    void helperPlan(token, church).then((r) => { if (!gone) { setPlan(r.plan); setProblem(r.problem); } });
    return () => { gone = true; };
  }, [wants, token, church]);
  const save = async (p: HelperPlan) => {
    const before = plan;
    setPlan(p);
    const r = await saveHelperPlan(token, church, p);
    setPlan(r.plan ?? before); setProblem(r.problem);
  };
  const turn = () => {
    const on = !prefs.on;
    onPrefs({ on });
    void save({ on, time: plan?.time ?? "07:30", days: plan?.days ?? [0] });
  };
  const days = plan?.days ?? [];
  // The last chosen day stays: with none, the switch is the way to turn it off
  const pick = (d: number) => {
    const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort((a, b) => a - b);
    if (plan && next.length) void save({ ...plan, on: true, days: next });
  };
  if (!isAdmin) return null;
  return (
    <section className="st-card" aria-label="Sunday agent">
      <div className="st-switch-row">
        <div>
          <h2 className="st-title" id="sun-on">Get this computer ready by itself</h2>
          <p className="st-hint">Starts the service, fills the projector and checks everything. Record then starts with no questions.</p>
        </div>
        <button type="button" role="switch" className="rc-switch" aria-checked={prefs.on} aria-labelledby="sun-on" disabled={disabled} onClick={turn}><span aria-hidden="true" /></button>
      </div>
      {prefs.on && <>
        {problem && <p className="st-hint st-warn" role="alert">{problem}</p>}
        {plan && <>
          <span className="st-field" id="sun-days">Open this page on</span>
          {plan.days ? <div className="sun-days" role="group" aria-labelledby="sun-days">
            {DAYS.map((name, d) => <button key={name} type="button" className="st-btn" aria-pressed={days.includes(d)} aria-label={name} onClick={() => pick(d)}>{name.slice(0, 3)}</button>)}
          </div> : <p className="st-hint">Sundays. To choose other days, download the Windows setup again (Live stream setup).</p>}
          <label htmlFor="sun-time">From this time</label>
          <input id="sun-time" type="time" value={plan.time} onChange={(e) => { if (e.target.value) void save({ ...plan, on: true, time: e.target.value }); }} />
          <p className="st-hint" role="status">Opens next: <strong>{nextOpening(plan, new Date())}</strong>. Keep the helper running until then.</p>
        </>}
        <label htmlFor="sun-slate">Slate at the start of the recording</label>
        <select id="sun-slate" value={slate} disabled={disabled} onChange={(e) => onSlate(e.target.value as Slate)}>
          <option value="full">Pastor: verse, date and pastor</option>
          <option value="simple">Standard: church name and date</option>
          <option value="none">No slate</option>
        </select>
        {canPickFolder() && <>
          <span className="st-field">Recordings folder</span>
          <button type="button" className="st-btn" disabled={disabled} onClick={() => void pickFolder().then((f) => { if (f) onFolder(f); })}>{folder ? `${folder.name} · Change` : "Choose a folder"}</button>
          <p className="st-hint">{!folder ? "Until a folder is chosen, Record asks where to save. Chrome refuses Downloads, Documents and Desktop themselves: make a new folder inside one of them and choose that." : folderOk ? "Record saves here by itself." : "Chrome will ask about this folder when you press Record. Choose Allow on every visit."}</p>
        </>}
        <label htmlFor="sun-monitor">Projector</label>
        <select id="sun-monitor" value={prefs.monitor} onChange={(e) => onPrefs({ monitor: e.target.value })}>
          <option value="">The other monitor</option>
          {prefs.monitor && !screens.some((s) => screenKey(s) === prefs.monitor) && <option value={prefs.monitor}>{prefs.monitor.slice(0, prefs.monitor.lastIndexOf("@")) || "Chosen monitor"}</option>}
          {screens.map((s, i) => <option key={screenKey(s)} value={screenKey(s)}>{`${s.label || `Monitor ${i + 1}`}${s.isPrimary ? " (main)" : ""}`}</option>)}
        </select>
        <button type="button" className="st-btn" onClick={() => void listScreens().then((l) => { if (l) setScreens([...l.screens]); else setProblem("Chrome did not list the monitors. Allow window management for this site, then try again."); })}>Find monitors</button>
      </>}
    </section>
  );
}
