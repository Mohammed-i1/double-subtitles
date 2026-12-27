// Keeps the player's own subtitles out of the way unless the viewer wants them.
class PlayerCaptionsView {
  // Layers that the stylesheet already hides by name.
  static KNOWN_LAYERS = ".ytp-caption-window-container, .player-timedtext";

  constructor() {
    this.hider = loadStyle("src/view/styles/player-captions.css").style;
    this.silenced = new Set(); // native tracks we switched from showing to hidden
    this.covered = new Set(); // elements we made invisible
    this.stoppedFor = null;
  }

  // lines: the text on screen now, used to find a player's unknown subtitle layer.
  hide(video, { lines, wasRead, askPlayerOff }) {
    const top = video.getRootNode();
    const place = top === document ? document.documentElement : top;
    if (this.hider.parentNode !== place) place.appendChild(this.hider);
    for (const track of video.textTracks) {
      if (track.mode === "showing" && ["subtitles", "captions"].includes(track.kind)) {
        this.silenced.add(track);
        track.mode = "hidden";
      }
      if (track.mode === "hidden" && this.silenced.has(track) && wasRead(track)) track.mode = "disabled";
    }
    // Ask the player itself to select "Off", once for each video.
    if (askPlayerOff && this.stoppedFor !== video.currentSrc) {
      this.stoppedFor = video.currentSrc;
      window.postMessage({ source: "double-subs-off" }, "*");
    }
    // Searching by text is only needed when the player's layer is unknown.
    if (!document.querySelector(PlayerCaptionsView.KNOWN_LAYERS)) this.findOwnLayers(top, lines);
    // Opacity, because a child element cannot override it.
    for (const el of this.covered) el.style.setProperty("opacity", "0", "important");
  }

  restore() {
    this.hider.remove();
    for (const track of this.silenced) if (track.mode !== "showing") track.mode = "showing";
    this.silenced.clear();
    this.stoppedFor = null;
    for (const el of this.covered) el.style.removeProperty("opacity");
    this.covered.clear();
  }

  forget() {
    this.covered.clear();
  }

  findOwnLayers(top, lines) {
    if (!lines.size || !document.body) return;
    this.coverByText(document.body, lines);
    if (top !== document) this.coverByText(top, lines);
  }

  coverByText(root, lines) {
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
      if (best) this.covered.add(this.wholeLayer(...best));
    }
  }

  // The layer may be wrapped in several boxes; take the outermost one holding nothing else.
  wholeLayer(el, text) {
    let parent = el.parentElement;
    while (parent && parent !== document.body && squash(parent.textContent) === text
        && !parent.querySelector("video, button, input, [role=button], [role=slider]")) {
      el = parent;
      parent = el.parentElement;
    }
    return el;
  }
}
