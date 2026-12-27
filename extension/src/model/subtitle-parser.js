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

if (typeof module !== "undefined") module.exports = { parseSubtitles };
