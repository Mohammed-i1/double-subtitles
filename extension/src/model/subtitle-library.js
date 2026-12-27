// The subtitles found for this video, and which two the viewer has chosen.
const squash = (s) => s.replace(/[\s\u200e\u200f\u202a-\u202e]+/g, "");
const cueKey = (c) => c.start.toFixed(1) + "|" + c.text.replace(/\s+/g, " ");

class SubtitleLibrary {
  constructor() {
    this.subs = []; // {name, lang, cues, keys}
    this.chosen = [-1, -1];
    this.delay = [0, 0];
    // Languages and delays are remembered for every later episode.
    this.saved = { langs: [null, null], delay: [0, 0] };
    this.offered = new Set(); // addresses in the player's subtitle list
    this.pieces = new Map(); // address pattern -> subtitle built from small pieces
    this.catalog = []; // {id, lang, name, translated}: what the player can provide
    this.failed = null; // name of the last subtitle the player's server refused
  }

  // A new video: keep the viewer's preferences, drop everything else.
  reset() {
    this.subs.length = 0;
    this.pieces.clear();
    this.offered.clear();
    this.catalog = [];
    this.failed = null;
    this.chosen.fill(-1);
  }

  setCatalog(entries) {
    this.catalog = entries.map(({ id, code, name, translated }) => {
      // Regional variants keep the player's own name, so they stay apart.
      const lang = /^[a-z]{2,3}$/.test(code) || !name ? languageName(code) : name;
      return { id, lang, name: name || lang, translated };
    });
  }

  // The catalog entry for a line's saved language, if it still has to be downloaded.
  pending(line) {
    const wanted = this.saved.langs[line];
    if (!wanted || this.subs.some((x) => x.lang === wanted)) return null;
    return this.catalog.find((entry) => entry.lang === wanted) || null;
  }

  // Picks a subtitle that is not downloaded yet; it is shown when it arrives.
  request(line, id) {
    const entry = this.catalog.find((e) => e.id === id);
    if (!entry) return;
    this.saved.langs[line] = entry.lang;
    this.failed = null;
    this.chosen[line] = -1;
    this.autoChoose();
  }

  add(text, label, url, id) {
    const entry = id && this.catalog.find((e) => e.id === id);
    if (entry) {
      this.failed = null;
      if (this.subs.some((x) => x.lang === entry.lang)) return this.autoChoose();
    }
    const cues = parseSubtitles(text);
    if (!cues.length) return;
    if (entry) return void this.create(cues, entry.lang, entry.lang);
    // A file covering under two minutes is one piece of a longer subtitle.
    // Timed JSON and XML files are always complete.
    const span = Math.max(...cues.map((c) => c.end)) - Math.min(...cues.map((c) => c.start));
    if (url && span < 120 && !/^\s*[{<]/.test(text)) {
      const pattern = url.split("?")[0].replace(/\d+(?=\.\w+$|$)/, "#");
      if (this.pieces.has(pattern)) this.addCues(this.pieces.get(pattern), cues);
      else this.pieces.set(pattern, this.create(cues, label));
    } else if (cues.length > 1) {
      this.create(cues, label);
    }
  }

  create(cues, label, exactLang) {
    const sample = cues[Math.min(5, cues.length - 1)].text.replace(/\n/g, " ").slice(0, 30);
    const lang = exactLang || languageName(label) || guessLanguage(cues);
    const same = this.subs.filter((x) => x.lang === lang).length;
    const sub = { name: `${lang}${same ? " " + (same + 1) : ""} - ${sample}`, lang, cues: [], keys: new Set() };
    this.subs.push(sub);
    this.addCues(sub, cues);
    this.autoChoose();
    return sub;
  }

  addCues(sub, cues) {
    for (const cue of cues) {
      const key = cueKey(cue);
      if (sub.keys.has(key)) continue;
      sub.keys.add(key);
      sub.cues.push(cue);
    }
  }

  findByCue(cue) {
    return this.subs.find((x) => x.keys.has(cueKey(cue)));
  }

  // A different line at a known time means these cues are from another language.
  conflicts(sub, cues) {
    return cues.some((c) => !sub.keys.has(cueKey(c)) && sub.cues.some((old) => Math.abs(old.start - c.start) < 0.05));
  }

  autoChoose() {
    [0, 1].forEach((n) => {
      const wanted = this.saved.langs[n];
      if (wanted === "none") this.chosen[n] = -1;
      else if (wanted) {
        if (this.subs[this.chosen[n]]?.lang !== wanted) this.chosen[n] = this.subs.findIndex((x) => x.lang === wanted);
      } else if (this.chosen[n] < 0) {
        // Nothing saved yet: take the first subtitle not already on the other line.
        this.chosen[n] = this.subs.findIndex((x, i) => i !== this.chosen[1 - n]);
      }
    });
  }

  choose(line, index) {
    this.chosen[line] = index;
    const lang = index < 0 ? "none" : this.subs[index].lang;
    this.saved.langs[line] = lang === "Other" ? null : lang;
  }

  setDelay(line, seconds) {
    this.delay[line] = this.saved.delay[line] = seconds;
  }

  restore(saved) {
    this.saved = saved;
    this.delay.splice(0, 2, ...saved.delay);
    this.autoChoose();
  }

  forget() {
    this.saved = { langs: [null, null], delay: [0, 0] };
    this.delay.fill(0);
  }

  textAt(line, time, clean) {
    const sub = this.subs[this.chosen[line]];
    if (!sub) return "";
    const t = time - this.delay[line];
    return sub.cues
      .filter((c) => t >= c.start && t < c.end)
      .map((c) => (clean ? removeBrackets(c.text) : c.text))
      .filter(Boolean)
      .join("\n");
  }

  // Every line any subtitle shows around this moment, without spaces.
  linesAround(time) {
    const lines = new Set();
    for (const sub of this.subs) {
      for (const c of sub.cues) {
        if (time < c.start - 1 || time > c.end + 1) continue;
        for (const part of [c.text, ...c.text.split("\n")]) {
          if (squash(part).length >= 4) lines.add(squash(part));
        }
      }
    }
    return lines;
  }
}

if (typeof module !== "undefined") module.exports = { SubtitleLibrary, squash, cueKey };
