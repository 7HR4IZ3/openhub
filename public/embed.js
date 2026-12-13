/* OpenHub embeds: sizes each embedded post's iframe to its content. */
(function () {
  if (window.__openhubEmbeds) return;
  window.__openhubEmbeds = true;
  window.addEventListener("message", function (e) {
    var d = e.data;
    if (!d || d.type !== "openhub:embed-height" || typeof d.height !== "number") return;
    var frames = document.querySelectorAll("iframe[data-openhub-embed]");
    for (var i = 0; i < frames.length; i++) {
      var f = frames[i];
      if (f.contentWindow !== e.source) continue;
      try {
        if (new URL(f.src).origin !== e.origin) continue;
      } catch {
        continue;
      }
      f.style.height = Math.min(Math.max(Math.round(d.height), 60), 5000) + "px";
    }
  });
})();
