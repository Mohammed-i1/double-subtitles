// Run with: node --test
const test = require("node:test");
const assert = require("node:assert");
const model = "../extension/src/model/";

const parser = require(model + "subtitle-parser.js");
const languages = require(model + "languages.js");
const cleaner = require(model + "text-cleaner.js");
// The extension loads these as plain scripts that share one scope.
Object.assign(globalThis, parser, languages, cleaner);
const { SubtitleLibrary } = require(model + "subtitle-library.js");

const srt = (a, b) => `1\n00:00:01,000 --> 00:00:02,000\n${a}\n\n2\n00:05:00,000 --> 00:05:02,000\n${b}\n`;

test("reads SRT, timed JSON and TTML", () => {
  assert.deepStrictEqual(parser.parseSubtitles("1\n00:00:01,500 --> 00:00:03,000\n<i>Hi &amp; bye</i>"),
    [{ start: 1.5, end: 3, text: "Hi & bye" }]);
  const json = '{"events":[{"tStartMs":1000,"dDurationMs":5000,"segs":[{"utf8":"one"}]},{"tStartMs":2000,"dDurationMs":1000,"segs":[{"utf8":"two"}]}]}';
  assert.deepStrictEqual(parser.parseSubtitles(json).map((c) => [c.start, c.end]), [[1, 2], [2, 3]]);
  const xml = '<tt ttp:tickRate="10"><body><p begin="10t" end="20t">a<br/>b</p></body></tt>';
  assert.deepStrictEqual(parser.parseSubtitles(xml), [{ start: 1, end: 2, text: "a\nb" }]);
});

test("names languages and cleans descriptions", () => {
  assert.strictEqual(languages.languageName("en-US"), "English");
  assert.strictEqual(languages.languageName("العربية"), "Arabic");
  assert.strictEqual(cleaner.removeBrackets("[door slams]\nJOHN [whispering]: Run"), "JOHN: Run");
});

test("chooses two lines, applies delay and remembers languages", () => {
  const library = new SubtitleLibrary();
  library.add(srt("Hello", "Bye"), "English");
  library.add(srt("Bonjour", "Salut"), "French");
  assert.deepStrictEqual(library.chosen, [0, 1]);
  assert.strictEqual(library.textAt(1, 1.5, true), "Bonjour");
  library.setDelay(0, 10);
  assert.strictEqual(library.textAt(0, 11.5, true), "Hello");
  library.choose(0, 1);
  library.reset();
  library.add(srt("Hello", "Bye"), "English");
  library.add(srt("Bonjour", "Salut"), "French");
  assert.strictEqual(library.subs[library.chosen[0]].lang, "French");
});

test("joins a subtitle delivered in small pieces", () => {
  const library = new SubtitleLibrary();
  const piece = (at) => `WEBVTT\n\n00:${at}.000 --> 00:${at}.500\nline ${at}`;
  library.add(piece("01"), "English", "https://example.test/seg1.vtt");
  library.add(piece("07"), "English", "https://example.test/seg2.vtt");
  assert.strictEqual(library.subs.length, 1);
  assert.strictEqual(library.subs[0].cues.length, 2);
});

test("downloads a language from the player's list only when wanted", () => {
  const library = new SubtitleLibrary();
  library.setCatalog([{ id: "en", code: "en", name: "English" }, { id: "t:ko", code: "ko", name: "Korean", translated: true }]);
  library.add(srt("Hello", "Bye"), "en", "u1", "en");
  library.request(1, "t:ko");
  assert.strictEqual(library.pending(1).id, "t:ko");
  library.add(srt("annyeong", "jal ga"), "ko", "u2", "t:ko");
  assert.strictEqual(library.pending(1), null);
  assert.strictEqual(library.subs[library.chosen[1]].lang, "Korean");
});
