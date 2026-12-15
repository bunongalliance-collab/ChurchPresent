import { describe, expect, it } from "vitest";
import { followProblem } from "./follow";

describe("followProblem", () => {
  it("local follows with no problem in a browser that has channels", () => {
    expect(followProblem("local", false, "", "", true)).toBe("");
    expect(followProblem("local", false, "", "", false)).toMatch(/Chrome or Edge/);
  });

  it("another computer needs the database and an 8-letter code", () => {
    expect(followProblem("code", false, "ABCDEFGH", "", true)).toMatch(/database settings/);
    expect(followProblem("code", true, "ABC", "", true)).toMatch(/8-letter/);
    expect(followProblem("code", true, "ABCDEFGH", "", true)).toBe("");
  });

  it("the church's service needs the database and a signed-in church", () => {
    expect(followProblem("church", false, "", "c1", true)).toMatch(/database settings/);
    expect(followProblem("church", true, "", "", true)).toMatch(/Sign in/);
    expect(followProblem("church", true, "", "c1", true)).toBe("");
  });
});
