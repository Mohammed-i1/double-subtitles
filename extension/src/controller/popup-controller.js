// The popup under the toolbar icon. It talks to the frame that holds the video.
(async () => {
  const view = new PopupView();
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  async function ask(message) {
    let state;
    try {
      state = await chrome.tabs.sendMessage(tab.id, message);
    } catch {}
    if (state) view.render(state);
    else view.showUnavailable();
  }

  async function loadFile(file) {
    const buffer = await file.arrayBuffer();
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder("windows-1256").decode(buffer); // older Arabic files
    }
    await ask({ type: "file", name: file.name, text });
  }

  view.bind(ask, loadFile);
  ask({ type: "state" });
  setInterval(() => ask({ type: "state" }), 1000);
})();
