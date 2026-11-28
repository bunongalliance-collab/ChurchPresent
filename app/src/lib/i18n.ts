import { createElement, Fragment, useEffect, useState, type ReactNode } from "react";
import { BOOKS_VI, VI } from "./vi";

// App words in English or Vietnamese, for the Nau Mpro App and the Bible reader (Nau Brah Ndu Ngơi).
// The English text is the key: t("Songs") gives "Bài hát" in Vietnamese. {name} in a key is filled from vars.
// The choice is kept on the phone; the first time, the phone's language decides. Songs and Bible text are not translated.

export type Lang = "en" | "vi";
const KEY = "appLang";

function initial(): Lang {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === "en" || saved === "vi") return saved;
  } catch { /* storage blocked */ }
  return (navigator.languages?.[0] ?? navigator.language ?? "").toLowerCase().startsWith("vi") ? "vi" : "en";
}

let current: Lang = initial();
const listeners = new Set<(l: Lang) => void>();

export const getLang = () => current;
export function setLang(l: Lang) {
  current = l;
  try { localStorage.setItem(KEY, l); } catch { /* storage blocked */ }
  document.documentElement.lang = l;
  listeners.forEach((f) => f(l));
}

// The locale for dates: Vietnamese, or the phone's own
export const locale = (l: Lang = current) => (l === "vi" ? "vi-VN" : undefined);

export function translate(en: string, vars?: Record<string, string | number>, l: Lang = current): string {
  let s = l === "vi" ? VI[en] ?? en : en;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}
export type T = (en: string, vars?: Record<string, string | number>) => string;

// In a component: const { t, lang, setLang } = useLang();
export function useLang() {
  const [lang, set] = useState<Lang>(current);
  useEffect(() => { listeners.add(set); set(current); document.documentElement.lang = current; return () => { listeners.delete(set); }; }, []);
  const t: T = (en, vars) => translate(en, vars, lang);
  return { t, lang, setLang };
}

// Text with **bold** parts (for steps like "Tap **Share**"), as React nodes
export function rich(text: string): ReactNode {
  return createElement(Fragment, null, ...text.split("**").map((part, i) => (i % 2 ? createElement("b", { key: i }, part) : part)));
}

// A Bible book's Vietnamese name (the English name when there is none)
export const bookNameVi = (code: string, fallback: string) => BOOKS_VI[code] ?? fallback;
