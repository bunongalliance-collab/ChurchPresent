import { describe, expect, it } from "vitest";
import { cleanLines, HARD } from "./hardLines";
import { splitNote, splitSong, type Split } from "./songParts";

const ok = (s: Split) => { if ("error" in s) throw new Error(s.error); return s; };
const words = (t: string) => cleanLines(t).split(/\s+/).filter(Boolean);
const V1 = "Mât ton nau Brah Amoh Yê-su\năn lĕ rngôch bunuyh tâm rnê";
const V2 = "Mâu dơi he chuêl ôh nau Păng rŏng\nmâu dơi chuêl nau Păng yỗ";
const C = "Gâp tâm rnê Păng, gâp tâm rnê Păng\nmât ton ma Biăp Ueh Brah Ndu";
const E1 = "Praise the name of Jesus\nlet all the people sing", E2 = "We can not forget His goodness\nnor forget His love";

describe("Split verses", () => {
  it("numbers the verses, and the part that comes back is the chorus", () => {
    const r = ok(splitSong([V1, C, V2, C].join("\n\n")));
    expect(r.text).toBe(`Verse 1\n${V1}\n\nChorus\n${C}\n\nVerse 2\n${V2}\n\nChorus\n${C}`);
    expect(splitNote(r)).toBe("2 verses and the chorus 2 times found.");
  });
  it("finds the chorus in a song pasted without gaps", () => {
    expect(ok(splitSong([V1, C, V2, C].join("\n"))).text).toBe(ok(splitSong([V1, C, V2, C].join("\n\n"))).text);
  });
  it("reads the labels of other sites and books", () => {
    const r = ok(splitSong(`1.\n${V1}\n\nĐiệp khúc:\n${C}\n\n2.\n${V2}\n\nĐK\n${C}`));
    expect(r.text).toBe(`Verse 1\n${V1}\n\nChorus\n${C}\n\nVerse 2\n${V2}\n\nChorus\n${C}`);
    expect(ok(splitSong(`1. ${V1}\n\n2. ${V2}`)).text).toBe(`Verse 1\n${V1}\n\nVerse 2\n${V2}`);
  });
  it("finds the chorus between numbered verses", () => {
    expect(ok(splitSong(`1. ${V1}\n\n${C}\n\n2. ${V2}\n\n${C}`)).text).toBe(ok(splitSong([V1, C, V2, C].join("\n\n"))).text);
  });
  it("leaves labels, slide breaks inside a verse, typed Returns, the title and the number", () => {
    const song = `Title: Nau Mprơ\nNumber: 1001\nVerse 1\nMât ton nau\n${HARD}Brah Amoh\n\nYê-su Krist`;
    expect(ok(splitSong(song)).text).toBe(song);
  });
  it("says so when nothing shows where the verses begin", () => {
    expect(splitSong(`${V1}\n${V2}`)).toHaveProperty("error");
    expect(splitSong("")).toHaveProperty("error");
    expect(splitSong(`${V1}\n${V1}`)).toHaveProperty("error");   // sung twice in a row is not a chorus
  });
  it("puts the English under each part, pasted after the song, verse by verse or line by line", () => {
    const want = `Verse 1\n${V1}\n${HARD}${E1}\n\nVerse 2\n${V2}\n${HARD}${E2}`;
    for (const song of [[V1, V2, E1, E2], [V1, E1, V2, E2], [E1, V1, E2, V2]]) {
      const r = ok(splitSong(song.join("\n\n")));
      expect(r.text).toBe(want);
      expect(r).toMatchObject({ verses: 2, pairs: 2 });
    }
    const mix = (a: string, b: string) => a.split("\n").map((l, i) => `${l}\n${b.split("\n")[i]}`).join("\n");
    expect(ok(splitSong(`${mix(V1, E1)}\n\n${mix(V2, E2)}`)).text).toBe(want);
  });
  it("pressing it again changes nothing", () => {
    for (const song of [[V1, C, V2, C], [V1, V2, E1, E2]]) { const once = ok(splitSong(song.join("\n\n"))).text; expect(ok(splitSong(once)).text).toBe(once); }
  });
  it("shares a long verse out over slides, with the English of the same lines", () => {
    const own = Array.from({ length: 4 }, (_, i) => `Mât ton nau Brah Amoh Yê-su ăn lĕ rngôch bunuyh ${"ăâơư"[i]}`), en = [1, 2, 3, 4].map((n) => `Praise the name of Jesus let all the people sing ${"abcd"[n - 1]}`);
    const r = ok(splitSong(`${own.join("\n")}\n\n${en.join("\n")}`));
    expect(r.text.split("\n\n")).toEqual(own.map((l, i) => `Verse 1\n${l}\n${HARD}${en[i]}`));
  });
  it("a short part without marks does not make it a song in two languages", () => {
    expect(ok(splitSong([V1, C, V2, "Haleluya, Amen\nHaleluya"].join("\n\n"))).text).toContain("Verse 4\nHaleluya");
  });
  it("takes one line above the verses as the title", () => {
    expect(ok(splitSong(`Nau Mprơ\n\n${V1}\n\n${V2}`)).text).toBe(`Title: Nau Mprơ\nVerse 1\n${V1}\n\nVerse 2\n${V2}`);
  });
  it("asks for the missing English instead of guessing", () => {
    expect(splitSong([V1, V2, E1].join("\n\n"))).toEqual({ error: expect.stringContaining("2 parts in one language and 1 in English") });
  });
  it("keeps every word and accent", () => {
    const song = [V1, C, V2, C].join("\n\n");
    expect(words(ok(splitSong(song)).text).filter((w) => !/^(Verse|Chorus|\d)$/.test(w))).toEqual(words(song));
  });
});
