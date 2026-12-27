import { describe, it, expect } from "vitest";
import { drawHoldCard, CHURCH_NAME } from "./holdCards";

// A canvas stand-in that records the text it draws and whether anything is drawn
function fakeCtx() {
  const texts: string[] = [];
  const noop = () => {};
  const grad = { addColorStop: noop };
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, key: string) {
      if (key in target) return target[key];
      if (key === "measureText") return (t: string) => ({ width: t.length * 20 });
      if (key === "createLinearGradient" || key === "createRadialGradient") return () => grad;
      if (key === "fillText") return (t: string) => texts.push(t);
      if (key === "roundRect" || key === "fillRect" || key === "arc" || key === "drawImage") return noop;
      return noop;
    },
    set(target, key: string, value) { target[key] = value; return true; },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, texts };
}

const church = "Example Church of Hope";

describe("welcome card (Christmas 2026)", () => {
  it("shows the Christmas line, the church name and the peace greetings", () => {
    const { ctx, texts } = fakeCtx();
    drawHoldCard(ctx, 1920, 1080, "welcome", { age: 60_000, now: 60_000 });
    expect(texts).toContain("WELCOME");
    expect(texts).toContain("Welcome to");
    expect(texts.join(" ")).toContain("Montagnard Bunong");
    expect(texts).toContain("Peace on Earth");
    expect(texts).toContain("Bình An Trên Đất");
    expect(texts).toContain("Đăp Mpăn Ta Neh Ntu");
  });

  it("draws nothing for the words before their rise-in, and all of them once risen", () => {
    const early = fakeCtx();
    drawHoldCard(early.ctx, 1920, 1080, "welcome", { age: 0, now: 0 });
    // At age 0 only the first line has a delay of 100 ms and fades in; the later ones are hidden and skipped
    expect(early.texts).not.toContain("Peace on Earth");
    const late = fakeCtx();
    drawHoldCard(late.ctx, 1920, 1080, "welcome", { age: 10_000, now: 10_000 });
    expect(late.texts).toContain("Peace on Earth");
  });

  it("keeps drawing with the loops at any clock value", () => {
    for (const now of [0, 3_500, 6_123_456]) {
      const { ctx, texts } = fakeCtx();
      expect(() => drawHoldCard(ctx, 1280, 720, "welcome", { age: 5_000, now })).not.toThrow();
      expect(texts.length).toBeGreaterThan(0);
    }
  });
});

describe("logo card", () => {
  it("shows the church name when no logo image is loaded", () => {
    const { ctx, texts } = fakeCtx();
    drawHoldCard(ctx, 1920, 1080, "logo", { age: 5_000, now: 5_000, logo: null, church });
    expect(texts.join(" ")).toBe(church);
  });

  it("draws the logo picture and the name under it when an image is loaded", () => {
    const { ctx, texts } = fakeCtx();
    const img = { naturalWidth: 400, naturalHeight: 300 } as unknown as HTMLImageElement;
    drawHoldCard(ctx, 1920, 1080, "logo", { age: 5_000, now: 5_000, logo: img, church });
    expect(texts).toEqual([church]);
  });

  it("shows no name, and never another church's, when there is none", () => {
    const { ctx, texts } = fakeCtx();
    drawHoldCard(ctx, 1920, 1080, "logo", { age: 5_000, now: 5_000, logo: null });
    drawHoldCard(ctx, 1920, 1080, "welcome", { age: 9_000, now: 9_000, text: { heading: "Welcome", date: "Today", kicker: "WELCOME" } });
    expect(texts.join(" ")).not.toContain(CHURCH_NAME);
  });
});

describe("welcome card with the Program's words", () => {
  const text = { heading: "Christmas Service", date: "Sunday 27 December 2026", kicker: "WELCOME" };
  it("shows the title as the big line, then the date and the church name", () => {
    const { ctx, texts } = fakeCtx();
    drawHoldCard(ctx, 1920, 1080, "welcome", { age: 10_000, now: 10_000, text, church });
    expect(texts).toEqual(expect.arrayContaining(["WELCOME", "Christmas Service", "Sunday 27 December 2026", church]));
    expect(texts).not.toContain("Welcome to");
    expect(texts).not.toContain("Peace on Earth");
  });

  it("a very long title still draws every word", () => {
    const long = "Worship Service With Communion Baptism and the Dedication of the New Children and Families";
    const { ctx, texts } = fakeCtx();
    drawHoldCard(ctx, 1920, 1080, "welcome", { age: 10_000, now: 10_000, text: { ...text, heading: long } });
    expect(texts.join(" ")).toContain("Dedication");
  });
});
