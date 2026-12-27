// The menu under the toolbar icon. It talks to the frame that holds the video.
const $ = (id) => document.getElementById(id);
let tabId;
let listed = "";

async function ask(message) {
  let state;
  try {
    state = await chrome.tabs.sendMessage(tabId, message);
  } catch {}
  $("controls").hidden = $("show").hidden = !state;
  if (!state) {
    $("status").hidden = false;
    $("status").textContent = "No video found. Open a movie, press play, then try again. Reload the page if needed.";
    return;
  }
  $("status").textContent = state.names.length
    ? state.names.length + " subtitle(s) ready. Choose your two below." +
      (state.offered ? " Player lists " + state.offered + "." : "")
    : state.offered
      ? "Downloading " + state.offered + " subtitle(s)..."
      : "No subtitle list found on this server yet. Press play and wait, or pick one in the player's menu.";
  const names = JSON.stringify(state.names);
  [0, 1].forEach((n) => {
    if (names !== listed) {
      $("s" + n).replaceChildren(new Option("(none)", -1), ...state.names
        .map((name, i) => new Option(name, i))
        .sort((x, y) => x.text.localeCompare(y.text)));
    }
    if (document.activeElement !== $("s" + n)) $("s" + n).value = state.chosen[n];
    if (document.activeElement !== $("d" + n)) $("d" + n).value = state.delay[n];
  });
  listed = names;
  if (document.activeElement !== $("size")) {
    $("size").value = state.size;
    $("sizeValue").textContent = state.size + "%";
  }
  $("show").checked = state.visible;
  $("clean").checked = state.clean;
  $("playerSubs").checked = state.playerSubs;
  [0, 1].forEach((n) => ($("on" + n).checked = state.lines[n]));
  [0, 1].forEach((n) => {
    const style = state.styles[n];
    for (const key of ["color", "shade", "strength"]) {
      if (document.activeElement !== $(key + n)) $(key + n).value = style[key];
    }
    $("strengthValue" + n).textContent = style.strength + "%";
    for (const dot of document.querySelectorAll(n ? ".dot:not(.top)" : ".dot.top")) dot.style.background = style.color;
  });
  if (document.activeElement !== $("bottom")) {
    $("bottom").value = state.bottom;
    $("bottomValue").textContent = state.bottom + "%";
  }
  const langs = state.saved.map((l) => l || "not set");
  $("saved").textContent = "Saved for next episodes: " + langs.join(" + ");
}

[0, 1].forEach((n) => {
  $("s" + n).onchange = (e) => ask({ type: "choose", line: n, value: Number(e.target.value) });
  $("d" + n).oninput = (e) => ask({ type: "delay", line: n, value: Number(e.target.value) || 0 });
});
$("size").oninput = (e) => ($("sizeValue").textContent = e.target.value + "%");
$("size").onchange = (e) => ask({ type: "size", value: Number(e.target.value) || 100 });
$("forget").onclick = () => ask({ type: "forget" });
$("clean").onchange = (e) => ask({ type: "clean", value: e.target.checked });
$("bottom").oninput = (e) => {
  $("bottomValue").textContent = e.target.value + "%";
  ask({ type: "bottom", value: Number(e.target.value) });
};
[0, 1].forEach((n) => {
  for (const key of ["color", "shade", "strength"]) {
    $(key + n).oninput = (e) => {
      const value = key === "strength" ? Number(e.target.value) : e.target.value;
      ask({ type: "style", line: n, value: { [key]: value } });
    };
  }
});
function showScreen(display) {
  $("main").hidden = display;
  $("display").hidden = !display;
  $("status").hidden = display;
}
$("openDisplay").onclick = () => showScreen(true);
$("back").onclick = () => showScreen(false);
[0, 1].forEach((n) => {
  $("on" + n).onchange = (e) => ask({ type: "line", line: n, value: e.target.checked });
});
$("playerSubs").onchange = (e) => ask({ type: "playerSubs", value: e.target.checked });
$("show").onchange = (e) => ask({ type: "show", value: e.target.checked });
$("file").onchange = async (e) => {
  for (const file of e.target.files) {
    const buffer = await file.arrayBuffer();
    let text;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      text = new TextDecoder("windows-1256").decode(buffer); // older Arabic files
    }
    await ask({ type: "file", name: file.name, text });
  }
};

chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
  tabId = tab.id;
  ask({ type: "state" });
  setInterval(() => ask({ type: "state" }), 1000);
});
