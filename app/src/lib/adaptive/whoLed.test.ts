import { expect, it } from "vitest";
import { whoLed } from "./whoLed";

it("lists each item with the saved people under it, once", () => {
  const line = (level: number, text: string) => ({ id: `${level}${text}`, level, text });
  const lines = {
    0: [line(0, "Opening  Prayer"), line(1, "Details"), line(2, "y bion"), line(2, "Someone Else"), line(0, "Welcome"), line(1, "Y Bion")],
    1: [line(0, "Songs of Praise"), line(1, "A"), line(2, "H Rok"), line(1, "B"), line(2, "H Rok"), line(2, "Y Bion")],
  };
  expect(whoLed(lines, ["Y Bion", "H Rok"])).toEqual([
    { item: "opening prayer", who: "Y Bion" },
    { item: "songs of praise", who: "H Rok" }, { item: "songs of praise", who: "Y Bion" },
  ]);
});
