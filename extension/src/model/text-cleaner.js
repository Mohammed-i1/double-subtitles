// Removes [sound descriptions] and any line left with nothing but punctuation.
function removeBrackets(text) {
  return text
    .replace(/\s*\[[^\]]*\](?=\s*:)/g, "")
    .replace(/\[[^\]]*\]/g, "")
    .split("\n")
    .map((line) => line.replace(/^(\s*-)?\s*:\s*/, "$1 ").replace(/\s{2,}/g, " ").trim())
    .filter((line) => !/^[-–—:.,♪\s]*$/.test(line))
    .join("\n");
}

if (typeof module !== "undefined") module.exports = { removeBrackets };
