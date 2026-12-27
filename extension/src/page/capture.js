// Runs inside the page itself: notices subtitle files the player downloads.
(() => {
  const TIMING = /\d{1,2}:\d{2}[.,]\d{3}\s*-->/;
  const found = [];

  function send(item) {
    window.postMessage({ source: "double-subs", item }, "*");
  }

  const listed = new Map(); // address -> label, from the player's subtitle list

  function addToList(address, label, base) {
    try {
      const url = new URL(address, base || location.href).href;
      if (listed.has(url) || listed.size > 500) return;
      listed.set(url, label);
      window.postMessage({ source: "double-subs", list: [{ url, label }] }, "*");
      queue.push(url);
      setTimeout(download); // after realFetch below is set
    } catch {}
  }

  // Download the listed subtitles, a few at a time.
  const queue = [];
  let active = 0;
  const getText = (url) => realFetch(url).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then(decode);

  function download() {
    while (active < 4 && queue.length) {
      const url = queue.shift();
      active++;
      getText(url)
        .then(async (text) => {
          // Streams keep a subtitle as a playlist of many small files.
          if (text.startsWith("#EXTM3U")) {
            const parts = text.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
            const all = [];
            for (let i = 0; i < parts.length && i < 2000; i += 8) {
              all.push(...(await Promise.all(parts.slice(i, i + 8).map((p) => getText(new URL(p, url).href)))));
            }
            text = all.join("\n\n");
          }
          check(url, text, listed.get(url));
        })
        .catch(() => {})
        .finally(() => {
          active--;
          download();
        });
    }
  }

  // Some sites serve captions from a "timedtext" address and list the languages in the player.
  // Nothing is downloaded until it is wanted: many requests at once get refused.
  const TIMEDTEXT = /\/api\/timedtext\?/;
  const requested = new Set(); // ids the extension asked for
  let signed = null; // the player's own latest caption request
  let posted = ""; // video whose catalog was last sent
  let switched = { video: null, times: 0, at: 0 };

  const player = () => document.getElementById("movie_player");
  const response = () => player()?.getPlayerResponse?.();
  const videoId = () => response()?.videoDetails?.videoId;
  const tracklist = () => response()?.captions?.playerCaptionsTracklistRenderer;
  const captionTracks = () => tracklist()?.captionTracks || [];
  const nameOf = (x) => x?.simpleText || x?.runs?.map((r) => r.text).join("") || "";
  const isSigned = () => Boolean(signed) && signed.searchParams.get("v") === videoId();

  // Every subtitle the video offers: its own tracks, then the automatic translations.
  function catalog() {
    const tracks = captionTracks();
    const own = tracks.filter((t) => t.kind !== "asr" || !tracks.some((o) => !o.kind && o.languageCode === t.languageCode));
    const source = tracks.find((t) => t.isTranslatable && !t.kind && t.languageCode === "en")
      || tracks.find((t) => t.isTranslatable);
    const entries = own.map((t) => ({ id: t.languageCode, code: t.languageCode, name: nameOf(t.name), track: t }));
    if (source) {
      for (const t of tracklist().translationLanguages || []) {
        if (own.some((o) => o.languageCode === t.languageCode)) continue;
        entries.push({ id: "t:" + t.languageCode, code: t.languageCode, name: nameOf(t.languageName), track: source, translated: true });
      }
    }
    return entries;
  }

  function postCatalog(again) {
    const id = videoId() || "";
    if (!again && id === posted) return;
    const entries = catalog();
    if (!entries.length && !posted) return;
    posted = id;
    const list = entries.map(({ id, code, name, translated }) => ({ id, code, name, translated }));
    window.postMessage({ source: "double-subs", catalog: list }, "*");
  }

  // Ask for a subtitle the same way the player asked for its own.
  function load(entry) {
    const url = new URL(entry.track.baseUrl, location.href);
    for (const [key, value] of signed.searchParams) {
      if (!url.searchParams.has(key) && !["kind", "name", "tlang", "lang"].includes(key)) url.searchParams.set(key, value);
    }
    url.searchParams.set("fmt", "json3");
    if (entry.translated) url.searchParams.set("tlang", entry.code);
    const failed = (status) => {
      requested.delete(entry.id);
      window.postMessage({ source: "double-subs", failed: { id: entry.id, status } }, "*");
    };
    realFetch(url.href).then(async (r) => {
      const text = r.ok ? await r.text() : "";
      if (!text.includes('"events"')) return failed(r.status);
      emit(url.href, text, entry.code, entry.id);
    }).catch(() => failed(0));
  }

  const waiting = new Set(); // ids to load once the player has made its first request
  function loadWaiting() {
    if (!isSigned()) return;
    const entries = catalog();
    for (const id of waiting) {
      const entry = entries.find((e) => e.id === id);
      if (entry && !requested.has(id)) {
        requested.add(id);
        load(entry);
      }
    }
    waiting.clear();
  }

  // The player fetches nothing until captions are on. They cannot be switched on during an advert.
  function startCaptions() {
    const id = videoId();
    const tracks = captionTracks();
    if (!id || !tracks.length || isSigned()) return;
    if (player().classList.contains("ad-showing") || player().getPlayerState?.() !== 1) return;
    if (switched.video !== id) switched = { video: id, times: 0, at: 0 };
    if (switched.times >= 3 || Date.now() - switched.at < 5000) return;
    switched.times++;
    switched.at = Date.now();
    const track = tracks.find((t) => t.languageCode === "en" && !t.kind) || tracks[0];
    player().loadModule?.("captions");
    player().setOption?.("captions", "track", { languageCode: track.languageCode });
  }

  // Lists written as "[English]https://...vtt" or {file: "...vtt", label: "English"} in page code.
  function scanText(text, base) {
    if (!/\.(vtt|srt)/i.test(text)) return;
    const code = text.replace(/\\\//g, "/");
    for (const m of code.matchAll(/\[([^\[\]",']{2,30})\]\s*((?:https?:)?\/[^\s,"'\[\]]+?\.(?:vtt|srt)[^\s,"'\[\]]*)/g)) {
      addToList(m[2], m[1], base);
    }
    for (const [block] of code.matchAll(/\{[^{}]{0,600}\}/g)) {
      const address = block.match(/\b(?:file|src|url)["']?\s*:\s*["']([^"']+\.(?:vtt|srt)[^"']*)/);
      const label = block.match(/\b(?:label|language|lang|display)["']?\s*:\s*["']([^"']{2,30})["']/);
      if (address && label && !/thumb/i.test(address[1])) addToList(address[1], label[1], base);
    }
  }

  // The stream's main playlist names its subtitle languages.
  function scanPlaylist(text, base) {
    for (const line of text.split("\n")) {
      if (!line.startsWith("#EXT-X-MEDIA:") || !line.includes("TYPE=SUBTITLES")) continue;
      const value = (key) => line.match(new RegExp("[:,]" + key + '="([^"]*)"'))?.[1];
      const address = value("URI");
      if (address) addToList(address, value("NAME") || value("LANGUAGE") || "Unknown", base);
    }
  }

  // Looks through a server reply for entries such as {file: "x.vtt", label: "English"}.
  function findList(node, base, depth = 0) {
    if (!node || typeof node !== "object" || depth > 6) return;
    const address = node.file || node.url || node.src;
    const label = node.label || node.language || node.lang || node.display;
    if (typeof address === "string" && typeof label === "string" && /\.(vtt|srt)\b|sub|caption/i.test(address)
        && !/thumb|\.(m3u8|mp4)\b/i.test(address)) addToList(address, label, base);
    for (const child of Object.values(node)) findList(child, base, depth + 1);
  }

  function check(url, text, label) {
    if (typeof text !== "string" || text.length > 6e6) return;
    if (TIMEDTEXT.test(url)) {
      if (!text.includes('"events"')) return;
      const request = new URL(url, location.href);
      // An advert has captions of its own, which do not belong to this video.
      const video = request.searchParams.get("v");
      if (video && videoId() && video !== videoId()) return;
      if (request.searchParams.has("pot") || !signed) signed = request;
      const translation = request.searchParams.get("tlang");
      const code = translation || request.searchParams.get("lang");
      postCatalog();
      emit(request.href, text, code, translation ? "t:" + code : code);
      return loadWaiting();
    }
    if (text.startsWith("#EXTM3U")) return scanPlaylist(text, new URL(url, location.href).href);
    scanText(text, new URL(url, location.href).href);
    if (/^\s*[[{]/.test(text)) {
      try {
        findList(JSON.parse(text), url);
      } catch {}
      return;
    }
    const head = text.slice(0, 3000);
    if (!TIMING.test(head) && !/<(\w+:)?tt[\s>]/.test(head)) return;
    const address = new URL(url, location.href).href;
    emit(address, text, label || listed.get(address));
  }

  function emit(url, text, label, id) {
    // Sent again if it was asked for, so a forgotten copy can come back.
    if (!id && found.some((f) => f.text === text)) return;
    const item = { url, text, label, id };
    found.push(item);
    send(item);
  }

  function decode(buffer) {
    if (buffer.byteLength > 6e6) return "";
    try {
      return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      return new TextDecoder("windows-1256").decode(buffer);
    }
  }

  // Skip video segments and other large media.
  const looksLikeText = (type) => /mpegurl/i.test(type || "") || !/^(video|audio|image|font)\//i.test(type || "");

  const realFetch = window.fetch;
  window.fetch = async function (...args) {
    const response = await realFetch.apply(this, args);
    try {
      const size = Number(response.headers.get("content-length") || 0);
      if (size < 3e6 && looksLikeText(response.headers.get("content-type"))) {
        response.clone().arrayBuffer().then((b) => check(response.url, decode(b))).catch(() => {});
      }
    } catch {}
    return response;
  };

  const realOpen = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.addEventListener("load", () => {
      try {
        if (this.responseType === "" || this.responseType === "text") check(url, this.responseText);
        else if (this.responseType === "json" && TIMEDTEXT.test(url)) check(url, JSON.stringify(this.response));
        else if (this.responseType === "arraybuffer") check(url, decode(this.response));
        else if (this.responseType === "blob" && this.response.size < 3e6 && looksLikeText(this.response.type)) {
          this.response.arrayBuffer().then((b) => check(url, decode(b))).catch(() => {});
        }
      } catch {}
    });
    return realOpen.call(this, method, url, ...rest);
  };

  // Subtitles attached as <track> elements do not go through fetch or XHR.
  const seenTracks = new Set();
  const scanned = new WeakSet();
  setInterval(() => {
    for (const track of document.querySelectorAll("track[src]")) {
      const src = track.src;
      if (seenTracks.has(src)) continue;
      seenTracks.add(src);
      realFetch(src).then((r) => r.arrayBuffer()).then((b) => check(src, decode(b))).catch(() => {});
    }
    for (const script of document.querySelectorAll("script:not([src])")) {
      if (scanned.has(script)) continue;
      scanned.add(script);
      scanText(script.textContent, location.href);
    }
    try {
      postCatalog();
      startCaptions();
      loadWaiting();
    } catch {}
    // JW Player keeps its subtitle list in the page.
    try {
      for (const t of window.jwplayer?.().getPlaylistItem?.()?.tracks || []) {
        if (t.file && t.label && t.kind !== "thumbnails") addToList(t.file, t.label);
      }
    } catch {}
  }, 1500);

  // The extension asks for anything captured before it was ready.
  window.addEventListener("message", (e) => {
    if (e.source !== window) return;
    if (e.data?.source === "double-subs-load") {
      waiting.add(e.data.id);
      try {
        loadWaiting();
      } catch {}
    }
    // A new video in the same page: forget what belonged to the last one.
    if (e.data?.source === "double-subs-reset") {
      found.length = 0;
      listed.clear();
      queue.length = 0;
      requested.clear();
      waiting.clear();
      posted = "";
    }
    if (e.data?.source === "double-subs-off") {
      try {
        window.jwplayer?.().setCurrentCaptions?.(0);
      } catch {}
    }
    if (e.data?.source === "double-subs-ready") {
      postCatalog(true);
      found.forEach(send);
      for (const [url, label] of listed) window.postMessage({ source: "double-subs", list: [{ url, label }] }, "*");
    }
  });
})();
