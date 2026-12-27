// Finds the largest video on the page, including players hidden in shadow roots.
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
