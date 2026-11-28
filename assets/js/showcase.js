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
    var i = 0, timer = null, visible = false, hovering = false;
    slides[0].classList.add("is-on");
    if (reduced || slides.length < 2) return;
    function next() {
      slides[i].classList.remove("is-on");
      i = (i + 1) % slides.length;
      slides[i].classList.add("is-on");
    }
    function sync() {
      var run = visible && !hovering && !document.hidden;
      if (run && !timer) timer = setInterval(next, 3600 + n * 700);
      if (!run && timer) { clearInterval(timer); timer = null; }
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
