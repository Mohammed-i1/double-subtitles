// Fills a <style> element from one of the extension's stylesheets.
function loadStyle(path, style = document.createElement("style")) {
  const ready = fetch(chrome.runtime.getURL(path))
    .then((response) => response.text())
    .then((css) => {
      style.textContent = css;
    });
  return { style, ready };
}
