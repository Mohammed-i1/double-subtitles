// Draws the subtitle lines over the video.
class OverlayView {
  constructor() {
    this.host = document.createElement("div");
    // Kept out of sight until the stylesheet has arrived.
    this.host.hidden = true;
    const root = this.host.attachShadow({ mode: "closed" });
    const { style, ready } = loadStyle("src/view/styles/overlay.css");
    const box = document.createElement("div");
    box.id = "box";
    this.lines = [0, 1].map(() => {
      const line = document.createElement("div");
      line.className = "line";
      line.dir = "auto";
      box.appendChild(line);
      return line;
    });
    this.box = box;
    root.append(style, box);
    ready.then(() => (this.host.hidden = false));
  }

  attach(video) {
    // In fullscreen only the fullscreen element's children are drawn.
    const full = document.fullscreenElement;
    const parent = full && full !== video ? full : document.documentElement;
    if (this.host.parentNode !== parent) parent.appendChild(this.host);
  }

  remove() {
    this.host.remove();
  }

  render(video, settings, texts) {
    const r = video.getBoundingClientRect();
    this.box.style.display = settings.visible ? "" : "none";
    this.box.style.left = r.left + "px";
    this.box.style.width = r.width + "px";
    this.box.style.bottom = window.innerHeight - r.bottom + (r.height * settings.bottom) / 100 + "px";
    this.box.style.fontSize = (Math.max(14, r.width * 0.022) * settings.size) / 100 + "px";
    this.lines.forEach((line, n) => {
      if (line.textContent !== texts[n]) line.textContent = texts[n];
      const { color, shade, strength } = settings.styles[n];
      line.style.color = color;
      line.style.background = shade + Math.round(strength * 2.55).toString(16).padStart(2, "0");
    });
  }
}
