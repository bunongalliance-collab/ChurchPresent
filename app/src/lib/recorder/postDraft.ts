// The words of a Facebook post while they are being made: the AI's draft, and what the person typed. The AI never
// writes over typed words by itself; Write another does, and Undo brings them back.
import { useCallback, useEffect, useRef, useState } from "react";
import type { PostFacts } from "./postFacts";
import type { PostsApi } from "./posts";

export interface DraftSource { title: string; list: string; facts: PostFacts }
type Words = { title: string; text: string };
export interface PostDraft extends Words {
  state: "idle" | "writing" | "ready" | "kept" | "failed";   // kept: the draft came after the person had typed
  error: string;
  canUndo: boolean;
  begin(from: DraftSource): void;
  again(): void;
  stop(): void;
  undo(): void;
  clear(): void;
  setTitle(v: string): void;
  setText(v: string): void;
}

export const withList = (invitation: string, list: string) => [invitation, list].filter(Boolean).join("\n\n");
const NONE: Words = { title: "", text: "" };

export function usePostDraft(api: Pick<PostsApi, "write">): PostDraft {
  const [words, setWords] = useState<Words>(NONE);
  const [state, setState] = useState<PostDraft["state"]>("idle");
  const [error, setError] = useState("");
  const [before, setBefore] = useState<Words | null>(null);
  const now = useRef(words); now.current = words;
  const write = useRef(api.write); write.current = api.write;
  const typed = useRef(false);
  const from = useRef<DraftSource | null>(null);
  const run = useRef<AbortController | null>(null);

  const cancel = useCallback(() => { run.current?.abort(); run.current = null; }, []);
  useEffect(() => cancel, [cancel]);

  // replace: the person asked for a new draft, so it may take the place of what is there
  const ask = useCallback(async (replace: boolean) => {
    const src = from.current;
    if (!src) return;
    cancel();
    const mine = run.current = new AbortController();
    if (replace) typed.current = false;
    setState("writing"); setError("");
    const r = await write.current(src.facts, mine.signal);
    if (run.current !== mine) return;
    run.current = null;
    if (!r.ok) { setState("failed"); setError(r.error); return; }
    if (typed.current) { setState("kept"); return; }
    if (replace) setBefore(now.current);
    setWords({ title: r.title, text: withList(r.invitation, src.list) });
    setState("ready");
  }, [cancel]);

  const edit = (w: Partial<Words>) => { typed.current = true; setWords((o) => ({ ...o, ...w })); };
  return {
    ...words, state, error, canUndo: !!before && state !== "writing",
    begin: useCallback((src: DraftSource) => {
      from.current = src; typed.current = false;
      setBefore(null); setWords({ title: src.title, text: src.list });
      void ask(false);
    }, [ask]),
    again: () => void ask(true),
    stop: () => { cancel(); setState("failed"); setError("Stopped. Type your own, or try again."); },
    undo: () => { if (before) { setWords(before); setBefore(null); typed.current = true; setState("ready"); } },
    clear: useCallback(() => { cancel(); from.current = null; setBefore(null); setWords(NONE); setState("idle"); setError(""); }, [cancel]),
    setTitle: (title) => edit({ title }),
    setText: (text) => edit({ text }),
  };
}
