// The Live page's own setup, kept in this browser so it is still there after leaving the page:
// the custom lower third text, the lower third style, whether the lower third is hidden, and whether the custom text is on screen.
// Account work: listed in lib/accountData.ts (KEYS), so each signed-in account keeps its own.
import { LOWER_STYLES, type LowerStyle } from "./lowerThird";

export const SETUP_KEY = "recorderSetup";

export interface LiveSetup {
  custom: { title: string; subtitle: string };
  lowerStyle: LowerStyle;
  hidden: boolean;
  customOn: boolean;
}

export const DEFAULT_SETUP: LiveSetup = {
  custom: { title: "", subtitle: "" },
  lowerStyle: "noel-evergreen",
  hidden: false,
  customOn: false,
};

const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 200) : "");

/** Reads the saved setup. Anything missing or wrong falls back to the default. */
export function readSetup(storage: Pick<Storage, "getItem"> = localStorage): LiveSetup {
  try {
    const raw = JSON.parse(storage.getItem(SETUP_KEY) || "{}");
    const styleOk = LOWER_STYLES.some((o) => o.id === raw.lowerStyle);
    return {
      custom: { title: text(raw.custom?.title), subtitle: text(raw.custom?.subtitle) },
      lowerStyle: styleOk ? raw.lowerStyle : DEFAULT_SETUP.lowerStyle,
      hidden: raw.hidden === true,
      customOn: raw.customOn === true,
    };
  } catch {
    return DEFAULT_SETUP;
  }
}

/** Saves the setup. Storage can be blocked; the page keeps working without it. */
export function writeSetup(s: LiveSetup, storage: Pick<Storage, "setItem"> = localStorage) {
  try { storage.setItem(SETUP_KEY, JSON.stringify(s)); } catch { /* storage blocked */ }
}
