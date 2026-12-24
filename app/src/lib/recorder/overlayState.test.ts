import { describe, it, expect } from "vitest";
import { overlayState, lowerThirdAllowed, cardAllowed, type OverlayInput } from "./overlayState";

const base: OverlayInput = { live: false, recording: false, introPlaying: false, preview: false };

describe("overlayState", () => {
  it("is none when nothing is on", () => {
    expect(overlayState(base)).toBe("none");
  });

  it("is preview-slate when only the preview is on", () => {
    expect(overlayState({ ...base, preview: true })).toBe("preview-slate");
  });

  it("is record-intro while recording and the intro plays", () => {
    expect(overlayState({ ...base, recording: true, introPlaying: true })).toBe("record-intro");
  });

  it("is none while recording after the intro", () => {
    expect(overlayState({ ...base, recording: true, introPlaying: false })).toBe("none");
  });

  it("is live when going live, whatever else is on", () => {
    expect(overlayState({ live: true, recording: true, introPlaying: true, preview: true })).toBe("live");
  });

  it("never reports preview while recording with the intro (preview is cancelled by recording)", () => {
    expect(overlayState({ ...base, recording: true, introPlaying: true, preview: true })).toBe("record-intro");
  });
});

describe("lowerThirdAllowed", () => {
  const on = { state: "none" as const, ltHidden: false, cardOn: false, blackout: false };

  it("is allowed in the normal picture, as today", () => {
    expect(lowerThirdAllowed(on)).toBe(true);
  });

  it("is hidden when LT ON is off", () => {
    expect(lowerThirdAllowed({ ...on, ltHidden: true })).toBe(false);
  });

  it("is hidden under a video card (SHOWING NOW), as today", () => {
    expect(lowerThirdAllowed({ ...on, cardOn: true })).toBe(false);
  });

  it("is hidden on a black screen, as today", () => {
    expect(lowerThirdAllowed({ ...on, blackout: true })).toBe(false);
  });

  it("is hidden during the preview slate, even with LT ON", () => {
    expect(lowerThirdAllowed({ ...on, state: "preview-slate" })).toBe(false);
  });

  it("keeps the same answer in every live and record state as before (LT ON still shows)", () => {
    expect(lowerThirdAllowed({ ...on, state: "live" })).toBe(true);
    expect(lowerThirdAllowed({ ...on, state: "none" })).toBe(true);
  });
});

describe("cardAllowed", () => {
  it("blocks cards only during the recorded intro", () => {
    expect(cardAllowed("record-intro")).toBe(false);
    expect(cardAllowed("none")).toBe(true);
    expect(cardAllowed("preview-slate")).toBe(true);
    expect(cardAllowed("live")).toBe(true);
  });
});
