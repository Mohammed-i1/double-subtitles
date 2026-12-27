// The viewer's display preferences, kept in the browser's storage.
class Settings {
  constructor() {
    this.visible = true;
    this.size = 100;
    this.clean = true;
    this.bottom = 10;
    this.lines = [true, true];
    this.playerSubs = false;
    this.styles = [
      { color: "#ffe55c", shade: "#000000", strength: 65 },
      { color: "#ffffff", shade: "#000000", strength: 65 },
    ];
  }

  // Returns the saved languages and delays, if there are any.
  async load() {
    const { saved, ...stored } = await chrome.storage.local.get(
      ["size", "saved", "clean", "bottom", "styles", "visible", "lines", "playerSubs"]);
    Object.assign(this, stored);
    return saved;
  }

  set(key, value) {
    this[key] = value;
    chrome.storage.local.set({ [key]: value });
  }

  setLine(line, shown) {
    this.lines[line] = shown;
    chrome.storage.local.set({ lines: this.lines });
  }

  setStyle(line, change) {
    Object.assign(this.styles[line], change);
    chrome.storage.local.set({ styles: this.styles });
  }
}
