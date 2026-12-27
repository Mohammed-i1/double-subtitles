// Everything the popup shows, and the events its controls raise.
class PopupView {
  constructor() {
    this.listed = "";
  }

  $(id) {
    return document.getElementById(id);
  }

  // Controls the viewer is using must not be overwritten.
  fill(id, value) {
    if (document.activeElement !== this.$(id)) this.$(id).value = value;
  }

  showUnavailable() {
    this.$("controls").hidden = this.$("show").hidden = true;
    this.$("status").hidden = false;
    this.$("status").textContent = "No video found. Open a movie, press play, then try again. Reload the page if needed.";
  }

  render(state) {
    this.$("controls").hidden = this.$("show").hidden = false;
    this.$("status").textContent = this.statusText(state);
    this.renderLines(state);
    this.renderDisplay(state);
    this.$("saved").textContent = "Saved for next episodes: " + state.saved.map((l) => l || "not set").join(" + ");
  }

  statusText({ names, offered }) {
    if (names.length) {
      return names.length + " subtitle(s) ready. Choose your two below." + (offered ? " Player lists " + offered + "." : "");
    }
    if (offered) return "Downloading " + offered + " subtitle(s)...";
    return "No subtitle list found on this server yet. Press play and wait, or pick one in the player's menu.";
  }

  renderLines(state) {
    const names = JSON.stringify(state.names);
    [0, 1].forEach((n) => {
      if (names !== this.listed) {
        this.$("s" + n).replaceChildren(new Option("(none)", -1), ...state.names
          .map((name, i) => new Option(name, i))
          .sort((x, y) => x.text.localeCompare(y.text)));
      }
      this.fill("s" + n, state.chosen[n]);
      this.fill("d" + n, state.delay[n]);
      this.$("on" + n).checked = state.lines[n];
    });
    this.listed = names;
  }

  renderDisplay(state) {
    if (document.activeElement !== this.$("size")) {
      this.$("size").value = state.size;
      this.$("sizeValue").textContent = state.size + "%";
    }
    this.$("show").checked = state.visible;
    this.$("clean").checked = state.clean;
    this.$("playerSubs").checked = state.playerSubs;
    [0, 1].forEach((n) => {
      const style = state.styles[n];
      for (const key of ["color", "shade", "strength"]) this.fill(key + n, style[key]);
      this.$("strengthValue" + n).textContent = style.strength + "%";
      for (const dot of document.querySelectorAll(n ? ".dot:not(.top)" : ".dot.top")) dot.style.background = style.color;
    });
    if (document.activeElement !== this.$("bottom")) {
      this.$("bottom").value = state.bottom;
      this.$("bottomValue").textContent = state.bottom + "%";
    }
  }

  showScreen(display) {
    this.$("main").hidden = display;
    this.$("display").hidden = !display;
    this.$("status").hidden = display;
  }

  // send: called with a message each time the viewer changes something.
  bind(send, loadFile) {
    const $ = (id) => this.$(id);
    [0, 1].forEach((n) => {
      $("s" + n).onchange = (e) => send({ type: "choose", line: n, value: Number(e.target.value) });
      $("d" + n).oninput = (e) => send({ type: "delay", line: n, value: Number(e.target.value) || 0 });
      $("on" + n).onchange = (e) => send({ type: "line", line: n, value: e.target.checked });
      for (const key of ["color", "shade", "strength"]) {
        $(key + n).oninput = (e) => {
          const value = key === "strength" ? Number(e.target.value) : e.target.value;
          send({ type: "style", line: n, value: { [key]: value } });
        };
      }
    });
    for (const id of ["show", "clean", "playerSubs"]) {
      $(id).onchange = (e) => send({ type: id, value: e.target.checked });
    }
    $("size").oninput = (e) => ($("sizeValue").textContent = e.target.value + "%");
    $("size").onchange = (e) => send({ type: "size", value: Number(e.target.value) || 100 });
    $("bottom").oninput = (e) => {
      $("bottomValue").textContent = e.target.value + "%";
      send({ type: "bottom", value: Number(e.target.value) });
    };
    $("forget").onclick = () => send({ type: "forget" });
    $("openDisplay").onclick = () => this.showScreen(true);
    $("back").onclick = () => this.showScreen(false);
    $("file").onchange = async (e) => {
      for (const file of e.target.files) await loadFile(file);
    };
  }
}
