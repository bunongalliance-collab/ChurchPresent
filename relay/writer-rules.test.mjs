import { test } from "node:test";
import assert from "node:assert/strict";
import { chatBody, checkDraft, cleanFacts, givenPassages, factLines, readDraft, usableModels } from "./writer-rules.mjs";

const facts = cleanFacts({ church: "Test Church", date: "27 December 2026", sermon: "Faith in the Storm", passage: "John 3:16", pastor: "Jordan Lee", items: ["Hymn: 45. Amazing Grace"] });
const check = (title, invitation) => checkDraft({ title, invitation }, facts);

test("only models that run on this computer and can write, newest first", () => {
  assert.deepEqual(usableModels({ models: [
    { name: "old:4b", modified_at: "2026-01-01" }, { name: "new:4b", modified_at: "2026-12-01" },
    { name: "gemma4:cloud", modified_at: "2026-12-02" }, { name: "gemma4:31b-cloud" }, { name: "x:1b", remote_host: "https://ollama.com:443" },
    { name: "nomic-embed-text:latest" }, { name: "all-minilm:l6" }, { name: "" }, null,
  ] }), ["new:4b", "old:4b"]);
  assert.deepEqual(usableModels(null), []);
});

test("a plain draft from the facts passes, with the sermon title in quotation marks too", () => {
  assert.equal(check("Faith in the Storm | John 3:16", "Join us for “Faith in the Storm,” a message on John 3:16 with Jordan Lee. Recorded on 27 December 2026."), "");
});

test("invented things are refused", () => {
  assert.equal(check("Mark 3:16", "Watch with us."), "another Bible passage");
  assert.equal(check("Faith", "John 3:17 speaks to us."), "another Bible passage");
  assert.equal(check("Faith", "“For God so loved the world” is our hope."), "a quotation");
  assert.equal(check("Faith", "Join 500 people."), "a number");
  assert.equal(check("Faith", "See www.test.church today."), "a link");
  assert.equal(check("Faith", "Watch now #faith"), "a hashtag");
  assert.equal(check("Faith", "a ".repeat(400)), "too long");
});

test("facts are cut and flattened, and unknown fields are dropped", () => {
  const f = cleanFacts({ church: "A\nB", items: [...Array(40).fill("x"), 5], secret: "no" });
  assert.equal(f.church, "A B"); assert.equal(f.items.length, 25); assert.equal("secret" in f, false);
  assert.equal(factLines(cleanFacts(undefined)), "");
});

test("the question holds the facts, and asks a thinking model not to think", () => {
  const b = chatBody("m", facts, { thinks: true });
  assert.equal(b.think, false); assert.equal(b.stream, false); assert.match(b.messages[1].content, /Pastor: Jordan Lee/);
  assert.equal("think" in chatBody("m", facts, { thinks: false }), false);
});

test("an answer that is not a draft is not used", () => {
  assert.equal(readDraft("Sure! Here"), null);
  assert.equal(readDraft('{"title":"x"}'), null);
  // Stopped at a curly quote: the full stop comes back. Cut off for its length: not used.
  assert.deepEqual(readDraft('{"title":"A | B",\n"invitation": "Watch with us. It is good'), { title: "A | B", invitation: "Watch with us. It is good." });
  assert.equal(readDraft('{"title":"A","invitation":"Watch with', false), null);
  assert.equal(readDraft('{"title":"A'), null);
  assert.deepEqual(readDraft('```json\n{"title":"A","invitation":"B  c"}\n```'), { title: "A", invitation: "B c" });
});

