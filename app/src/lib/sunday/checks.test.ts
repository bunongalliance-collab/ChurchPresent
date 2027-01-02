import { describe, expect, it } from "vitest";
import { runsOn } from "../liveService";
import { buildChecks, headline, mayRebuild, type Known } from "./checks";

const READY: Known = {
  online: true, signedIn: true, admin: true, program: "ready", programTitle: "Sunday Service", programDate: "", slides: { count: 86, warnings: [] }, changed: false,
  service: "running", serviceError: "", mustChoose: false, blocked: false, opened: true, screen: { place: "filled" }, presenter: "open",
  camera: { error: "", on: true, frames: 30, height: 1080, fps: 30, low: false },
  sound: { error: "", none: false, muted: false, on: true, asleep: false, heardMs: 200 }, following: true, record: "folder",
  church: { name: "Test Church", other: false }, slate: { pick: "full", state: "ready", reference: "John 3:16", pastor: "Jordan Lee" }, oldTitle: "",
};
const at = (id: string, over: Partial<Known>) => buildChecks({ ...READY, ...over }).find((c) => c.id === id);

describe("the Sunday checks", () => {
  it("says Ready to record only when every check is ready", () => {
    expect(buildChecks(READY).every((c) => c.mark === "ok")).toBe(true);
    expect(headline(buildChecks(READY))).toBe("Ready to record");
    expect(headline(buildChecks({ ...READY, sound: { ...READY.sound, heardMs: null } }))).toBe("1 thing to check");
    expect(headline(buildChecks({ ...READY, camera: { ...READY.camera, frames: 0 } }))).toBe("Getting ready…");
  });
  it("stops at sign-in, and at a missing program", () => {
    expect(at("signin", { signedIn: false })?.mark).toBe("warn");
    expect(at("program", { signedIn: false })).toBeUndefined();
    expect(at("program", { program: "none", slides: null, service: "no" })?.say).toContain("No program for today");
    expect(at("slides", { program: "none", slides: null, service: "no" })).toBeUndefined();
  });
  it("says when it uses another day's program, with its date for the person only", () => {
    const c = at("program", { programDate: "Sun 3 Jan" })!;
    expect(c).toMatchObject({ mark: "warn", more: ["Sunday Service · Sun 3 Jan"] });
    expect(c.say).toContain("None for today");
  });
  it("offers to open the Presenter when it is missing, also with the slides on the projector", () => {
    expect(at("presenter", {})!.mark).toBe("ok");
    expect(at("presenter", { presenter: "blocked" })).toMatchObject({ mark: "warn", fix: "presenter" });
    expect(at("presenter", { presenter: "closed" })).toMatchObject({ mark: "warn", fix: "presenter" });
    expect(at("projector", { presenter: "closed" })!.mark).toBe("ok");
  });
  it("a service counts as today's by its date or by when it was started", () => {
    const now = new Date(2026, 11, 29, 9).getTime();
    expect(runsOn({ serviceDate: "2026-12-29", startedAt: 0 }, "2026-12-29")).toBe(true);
    expect(runsOn({ serviceDate: "2026-12-27", startedAt: now }, "2026-12-29")).toBe(true);
    expect(runsOn({ serviceDate: "2026-12-27", startedAt: now - 3 * 86_400_000 }, "2026-12-29")).toBe(false);
    expect(runsOn({ serviceDate: "", startedAt: "" }, "2026-12-29")).toBe(false);
  });
  it("names what is missing for the person, but not in the words given to the AI", () => {
    const c = at("slides", { slides: { count: 4, warnings: ['"12. Holy" has no lyrics saved.'] } })!;
    expect(c).toMatchObject({ mark: "warn", more: ['"12. Holy" has no lyrics saved.'] });
    expect(buildChecks({ ...READY, slides: { count: 4, warnings: ["Mary"] } }).map((x) => x.say).join()).not.toContain("Mary");
  });
  it("says what the projector needs", () => {
    expect(at("projector", { screen: { place: "click" } })?.say).toContain("Click the projector");
    expect(at("projector", { screen: { place: "none" } })).toMatchObject({ mark: "warn", say: expect.stringContaining("Extend") });
    expect(at("projector", { screen: { place: "choose" } })?.say).toContain("Choose the projector");
    expect(at("projector", { screen: { place: "open" } })?.mark).toBe("warn");
    expect(at("projector", { screen: {} })?.mark).toBe("warn");   // opened by Start service: it does not report full screen
    expect(at("projector", { screen: null, blocked: true })?.fix).toBe("windows");
    expect(at("projector", { screen: null })?.fix).toBe("windows");
    expect(at("projector", { screen: null, opened: false })?.mark).toBe("wait");
  });
  it("does not take over from another computer", () => {
    expect(at("service", { service: "elsewhere" })?.fix).toBe("here");
    expect(at("projector", { service: "elsewhere" })).toBeUndefined();
  });
  it("treats silence as something to check, never as ready", () => {
    expect(at("sound", { sound: { ...READY.sound, heardMs: 10_001 } })?.mark).toBe("warn");
    expect(at("sound", { sound: { ...READY.sound, asleep: true } })?.say).toContain("Click");
    expect(at("sound", { sound: { ...READY.sound, muted: true } })?.mark).toBe("warn");
  });
  it("shows the church name on the video, and asks when it is missing or changed", () => {
    expect(at("church", {})).toMatchObject({ mark: "ok", more: ["Test Church"] });
    expect(at("church", { church: { name: "", other: false } })?.mark).toBe("warn");
    expect(at("church", { church: { name: "Second Church", other: true } })).toMatchObject({ mark: "warn", more: ["Second Church"] });
  });
  it("flags a slate that is missing, empty or from another day", () => {
    const slate = (o: Partial<Known["slate"]>, over: Partial<Known> = {}) => at("slate", { slate: { ...READY.slate, ...o }, ...over });
    expect(slate({})).toMatchObject({ mark: "ok", more: ["John 3:16 · Jordan Lee"] });
    expect(slate({ pick: "none" })).toMatchObject({ mark: "warn", fix: "slate" });
    expect(slate({ pick: "simple", state: "other" })?.mark).toBe("ok");
    expect(slate({ state: "loading" })?.mark).toBe("wait");
    expect(slate({ state: "other" })).toMatchObject({ mark: "warn", fix: "today" });
    expect(slate({ state: "other" }, { programDate: "Sun 3 Jan" })?.fix).toBeUndefined();   // there is none for today to use
    expect(slate({ state: "empty" })?.say).toContain("no Today's Verse for the slate");
    expect(slate({ pastor: "" })?.mark).toBe("warn");
    expect(slate({ pick: "none" }, { record: "off" })).toBeUndefined();   // Record asks
  });
  it("flags a title left from an earlier recording", () => {
    expect(at("title", {})).toBeUndefined();
    expect(at("title", { oldTitle: "Faith in the Storm" })).toMatchObject({ mark: "warn", fix: "title", more: ["Faith in the Storm"] });
  });
  it("keeps names and titles out of the words given to the AI", () => {
    const said = buildChecks({ ...READY, oldTitle: "Faith in the Storm" }).map((c) => c.say).join();
    for (const name of ["Test Church", "John 3:16", "Jordan Lee", "Faith in the Storm"]) expect(said).not.toContain(name);
  });
  it("changes slides only on the first one, and never while recording", () => {
    expect(mayRebuild({ busy: false, index: 0 })).toBe(true);
    expect(mayRebuild({ busy: false, index: 1 })).toBe(false);
    expect(mayRebuild({ busy: true, index: 0 })).toBe(false);
    expect(mayRebuild({ busy: false, index: 0, added: true })).toBe(false);   // a song was added by hand
  });
});
