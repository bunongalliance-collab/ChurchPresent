import { describe, expect, it } from "vitest";
import { withSermonTitle } from "./sermonPlan";
import type { Lines } from "./orderLines";

const lines = (items: { level: number; text: string }[]): Lines => ({
  0: [], 1: [], 2: items.map((x, i) => ({ id: String(i), ...x })), 3: [], 4: [],
});

describe("withSermonTitle", () => {
  it("puts the title under an empty Message item", () => {
    const out = withSermonTitle(lines([{ level: 0, text: "Message" }, { level: 0, text: "Response & Prayer" }]), "  The Good Shepherd ");
    const texts = out![2].map((x) => [x.level, x.text]);
    expect(texts).toEqual([[0, "Message"], [1, "The Good Shepherd"], [0, "Response & Prayer"]]);
  });

  it("never overwrites a sermon line someone already typed", () => {
    const typed = lines([{ level: 0, text: "Message" }, { level: 1, text: "Typed by hand" }]);
    expect(withSermonTitle(typed, "Plan title")).toBeNull();
  });

  it("does nothing without a title or without a Message item", () => {
    expect(withSermonTitle(lines([{ level: 0, text: "Message" }]), "   ")).toBeNull();
    expect(withSermonTitle(lines([{ level: 0, text: "Offering" }]), "Plan title")).toBeNull();
  });
});
