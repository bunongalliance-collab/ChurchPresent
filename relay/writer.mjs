// Asks the AI on this computer (Ollama) for a draft of a Facebook post. Nothing leaves the computer: only models that
// run here are used. It never writes while a recording or a live stream runs, and leaves the memory when one starts.

import fs from "node:fs/promises";
import path from "node:path";
import { chatBody, checkDraft, cleanFacts, givenPassages, readDraft, usableModels } from "./writer-rules.mjs";

const CLOSED = "Ollama is not running on this computer. Type your own, or open Ollama and try again.";
const EMPTY = "Ollama has no AI model yet. Download one in Ollama, such as qwen3.5:4b, then try again.";
const BUSY = "The AI waits while you are recording or live. Type your own, or try again after.";

export function createWriter({ file, url = "http://127.0.0.1:11434", busy = () => false, fetchImpl = fetch, limit = 180_000, fresh = 10_000, log = console.log }) {
  let choice = null;       // null = not chosen yet, "" = off, or a model's name
  let models = null;       // null = Ollama did not answer
  let lookedAt = 0;
  let looking = null;
  let current = null;      // the draft being written: AbortController
  let loaded = "";         // the model that may still be in memory

  const ask = async (p, body, signal) => {
    const r = await fetchImpl(`${url}${p}`, body === undefined ? { signal } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
    const answer = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(String(answer.error || `HTTP ${r.status}`)), { said: true });
    return answer;
  };

  async function start() {
    try { const v = JSON.parse(await fs.readFile(file, "utf8")).model; if (typeof v === "string") choice = v; } catch { /* nothing chosen yet */ }
  }
  const look = (now = false) => {
    if (!now && Date.now() - lookedAt < fresh) return Promise.resolve();
    looking ??= ask("/api/tags", undefined, AbortSignal.timeout(2500))
      .then((t) => { models = usableModels(t); }, () => { models = null; })
      .finally(() => { lookedAt = Date.now(); looking = null; });
    return looking;
  };
  // The chosen model, or the newest one when none was chosen or the chosen one was removed
  const model = () => (choice === "" ? "" : models?.includes(choice) ? choice : models?.[0] ?? "");

  async function view() {
    if (choice !== "") await look();
    else void look();
    return { state: choice === "" ? "off" : !models ? "closed" : !models.length ? "empty" : "ready", model: model(), models: models ?? [] };
  }
  async function choose(name) {
    if (typeof name !== "string") return "Pick a model from the list.";
    await look(true);
    if (name !== "" && !models?.includes(name)) return "That model is not in Ollama on this computer.";
    choice = name;
    if (name === "") halt();
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(`${file}.tmp`, JSON.stringify({ model: name }), { mode: 0o600 });
    await fs.rename(`${file}.tmp`, file);
    return "";
  }

  // Stop writing and give the memory back
  function halt() {
    current?.abort();
    if (!loaded) return;
    const name = loaded;
    loaded = "";
    ask("/api/generate", { model: name, keep_alive: 0 }, AbortSignal.timeout(10_000)).catch(() => { /* Ollama was closed: nothing to free */ });
  }

  async function write(input, signal) {
    if (choice === "") return { ok: false, error: "The AI writer is off in Settings." };
    if (busy()) return { ok: false, error: BUSY };
    current?.abort();                       // one draft at a time: the newest ask wins
    const mine = current = new AbortController();
    const slow = AbortSignal.timeout(limit);
    const all = AbortSignal.any([mine.signal, slow, ...(signal ? [signal] : [])]);
    try {
      await look(true);
      if (!models) return { ok: false, error: CLOSED };
      if (!models.length) return { ok: false, error: EMPTY };
      if (all.aborted) return { ok: false, error: BUSY };
      const name = model(), facts = cleanFacts(input);
      loaded = name;
      // Some models think aloud first, which takes minutes here: ask those not to
      const about = await ask("/api/show", { model: name }, all).catch((e) => { if (all.aborted) throw e; return {}; });
      const thinks = Array.isArray(about.capabilities) && about.capabilities.includes("thinking");
      // The last try goes without the whole service: a plain draft is better than none
      const tries = facts.service.length ? [facts, facts, { ...facts, service: [] }] : [facts, facts];
      let strict = "";
      for (const told of tries) {
        const r = await ask("/api/chat", chatBody(name, told, { thinks, strict }), all);
        const read = readDraft(r.message?.content, r.done_reason !== "length"), draft = read && givenPassages(read, facts);
        const wrong = draft ? checkDraft(draft, facts) : "no draft";
        if (!wrong) return { ok: true, ...draft };
        log(`Draft not used: ${wrong}`);
        strict = wrong === "no draft" ? "no title and invitation" : wrong;
      }
      return { ok: false, error: "The AI's draft added things that were not in the service, so it was not used. Type your own, or try again." };
    } catch (e) {
      if (slow.aborted) { halt(); return { ok: false, error: "The AI took too long. Type your own, or pick a smaller model in Settings." }; }
      if (all.aborted) return { ok: false, error: busy() ? BUSY : "Stopped." };
      log(`Draft failed: ${e.message}`);
      return { ok: false, error: e.said ? `Ollama said: ${e.message.slice(0, 200)}` : CLOSED };
    } finally { if (current === mine) current = null; }
  }

  // A short answer to a question this helper makes itself (the Sunday checks). "" when there is none: it is only an extra.
  // It never takes the place of a draft, and stops like one when a recording or a live stream starts.
  async function say(make, signal, wait = 60_000) {
    if (choice === "" || busy() || current) return "";
    const mine = current = new AbortController();
    const all = AbortSignal.any([mine.signal, AbortSignal.timeout(wait), ...(signal ? [signal] : [])]);
    try {
      await look();
      const name = model();
      if (!name || all.aborted) return "";
      loaded = name;
      const about = await ask("/api/show", { model: name }, all);
      const r = await ask("/api/chat", make(name, Array.isArray(about.capabilities) && about.capabilities.includes("thinking")), all);
      return String(r.message?.content ?? "");
    } catch { return ""; } finally { if (current === mine) current = null; }
  }

  return { start, view, choose, write, say, halt };
}
