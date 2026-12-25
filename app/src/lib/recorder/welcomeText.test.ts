import { describe, expect, it } from "vitest";
import { welcomeLines } from "./welcomeText";

const today = new Date("2026-12-20T10:00:00");

describe("welcomeLines", () => {
  it("uses the Program title and date", () => {
    const w = welcomeLines({ title: "Christmas Service", date: "2026-12-27" }, "", today);
    expect(w.heading).toBe("Christmas Service");
    expect(w.date).toBe("Sunday 27 December 2026");
    
  });

  it("a typed text replaces the Program title", () => {
    expect(welcomeLines({ title: "Christmas Service", date: "2026-12-27" }, "  Peace on Earth ", today).heading).toBe("Peace on Earth");
  });

  it("no Program: Welcome and today's date", () => {
    const w = welcomeLines(null, "", today);
    expect(w.heading).toBe("Welcome");
    expect(w.date).toBe("Sunday 20 December 2026");
  });

  it("a Program with no title falls back to Welcome", () => {
    expect(welcomeLines({ title: "  ", date: "2026-12-27" }, "", today).heading).toBe("Welcome");
  });

  it("the kicker is WELCOME whatever the Program date", () => {
    expect(welcomeLines({ title: "", date: "2027-01-03" }, "", today).kicker).toBe("WELCOME");
  });
});
