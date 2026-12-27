// Some servers give the subtitles straight to the video element instead of a file.
class PlayerTracks {
  constructor(library) {
    this.library = library;
    this.tracks = new WeakMap(); // text track -> subtitle
    this.asked = new Set();
  }

  has(track) {
    return this.tracks.has(track);
  }

  read(video) {
    for (const track of video.textTracks) {
      const isText = ["subtitles", "captions"].includes(track.kind);
      if (track.mode === "disabled" && isText && !this.tracks.has(track) && !this.asked.has(track)) {
        this.asked.add(track);
        track.mode = "hidden";
      }
      if (!isText || !track.cues?.length) continue;
      const cues = [...track.cues]
        .filter((c) => typeof c.text === "string")
        .map((c) => ({ start: c.startTime, end: c.endTime, text: c.text.replace(/<[^>]*>/g, "").trim() }))
        .filter((c) => c.text);
      if (cues.length) this.store(track, cues);
    }
  }

  store(track, cues) {
    const sub = this.tracks.get(track);
    // The player may swap languages on the same track.
    if (sub && !this.library.conflicts(sub, cues)) return this.library.addCues(sub, cues);
    const known = this.library.findByCue(cues[0]);
    this.tracks.set(track, known || this.library.create(cues, track.label || track.language));
  }
}
