// Draws the two subtitle lines over the video; the menu is in popup.html.
(() => {
  const subs = []; // {name, cues}
  const settings = { size: 100, clean: true, bottom: 10, lines: [true, true], playerSubs: false,
    styles: [{ color: "#ffe55c", shade: "#000000", strength: 65 }, { color: "#ffffff", shade: "#000000", strength: 65 }] };
  const delay = [0, 0];
  const chosen = [-1, -1];
  let visible = true;
  let ui = null;
  let video = null;
  let ticks = 0;

  // Languages and delays are remembered for every later episode.
  let saved = { langs: [null, null], delay: [0, 0] };
  const offered = new Set(); // addresses in the player's subtitle list
  const asked = new Set();

  // Sites that change the video without reloading the page change its address.
  const pageKey = () => location.pathname + (new URLSearchParams(location.search).get("v") || "");
  let page = pageKey();

  function checkPage() {
    if (pageKey() === page) return;
    page = pageKey();
    subs.length = 0;
    pieces.clear();
    offered.clear();
    chosen.fill(-1);
    covered.clear();
    window.postMessage({ source: "double-subs-reset" }, "*");
  }

  function autoChoose() {
    [0, 1].forEach((n) => {
      const wanted = saved.langs[n];
      if (wanted === "none") chosen[n] = -1;
      else if (wanted) {
        if (subs[chosen[n]]?.lang !== wanted) chosen[n] = subs.findIndex((x) => x.lang === wanted);
      } else if (chosen[n] < 0) {
        // Nothing saved yet: take the first subtitle not already on the other line.
        chosen[n] = subs.findIndex((x, i) => i !== chosen[1 - n]);
      }
    });
  }

  function remember(n) {
    const lang = chosen[n] < 0 ? "none" : subs[chosen[n]].lang;
    saved.langs[n] = lang === "Other" ? null : lang;
    chrome.storage.local.set({ saved });
  }

  const cueKey = (c) => c.start.toFixed(1) + "|" + c.text.replace(/\s+/g, " ");
  const pieces = new Map(); // address pattern -> subtitle built from small pieces

  function createSub(cues, label) {
    const sample = cues[Math.min(5, cues.length - 1)].text.replace(/\n/g, " ").slice(0, 30);
    const lang = languageName(label) || guessLanguage(cues);
    const same = subs.filter((x) => x.lang === lang).length;
    const sub = { name: `${lang}${same ? " " + (same + 1) : ""} - ${sample}`, lang, cues: [], keys: new Set() };
    subs.push(sub);
    addCues(sub, cues);
    autoChoose();
    return sub;
  }

  function addCues(sub, cues) {
    for (const cue of cues) {
      const key = cueKey(cue);
      if (sub.keys.has(key)) continue;
      sub.keys.add(key);
      sub.cues.push(cue);
    }
  }

  function addSubtitle(text, label, url) {
    const cues = parseSubtitles(text);
    if (!cues.length) return;
    // A file covering under two minutes is one piece of a longer subtitle.
    // Timed JSON and XML files are always complete.
    const span = Math.max(...cues.map((c) => c.end)) - Math.min(...cues.map((c) => c.start));
    if (url && span < 120 && !/^\s*[{<]/.test(text)) {
      const pattern = url.split("?")[0].replace(/\d+(?=\.\w+$|$)/, "#");
      if (pieces.has(pattern)) addCues(pieces.get(pattern), cues);
      else pieces.set(pattern, createSub(cues, label));
    } else if (cues.length > 1) {
      createSub(cues, label);
    }
  }

  // Some servers give the subtitles straight to the video element instead of a file.
  const tracks = new WeakMap(); // text track -> subtitle
  function readPlayerTracks() {
    for (const track of video.textTracks) {
      if (track.mode === "disabled" && ["subtitles", "captions"].includes(track.kind) && !tracks.has(track)
          && !asked.has(track)) {
        asked.add(track);
        track.mode = "hidden";
      }
      if (!["subtitles", "captions"].includes(track.kind) || !track.cues?.length) continue;
      const cues = [...track.cues]
        .filter((c) => typeof c.text === "string")
        .map((c) => ({ start: c.startTime, end: c.endTime, text: c.text.replace(/<[^>]*>/g, "").trim() }))
        .filter((c) => c.text);
      if (!cues.length) continue;
      let sub = tracks.get(track);
      // A different line at a known time means the player swapped languages on this track.
      const swapped = sub && cues.some((c) => !sub.keys.has(cueKey(c)) &&
        sub.cues.some((old) => Math.abs(old.start - c.start) < 0.05));
      if (!sub || swapped) {
        const known = subs.find((x) => x.keys.has(cueKey(cues[0])));
        if (known) tracks.set(track, known);
        else tracks.set(track, createSub(cues, track.label || track.language));
      } else {
        addCues(sub, cues);
      }
    }
  }

  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "double-subs") return;
    checkPage();
    for (const entry of e.data.list || []) offered.add(entry.url);
    const { text, url, label } = e.data.item || {};
    if (typeof text === "string") addSubtitle(text, label, String(url));
  });
  window.postMessage({ source: "double-subs-ready" }, "*");

  function buildUI() {
    const host = document.createElement("div");
    host.style.cssText = "display:block!important;visibility:visible!important;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647";
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `
      <style>
        * { box-sizing: border-box; font-family: system-ui, sans-serif; }
        #box { position: fixed; pointer-events: none; text-align: center; }
        .line { display: table; margin: 4px auto 0; padding: 1px 8px; background: #000a; color: #fff;
                white-space: pre-line; line-height: 1.35; text-shadow: 0 0 3px #000, 0 1px 2px #000; unicode-bidi: plaintext; }
        .line:empty { display: none; }
      </style>
      <div id="box"><div class="line" id="l0" dir="auto"></div><div class="line" id="l1" dir="auto"></div></div>`;
    ui = { host, $: (id) => root.getElementById(id) };
  }

  // Some players hide the video inside a shadow root.
  function allVideos(node, out = []) {
    for (const el of node.querySelectorAll("*")) {
      if (el.tagName === "VIDEO") out.push(el);
      const shadow = el instanceof HTMLElement && chrome.dom.openOrClosedShadowRoot(el);
      if (shadow) allVideos(shadow, out);
    }
    return out;
  }

  function findVideo() {
    const area = (v) => v.clientWidth * v.clientHeight;
    return allVideos(document)
      .filter((v) => v.clientWidth > 150)
      .sort((a, b) => area(b) - area(a))[0];
  }

  // Keeps the player's own subtitles out of the way unless the user wants them.
  const playerText = ".jw-captions, .jw-text-track-container, .plyr__captions, .vjs-text-track-display, " +
 ".art-subtitle, .shaka-text-container, .vds-captions, media-captions, .fp-captions, .clappr-subtitles, " +
    ".ytp-caption-window-container, .player-timedtext";
  const knownLayers = ".ytp-caption-window-container, .player-timedtext";
  const silenced = new Set(); // native tracks we switched from showing to hidden
  const hider = document.createElement("style");
  hider.textContent = playerText + " { display: none !important; }" +
    " video::cue { color: transparent !important; background: transparent !important; text-shadow: none !important; }";

  // Players with their own subtitle layer are found by what it says: the current line.
  const squash = (s) => s.replace(/[\s\u200e\u200f\u202a-\u202e]+/g, "");
  let stoppedFor = null;
  const covered = new Set(); // elements we made invisible

  function currentLines() {
    const t = video.currentTime;
    const lines = new Set();
    for (const sub of subs) {
      for (const c of sub.cues) {
        if (t < c.start - 1 || t > c.end + 1) continue;
        for (const part of [c.text, ...c.text.split("\n")]) {
          if (squash(part).length >= 4) lines.add(squash(part));
        }
      }
    }
    return lines;
  }

  // The layer may be wrapped in several boxes; take the outermost one holding nothing else.
  function wholeLayer(el, text) {
    let parent = el.parentElement;
    while (parent && parent !== document.body && squash(parent.textContent) === text
        && !parent.querySelector("video, button, input, [role=button], [role=slider]")) {
      el = parent;
      parent = el.parentElement;
    }
    return el;
  }

  function coverByText(root, lines) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      let el = walker.currentNode.parentElement;
      if (!el || /^(SCRIPT|STYLE|OPTION|NOSCRIPT)$/.test(el.tagName)) continue;
      // A line may be split into several spans, so look a few levels up for the largest match.
      let best = null;
      for (let up = 0; el && el !== document.body && up < 4; up++, el = el.parentElement) {
        const text = squash(el.textContent);
        if (lines.has(text) && !el.querySelector("video, button, input")) best = [el, text];
      }
      if (best) covered.add(wholeLayer(...best));
    }
  }

  function findOwnLayers() {
    const lines = currentLines();
    if (!lines.size || !document.body) return;
    coverByText(document.body, lines);
    const top = video.getRootNode();
    if (top !== document) coverByText(top, lines);
  }

  function handlePlayerSubs() {
    // When the whole extension is off, leave the player exactly as it was.
    if (visible && !settings.playerSubs) {
      const top = video.getRootNode();
      const place = top === document ? document.documentElement : top;
      if (hider.parentNode !== place) place.appendChild(hider);
      for (const track of video.textTracks) {
        if (track.mode === "showing" && ["subtitles", "captions"].includes(track.kind)) {
          silenced.add(track);
          track.mode = "hidden";
        }
        if (track.mode === "hidden" && silenced.has(track) && tracks.has(track)) track.mode = "disabled";
      }
      // Ask the player itself to select "Off", once for each video.
      if (stoppedFor !== video.currentSrc && ticks > 10) {
        stoppedFor = video.currentSrc;
        window.postMessage({ source: "double-subs-off" }, "*");
      }
      // Searching by text is only needed when the player's layer is unknown.
      if (!document.querySelector(knownLayers)) findOwnLayers();
      // Opacity, because a child element cannot override it.
      for (const el of covered) el.style.setProperty("opacity", "0", "important");
    } else {
      hider.remove();
      for (const track of silenced) if (track.mode !== "showing") track.mode = "showing";
      silenced.clear();
      stoppedFor = null;
      for (const el of covered) el.style.removeProperty("opacity");
      covered.clear();
    }
  }

  function textAt(n) {
    if (!settings.lines[n]) return "";
    const sub = subs[chosen[n]];
    if (!sub) return "";
    const t = video.currentTime - delay[n];
    return sub.cues
      .filter((c) => t >= c.start && t < c.end)
      .map((c) => (settings.clean ? removeBrackets(c.text) : c.text))
      .filter(Boolean)
      .join("\n");
  }

  function tick() {
    ticks++;
    checkPage();
    // Searching the whole page is slow, so only look again now and then.
    if (!video?.isConnected || !video.clientWidth || ticks % 10 === 0) video = findVideo();
    if (!video) {
      ui?.host.remove();
      return;
    }
    if (!ui) buildUI();
    if (ticks % 7 === 0) {
      readPlayerTracks();
      window.postMessage({ source: "double-subs-wanted", langs: saved.langs }, "*");
    }

    // In fullscreen only the fullscreen element's children are drawn.
    const full = document.fullscreenElement;
    const parent = full && full !== video ? full : document.documentElement;
    if (ui.host.parentNode !== parent) parent.appendChild(ui.host);

    handlePlayerSubs();

    const r = video.getBoundingClientRect();
    const box = ui.$("box");
    box.style.display = visible ? "" : "none";
    box.style.left = r.left + "px";
    box.style.width = r.width + "px";
    box.style.bottom = window.innerHeight - r.bottom + (r.height * settings.bottom) / 100 + "px";
    box.style.fontSize = (Math.max(14, r.width * 0.022) * settings.size) / 100 + "px";
    [0, 1].forEach((n) => {
      const line = ui.$("l" + n);
      const text = textAt(n);
      if (line.textContent !== text) line.textContent = text;
      const { color, shade, strength } = settings.styles[n];
      line.style.color = color;
      line.style.background = shade + Math.round(strength * 2.55).toString(16).padStart(2, "0");
    });
  }

  // Requests from the menu. Only the frame that holds the video answers.
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    tick();
    if (!video) return;
    if (message.type === "file") addSubtitle(message.text, message.name);
    if (message.type === "choose") {
      chosen[message.line] = message.value;
      remember(message.line);
    }
    if (message.type === "delay") {
      delay[message.line] = saved.delay[message.line] = message.value;
      chrome.storage.local.set({ saved });
    }
    if (message.type === "show") {
      visible = message.value;
      chrome.storage.local.set({ visible });
    }
    if (message.type === "line") {
      settings.lines[message.line] = message.value;
      chrome.storage.local.set({ lines: settings.lines });
    }
    if (message.type === "playerSubs") {
      settings.playerSubs = message.value;
      chrome.storage.local.set({ playerSubs: message.value });
    }
    if (message.type === "forget") {
      saved = { langs: [null, null], delay: [0, 0] };
      delay.fill(0);
      chrome.storage.local.set({ saved });
    }
    if (message.type === "clean") {
      settings.clean = message.value;
      chrome.storage.local.set({ clean: settings.clean });
    }
    if (message.type === "bottom") {
      settings.bottom = message.value;
      chrome.storage.local.set({ bottom: settings.bottom });
    }
    if (message.type === "style") {
      Object.assign(settings.styles[message.line], message.value);
      chrome.storage.local.set({ styles: settings.styles });
    }
    if (message.type === "size") {
      settings.size = message.value;
      chrome.storage.local.set({ size: settings.size });
    }
    const state = { names: subs.map((x) => x.name), chosen, delay, visible, size: settings.size, clean: settings.clean, bottom: settings.bottom, styles: settings.styles, lines: settings.lines, playerSubs: settings.playerSubs, saved: saved.langs, offered: offered.size };
    // A second video frame without subtitles (an advert, say) must not answer first.
    if (subs.length) reply(state);
    else {
      setTimeout(() => reply(state), 200);
      return true;
    }
  });

  chrome.storage.local.get(["size", "saved", "clean", "bottom", "styles", "visible", "lines", "playerSubs"]).then((stored) => {
    if (stored.size) settings.size = stored.size;
    if (stored.clean !== undefined) settings.clean = stored.clean;
    if (stored.bottom !== undefined) settings.bottom = stored.bottom;
    if (stored.styles) settings.styles = stored.styles;
    if (stored.visible !== undefined) visible = stored.visible;
    if (stored.lines) settings.lines = stored.lines;
    if (stored.playerSubs !== undefined) settings.playerSubs = stored.playerSubs;
    if (stored.saved) {
      saved = stored.saved;
      delay.splice(0, 2, ...saved.delay);
      autoChoose();
    }
  });
  setInterval(tick, 150);
})();
