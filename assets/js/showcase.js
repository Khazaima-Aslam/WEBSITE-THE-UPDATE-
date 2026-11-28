/* The Buildstruct — showcase.js
   Cross-fades the stacked images inside each [data-slides] tile.
   Tiles advance out of step with each other; pauses off-screen,
   on hover and under reduced motion. */
(function () {
  "use strict";
  var reduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var sets = Array.prototype.slice.call(document.querySelectorAll("[data-slides]"));
  sets.forEach(function (set, n) {
    var slides = Array.prototype.slice.call(set.children);
    if (!slides.length) return;
    var i = 0, timer = null, kick = null, visible = false, hovering = false;
    slides[0].classList.add("is-on");
    if (reduced || slides.length < 2) return;
    var every = parseInt(set.getAttribute("data-slides"), 10) || (3600 + n * 700);
    function next() {
      var prev = slides[i];
      i = (i + 1) % slides.length;
      var cur = slides[i];
      // restart the slide's motion from its starting position
      cur.classList.add("is-reset"); void cur.offsetHeight; cur.classList.remove("is-reset");
      prev.classList.remove("is-on");
      cur.classList.add("is-on");
    }
    function sync() {
      var run = visible && !hovering && !document.hidden;
      if (run && !timer) { kick = setTimeout(next, 900); timer = setInterval(next, every); }
      if (!run && timer) { clearInterval(timer); clearTimeout(kick); timer = null; }
    }
    var tile = set.closest(".bs-tile") || set;
    tile.addEventListener("mouseenter", function () { hovering = true; sync(); });
    tile.addEventListener("mouseleave", function () { hovering = false; sync(); });
    document.addEventListener("visibilitychange", sync);
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (e) { visible = e[0].isIntersecting; sync(); }).observe(set);
    } else { visible = true; sync(); }
  });
})();
