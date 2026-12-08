(function () {
  'use strict';

  var root = document.documentElement;

  // Theme toggle: remembers the choice, otherwise follows the system setting.
  var toggle = document.querySelector('.theme-toggle');
  if (toggle) {
    var fadeTimer = null;
    toggle.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      // Ease the colors over instead of snapping (see .theme-fade in style.css).
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        root.classList.add('theme-fade');
        clearTimeout(fadeTimer);
        fadeTimer = setTimeout(function () { root.classList.remove('theme-fade'); }, 700);
      }
      root.setAttribute('data-theme', next);
      try { localStorage.setItem('theme', next); } catch (e) {}
    });
  }

  // Email link: build the address here so it is not written out in the HTML.
  document.querySelectorAll('a[data-user][data-domain]').forEach(function (a) {
    var address = a.getAttribute('data-user') + '@' + a.getAttribute('data-domain');
    a.href = 'mailto:' + address;
    a.title = address;
  });

  // Publication videos: play only while on screen, and not at all if the
  // visitor asked for reduced motion (they get player controls instead).
  var videos = document.querySelectorAll('video.pub-video');
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (videos.length) {
    if (reduceMotion || !('IntersectionObserver' in window)) {
      videos.forEach(function (v) { v.controls = true; });
    } else {
      var videoObserver = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            var p = entry.target.play();
            if (p && p.catch) { p.catch(function () {}); }
          } else {
            entry.target.pause();
          }
        });
      }, { threshold: 0.35 });
      videos.forEach(function (v) { videoObserver.observe(v); });
    }
  }

  // Highlight the nav link of the section currently being read.
  var links = document.querySelectorAll('.nav-links a[href^="#"]');
  if (links.length && 'IntersectionObserver' in window) {
    var byId = {};
    links.forEach(function (a) { byId[a.getAttribute('href').slice(1)] = a; });
    var navObserver = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) { return; }
        links.forEach(function (a) { a.classList.remove('is-active'); });
        var link = byId[entry.target.id];
        if (link) { link.classList.add('is-active'); }
      });
    }, { rootMargin: '-20% 0px -70% 0px' });
    Object.keys(byId).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) { navObserver.observe(el); }
    });
  }
})();
