import { useCallback, useEffect, useRef, useState } from "react";
import { useChurch } from "../church";
import { getSuggestion, recordOutcome } from "./index";
import type { Mode, Scope, Suggestion } from "./rules";

interface Options {
  value: string;                          // what the field holds now ("" = empty)
  setValue: (value: string) => void;
  form: string;                           // which record is open; another one starts afresh
  mayFill?: boolean;                      // a new record: a sure value may fill the empty field. Otherwise only a button.
  allowed?: (value: string) => boolean;   // is the value still one of the choices?
}
export interface AdaptiveField {
  mode: Mode | null; value: string;       // for <AdaptiveHint />
  undo: () => void; pick: () => void;
  record: (final: string) => void;        // after the save succeeded
  reset: () => void;                      // a fresh form with nothing saved in between
}

// A suggestion for one form field (rules in rules.ts). It fills only an empty field that nobody has touched, once;
// after Undo or a choice by hand it stays quiet until another record is opened. contextKey null: no suggestion yet.
export function useAdaptiveField(scope: Scope, contextKey: string | null, o: Options): AdaptiveField {
  const church = useChurch().current?.id ?? "";
  const [round, setRound] = useState(0);
  const form = `${o.form}|${round}`;
  const [found, setFound] = useState<{ for: string; s: Suggestion } | null>(null);
  const [filled, setFilled] = useState("");          // the value this hook put in, while it is still there
  const [quiet, setQuiet] = useState("");            // the form where someone chose by hand, or pressed Undo
  const undone = useRef(false);
  const shown = useRef<Suggestion | null>(null);     // what this form was shown, for the outcome
  const now = useRef(o);
  now.current = o;

  const ask = `${church}|${form}|${contextKey ?? ""}`;
  const s = found?.for === ask ? found.s : null;
  const choices = o.allowed;
  const open = !!s && (choices?.(s.value) ?? true);

  // Another record: forget what happened on the last one
  const last = useRef(form);
  useEffect(() => {
    if (last.current === form) return;
    last.current = form;
    undone.current = false; shown.current = null;
    setFilled("");
  }, [form]);

  useEffect(() => {
    if (!now.current.value) shown.current = null;   // a button for an earlier key is gone
    if (!contextKey) return;
    let live = true;
    void getSuggestion(scope, contextKey, (v) => now.current.allowed?.(v) ?? true).then((r) => { if (live) setFound(r && { for: ask, s: r }); });
    return () => { live = false; };
  }, [scope, contextKey, ask]);

  // The key changed (for example the lyrics turned out to be Vietnamese): take back a fill nobody touched
  const filledFor = useRef("");
  useEffect(() => {
    if (!filled || filledFor.current === ask) return;
    if (filledFor.current.startsWith(`${church}|${form}|`) && now.current.value === filled) now.current.setValue("");
    shown.current = null;
    setFilled("");
  }, [ask, filled, church, form]);

  useEffect(() => {
    if (quiet === form) return;
    if (o.value) { if (o.value !== filled) { setQuiet(form); setFilled(""); } return; }
    if (filled) { if (filledFor.current === ask) { setQuiet(form); setFilled(""); } return; }   // emptied by hand
    if (!s || !open) return;
    if (s.mode === "autofill" && now.current.mayFill) {
      shown.current = s;
      filledFor.current = ask;
      setFilled(s.value);
      now.current.setValue(s.value);
    } else shown.current = { value: s.value, mode: "chip" };
  }, [o.value, filled, s, open, quiet, form, ask]);

  const undo = useCallback(() => { undone.current = true; setQuiet(form); setFilled(""); now.current.setValue(""); }, [form]);
  const pick = useCallback(() => { if (s) { setQuiet(form); now.current.setValue(s.value); } }, [s, form]);
  const record = useCallback((final: string) => {
    recordOutcome({ scope, contextKey, shown: shown.current, undone: undone.current, final });
    undone.current = false; shown.current = null;
  }, [scope, contextKey]);
  const reset = useCallback(() => setRound((n) => n + 1), []);

  const isFill = !!filled && o.value === filled;
  const mode: Mode | null = isFill ? "autofill" : s && open && !o.value && quiet !== form && !(s.mode === "autofill" && o.mayFill) ? "chip" : null;
  return { mode, value: isFill ? filled : s?.value ?? "", undo, pick, record, reset };
}
