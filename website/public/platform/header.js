// Platform pages header (website/worker/platformLayout.ts): slides away while the reader scrolls
// down the page and comes back gently as soon as they scroll up, so the menu is always one small
// scroll away. Stays shown at the top of the page, while its menu is open, and while a link in it
// has the keyboard focus. A file, not inline: the pages' Content-Security-Policy allows only 'self'.
(function () {
  var top = document.querySelector('header.top');
  if (!top) return;
  var lastY = window.scrollY;
  var ticking = false;
  var STEP = 8; // ignore tiny movements (a finger resting on the screen)

  function menuOpen() {
    return !!top.querySelector('details[open]') || top.contains(document.activeElement);
  }

  function update() {
    ticking = false;
    var y = Math.max(window.scrollY, 0);
    var past = y > top.offsetHeight;
    top.classList.toggle('scrolled', y > 0);
    if (!past || menuOpen()) {
      top.classList.remove('hide');
    } else if (y > lastY + STEP) {
      top.classList.add('hide');
    } else if (y < lastY - STEP) {
      top.classList.remove('hide');
    } else {
      return; // keep lastY until the move is big enough
    }
    lastY = y;
  }

  window.addEventListener('scroll', function () {
    if (!ticking) {
      ticking = true;
      window.requestAnimationFrame(update);
    }
  }, { passive: true });
  top.addEventListener('focusin', function () { top.classList.remove('hide'); });
  top.addEventListener('toggle', function () { top.classList.remove('hide'); }, true);
})();
