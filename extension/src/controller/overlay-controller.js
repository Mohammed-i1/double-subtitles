// Connects the models to the on-video views and answers the popup.
(() => {
  const library = new SubtitleLibrary();
  const settings = new Settings();
  const playerTracks = new PlayerTracks(library);
  const captions = new PlayerCaptionsView();
  let overlay = null;
  let video = null;
  let ticks = 0;

  // Sites that change the video without reloading the page change its address.
  const pageKey = () => location.pathname + (new URLSearchParams(location.search).get("v") || "");
  let page = pageKey();

  function checkPage() {
    if (pageKey() === page) return;
    page = pageKey();
    library.reset();
    captions.forget();
    window.postMessage({ source: "double-subs-reset" }, "*");
  }

  const load = (id) => window.postMessage({ source: "double-subs-load", id }, "*");

  function loadPending() {
    for (const n of [0, 1]) {
      const entry = library.pending(n);
      // A refused language is only asked for again when the viewer picks it.
      if (entry && entry.name !== library.failed) load(entry.id);
    }
  }

  // Messages from the page script (src/page/capture.js).
  window.addEventListener("message", (e) => {
    if (e.source !== window || e.data?.source !== "double-subs") return;
    checkPage();
    for (const entry of e.data.list || []) library.offered.add(entry.url);
    if (e.data.catalog) library.setCatalog(e.data.catalog);
    if (e.data.failed) library.failed = library.catalog.find((x) => x.id === e.data.failed.id)?.name || null;
    const { text, url, label, id } = e.data.item || {};
    if (typeof text === "string") library.add(text, label, String(url), id);
    // The saved languages are downloaded without being asked.
    if (e.data.catalog) loadPending();
  });
  window.postMessage({ source: "double-subs-ready" }, "*");

  function handlePlayerCaptions() {
    // When the whole extension is off, leave the player exactly as it was.
    if (!settings.visible || settings.playerSubs) return captions.restore();
    captions.hide(video, {
      lines: library.linesAround(video.currentTime),
      wasRead: (track) => playerTracks.has(track),
      askPlayerOff: ticks > 10,
    });
  }

  function tick() {
    ticks++;
    checkPage();
    // Searching the whole page is slow, so only look again now and then.
    if (!video?.isConnected || !video.clientWidth || ticks % 10 === 0) video = findVideo();
    if (!video) {
      overlay?.remove();
      return;
    }
    overlay ||= new OverlayView();
    if (ticks % 7 === 0) {
      playerTracks.read(video);
    }
    overlay.attach(video);
    handlePlayerCaptions();
    const texts = [0, 1].map((n) => (settings.lines[n] ? library.textAt(n, video.currentTime, settings.clean) : ""));
    overlay.render(video, settings, texts);
  }

  const save = () => chrome.storage.local.set({ saved: library.saved });

  const actions = {
    file: (m) => library.add(m.text, m.name),
    choose: (m) => (library.choose(m.line, m.value), save()),
    get: (m) => (library.request(m.line, m.id), save(), load(m.id)),
    delay: (m) => (library.setDelay(m.line, m.value), save()),
    forget: () => (library.forget(), save()),
    show: (m) => settings.set("visible", m.value),
    line: (m) => settings.setLine(m.line, m.value),
    style: (m) => settings.setStyle(m.line, m.value),
    playerSubs: (m) => settings.set("playerSubs", m.value),
    clean: (m) => settings.set("clean", m.value),
    bottom: (m) => settings.set("bottom", m.value),
    size: (m) => settings.set("size", m.value),
  };

  const state = () => ({
    ...settings,
    names: library.subs.map((x) => x.name),
    chosen: library.chosen,
    delay: library.delay,
    saved: library.saved.langs,
    offered: library.offered.size,
    catalog: library.catalog.filter((entry) => !library.subs.some((x) => x.lang === entry.lang)),
    pending: [0, 1].map((n) => library.pending(n)?.id || null),
    failed: library.failed,
  });

  // Requests from the popup. Only the frame that holds the video answers.
  chrome.runtime.onMessage.addListener((message, sender, reply) => {
    tick();
    if (!video) return;
    actions[message.type]?.(message);
    // A second video frame without subtitles (an advert, say) must not answer first.
    if (library.subs.length || library.catalog.length) reply(state());
    else {
      setTimeout(() => reply(state()), 200);
      return true;
    }
  });

  settings.load().then((saved) => {
    if (saved) library.restore(saved);
    loadPending();
  });
  setInterval(tick, 150);
})();
