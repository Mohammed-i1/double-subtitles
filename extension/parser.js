const unescapeText = (s) =>
  s.replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

// The JSON format: {events: [{tStartMs, dDurationMs, segs: [{utf8}]}]}.
function parseEvents(raw) {
  let events;
  try {
    events = JSON.parse(raw).events;
  } catch {}
  if (!Array.isArray(events)) return [];
  const cues = events
    .filter((e) => e.segs)
    .map((e) => ({
      start: e.tStartMs / 1000,
      end: (e.tStartMs + (e.dDurationMs || 0)) / 1000,
      text: e.segs.map((s) => s.utf8 || "").join("").trim(),
    }))
    .filter((c) => c.text);
  // Automatic captions overlap on purpose; show one line at a time.
  cues.forEach((c, i) => {
    if (cues[i + 1]) c.end = Math.min(c.end, cues[i + 1].start);
  });
  return cues;
}

// The XML format (TTML): <p begin="..." end="...">text<br/>text</p>.
function parseTimedXml(raw) {
  const tickRate = Number(raw.match(/tickRate="(\d+)"/)?.[1]) || 1;
  const time = (s) => {
    if (s.endsWith("t")) return parseFloat(s) / tickRate;
    if (s.endsWith("ms")) return parseFloat(s) / 1000;
    return s.replace(/s$/, "").split(":").reduce((total, part) => total * 60 + parseFloat(part), 0);
  };
  const cues = [];
  for (const [, attributes, body] of raw.matchAll(/<(?:\w+:)?p\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?p>/g)) {
    const begin = attributes.match(/\bbegin="([^"]+)"/)?.[1];
    const end = attributes.match(/\bend="([^"]+)"/)?.[1];
    if (!begin || !end) continue;
    const text = unescapeText(
      body.replace(/\s*\n\s*/g, " ").replace(/<(?:\w+:)?br\b[^>]*>/g, "\n").replace(/<[^>]*>/g, "")
    ).trim();
    if (text) cues.push({ start: time(begin), end: time(end), text });
  }
  return cues;
}

// Reads SRT, WebVTT, TTML or timed JSON into [{start, end, text}] (times in seconds).
function parseSubtitles(raw) {
  if (/^\s*\{/.test(raw)) return parseEvents(raw);
  if (/^\s*<(\?xml|(\w+:)?tt\b)/.test(raw)) return parseTimedXml(raw);
  const time = (s) =>
    s.replace(",", ".").split(":").reduce((total, part) => total * 60 + parseFloat(part), 0);
  const cues = [];
  for (const block of raw.replace(/\r/g, "").split(/\n\s*\n/)) {
    const lines = block.split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const match = lines[i].match(/([\d:]+[.,]\d+)\s*-->\s*([\d:]+[.,]\d+)/);
    if (!match) continue;
    const text = unescapeText(
      lines
        .slice(i + 1)
        .join("\n")
        .replace(/<[^>]*>|\{\\[^}]*\}/g, "")
    ).trim();
    // Skip preview-thumbnail files, which use the same format.
    if (!text || /\.(jpe?g|png|webp)(#|\?|$)/i.test(text)) continue;
    cues.push({ start: time(match[1]), end: time(match[2]), text });
  }
  return cues;
}

function guessLanguage(cues) {
  const sample = cues.slice(0, 80).map((c) => c.text).join(" ");
  const scripts = [
    ["Arabic", /[\u0600-\u06FF]/g],
    ["Russian", /[\u0400-\u04FF]/g],
    ["Chinese/Japanese", /[\u3040-\u30FF\u4E00-\u9FFF]/g],
    ["Korean", /[\uAC00-\uD7AF]/g],
  ];
  for (const [name, pattern] of scripts) {
    if ((sample.match(pattern) || []).length > sample.length * 0.2) return name;
  }
  const words = {
    English: "the you and is what it that this",
    French: "je vous est pas les que une pour",
    Spanish: "que no es los por una pero está",
    German: "ich nicht das ist du und der die",
    Italian: "che non sono per della questo cosa gli",
    Portuguese: "não você que uma com isso está ele",
    Turkish: "bir bu ne için değil ben evet çok",
  };
  const tokens = sample.toLowerCase().split(/[^\p{L}]+/u);
  const scores = Object.entries(words).map(([name, list]) => {
    const set = new Set(list.split(" "));
    return [name, tokens.filter((t) => set.has(t)).length];
  });
  const [name, score] = scores.sort((a, b) => b[1] - a[1])[0];
  return score >= Math.max(3, tokens.length * 0.05) ? name : "Other";
}

// Removes [sound descriptions] and any line left with nothing but punctuation.
function removeBrackets(text) {
  return text
    .replace(/\s*\[[^\]]*\](?=\s*:)/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .split("\n")
    .map((line) => line.replace(/^(\s*-)?\s*:\s*/, "$1 ").replace(/\s{2,}/g, " ").trim())
    .filter((line) => !/^[-–—:.,♪\s]*$/.test(line))
    .join("\n");
}

// Turns a player's label ("eng", "English 2", "العربية") into one language name.
function languageName(label) {
  const names = {
    English: "en eng english", Arabic: "ar ara arabic العربية عربي", French: "fr fre fra french français",
    Spanish: "es spa spanish español", German: "de ger deu german deutsch", Italian: "it ita italian italiano",
    Portuguese: "pt por portuguese português", Turkish: "tr tur turkish türkçe", Russian: "ru rus russian русский",
    Japanese: "ja jpn japanese", Korean: "ko kor korean", Chinese: "zh chi zho chinese",
  };
  const first = String(label || "").toLowerCase().split(/[^\p{L}]+/u).find(Boolean);
  if (!first) return null;
  const match = Object.entries(names).find(([, list]) => list.split(" ").includes(first));
  if (match) return match[0];
  // A bare code such as "hi" or "nl" is spelled out.
  if (/^[a-z]{2,3}$/.test(first)) {
    try {
      return new Intl.DisplayNames(["en"], { type: "language" }).of(first);
    } catch {}
  }
  return first[0].toUpperCase() + first.slice(1);
}

if (typeof module !== "undefined") module.exports = { parseSubtitles, guessLanguage, languageName, removeBrackets };
