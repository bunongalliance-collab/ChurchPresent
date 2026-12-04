import { describe, expect, it } from "vitest";
import { displayNameOf, signUpNameData } from "./displayName";

describe("displayNameOf", () => {
  it("uses the saved display name", () => {
    expect(displayNameOf({ email: "a@b.c", user_metadata: { display_name: "Mary Sok" } })).toBe("Mary Sok");
  });
  it("falls back to full_name, then the email", () => {
    expect(displayNameOf({ email: "a@b.c", user_metadata: { full_name: "Mary" } })).toBe("Mary");
    expect(displayNameOf({ email: "a@b.c", user_metadata: {} })).toBe("a@b.c");
    expect(displayNameOf({ email: "a@b.c", user_metadata: { display_name: "  " } })).toBe("a@b.c");
  });
});

describe("signUpNameData", () => {
  it("saves the same trimmed name as display_name and full_name", () => {
    expect(signUpNameData("  Mary Sok ")).toEqual({ display_name: "Mary Sok", full_name: "Mary Sok" });
  });
});
