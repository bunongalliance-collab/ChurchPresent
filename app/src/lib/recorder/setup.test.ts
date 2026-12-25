import { describe, it, expect } from "vitest";
import { DEFAULT_SETUP, SETUP_KEY, readSetup, writeSetup } from "./setup";

function memory(initial?: string) {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETUP_KEY, initial);
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
  };
}

describe("live setup storage", () => {
  it("starts from the defaults when nothing is saved", () => {
    expect(readSetup(memory())).toEqual(DEFAULT_SETUP);
  });

  it("keeps the custom text, style, hidden and on-screen state after a save", () => {
    const store = memory();
    const s = { custom: { title: "Peace", subtitle: "Mpăn" }, lowerStyle: "round-3" as const, hidden: true, customOn: true };
    writeSetup(s, store);
    expect(readSetup(store)).toEqual(s);
  });

  it("falls back to defaults for bad JSON or unknown values", () => {
    expect(readSetup(memory("{not json"))).toEqual(DEFAULT_SETUP);
    const r = readSetup(memory(JSON.stringify({ lowerStyle: "neon", hidden: "yes", custom: { title: 5 } })));
    expect(r).toEqual(DEFAULT_SETUP);
  });

  it("caps very long custom text", () => {
    const r = readSetup(memory(JSON.stringify({ custom: { title: "x".repeat(500), subtitle: "" } })));
    expect(r.custom.title.length).toBe(200);
  });
});