test("a passage the AI translated goes back to the words it was given in", () => {
  const fix = (passage, invitation) => givenPassages({ title: "T", invitation }, cleanFacts({ passage, items: ["Scripture: 1 Cô-rinh-tô 13:4-7"] })).invitation;
  assert.equal(fix("Giăng 3:16", "A message from John 3:16."), "A message from Giăng 3:16.");
  assert.equal(fix("Giăng 3:16", "See 1 Corinthians 13:4-7 and Giăng 3:16."), "See 1 Cô-rinh-tô 13:4-7 and Giăng 3:16.");
  assert.equal(fix("Sáng Thế Ký 1:1", "Genesis 1:1"), "Sáng Thế Ký 1:1");
  assert.equal(fix("John 3:16", "John 3:16 and Mark 9:9"), "John 3:16 and Mark 9:9");   // never given: checkDraft refuses it
});

test("the words of Today's Verse are background: told to the AI, never let through", () => {
  const f = cleanFacts({ sermon: "The peace of God", passage: "Philippians 4:7", verse: "7 And the peace of God, which surpasses all understanding, will guard your hearts" });
  const said = chatBody("m", f, {}).messages[1].content;
  assert.match(said, /background only.*surpasses all understanding/);
  assert.ok(!factLines(f).includes("surpasses"));
  const check = (invitation) => checkDraft({ title: "The peace of God", invitation }, f);
  assert.equal(check("A service about peace. The peace of God is for you."), "");
  assert.equal(check("God\u2019s peace surpasses all understanding, will guard your hearts."), "the words of a verse or a song");
  assert.equal(check("See verse 7."), "");           // 7 is in the reference
  assert.equal(check("Join 12 friends."), "a number");
});

test("the whole service is background: read by the AI, never repeated, and only what is in the video is named", () => {
  const f = cleanFacts({ sermon: "Faith in the Storm", items: ["Hymn: 45. Amazing Grace"], service: [
    { name: "Hymn: 45. Amazing Grace", words: "Amazing grace! How sweet the sound that saved a wretch like me" },
    { name: "Song: 12. Great Is Thy Faithfulness · 7. Holy", words: "Morning by morning new mercies I see" },
    { name: "Reading: Psalm 46:1-3", words: "God is our refuge and strength" }, { name: "Message: Peace on the Sea" }, { name: "", words: "" }, null,
  ] });
  assert.equal(f.service.length, 4);
  const b = chatBody("m", f, {});
  assert.match(b.messages[0].content, /whole service/);
  const [inside, other] = b.messages[1].content.split("not in the video");
  assert.match(inside, /45\. Amazing Grace\. Words: Amazing grace!/); assert.match(inside, /Peace on the Sea/);
  assert.match(other, /Faithfulness/); assert.match(other, /- A Bible reading\. Words: God is our refuge/); assert.ok(!other.includes("46:1"));
  assert.equal(b.options.num_ctx, 8192);
  assert.ok(!factLines(f).includes("Psalm"));
  const check = (invitation) => checkDraft({ title: "Faith in the Storm", invitation }, f);
  assert.equal(check("We sang Amazing Grace. A holy, faithful God is near in Peace on the Sea."), "");
  assert.equal(check("Morning by morning, new mercies are here."), "the words of a verse or a song");
  assert.equal(check("Hear Great Is Thy Faithfulness."), "something that is not in the video");
  assert.equal(check("Hear 'Great Is Thy Faithfulness'."), "something that is not in the video");
  assert.equal(check("Hear Psalm 46."), "a number");
  assert.equal(givenPassages({ title: "Faith in the Storm | Psalm 46:1-3 | Test", invitation: "x" }, f).title, "Faith in the Storm | Test");
  assert.equal(check("Hear Psalm 46:1-3."), "another Bible passage");
});

test("a long service is cut to the room there is, and an older page sends none", () => {
  const f = cleanFacts({ service: Array(60).fill({ name: "Song: X", words: "a ".repeat(900) }) });
  assert.equal(f.service.length, 40);
  assert.ok(f.service.reduce((n, s) => n + s.words.length, 0) <= 6000);
  assert.deepEqual(cleanFacts({}).service, []);
  assert.ok(!chatBody("m", cleanFacts({}), {}).messages[0].content.includes("whole service"));
});
