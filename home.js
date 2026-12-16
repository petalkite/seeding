/* Seeding landing: one day, scrolled. Dark is the default (the header toggle saves light): the same day seen at night.
   Dawn: the camera flies down into the valley.
   Afternoon: the app goes by while the sun crosses the sky and goes down. Golden hour: the wind comes up over the
   paper sea, where the app's real Ride the wave screen stands. Dusk: the first stars come out.
   Late night: the App lock, then the questions people ask. Night: you, then
   five thousand more lights; tap the sky and they answer. Then the camera settles back in the valley, and the moon
   comes down where the sun set.
   GSAP is self-hosted; nothing leaves the page. Reduced motion keeps the static layout.
   Slower devices get a lighter page: fewer lights, no haze. Only transform and opacity of composited layers
   move on scroll; colour shifts are layers fading over each other, never repainted gradients or filters. */
(function () {
  var root = document.documentElement;

  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function rnd(seed) { var s = seed; return function () { s = (s * 9301 + 49297) % 233280; return s / 233280; }; }
  function sineIO(x) { return -(Math.cos(Math.PI * x) - 1) / 2; }
  function f1(v) { return Math.round(v * 10) / 10; }

  /* a first guess from the hardware; the night sky also measures its own frames and steps down if it has to */
  var nav = navigator;
  var lite = (nav.hardwareConcurrency || 8) <= 4 || (nav.deviceMemory || 8) <= 4 || !!(nav.connection && nav.connection.saveData);
  if (lite) root.classList.add('lite');

  var wave = null;
  var moonW = 0; /* how far the afternoon's disc has come down into the moon's place (it breathes that much) */
  themeToggle();
  mountCards();
  ride();

  if (!window.gsap || !window.ScrollTrigger || !window.SplitText) { root.classList.remove('motion'); return; }
  gsap.registerPlugin(ScrollTrigger, SplitText);

  /* A phone's address bar slides in and out as you scroll, and every slide is a window resize. Re-measuring the
     scenes then moves the page under your thumb (half a screen at the very bottom), and ScrollTrigger's own
     ignoreMobileResize didn't hold on Chrome for Android, so the page decides: a touch screen re-measures only for a
     new width or a turned phone; a mouse screen for any new size. */
  ScrollTrigger.config({ ignoreMobileResize: true, autoRefreshEvents: 'visibilitychange,DOMContentLoaded,load' });
  var touch = ScrollTrigger.isTouch === 1, seenW = innerWidth, seenH = innerHeight, resizeT = 0;
  window.addEventListener('resize', function () {
    clearTimeout(resizeT);
    resizeT = setTimeout(function () {
      var w = innerWidth, h = innerHeight;
      if (w === seenW && (touch ? Math.abs(h - seenH) < seenH * 0.25 : h === seenH)) return;
      seenW = w; seenH = h;
      ScrollTrigger.refresh();
    }, 200);
  });
  /* opening an answer in the FAQ makes the page longer, so the night after it re-measures */
  document.addEventListener('toggle', function (e) { if (e.target && e.target.tagName === 'DETAILS') ScrollTrigger.refresh(); }, true);

  /* the small viewport (the address bar showing): steady while the bar slides, unlike innerHeight */
  var probe = document.createElement('div');
  probe.setAttribute('aria-hidden', 'true');
  probe.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:100vh;height:100svh;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  function vh() { return probe.offsetHeight || innerHeight; }

  /* A scene that holds still while the page scrolls on. The section sticks (CSS sticky) inside a taller track, so the
     browser keeps it in place on its own scrolling thread. GSAP's pin moved it from script, a frame or two behind a
     phone's fling, so scenes overshot and snapped back. len() is how far the scene holds, in px of scroll. A scene
     taller than the screen holds with its bottom on the screen's bottom. Triggers go on the track: a stuck section
     reports where it is stuck, not where it sits in the page. */
  function hold(sec, len) {
    var track = document.createElement('div'), top = 0;
    track.className = 'hold hold-' + sec.classList[0];
    sec.parentNode.insertBefore(track, sec);
    track.appendChild(sec);
    sec.classList.add('is-held');
    function size() {
      var h = sec.offsetHeight;
      top = Math.min(0, vh() - h);
      sec.style.top = top + 'px';
      track.style.height = Math.round(h + len()) + 'px';
    }
    size();
    ScrollTrigger.addEventListener('refreshInit', size);
    return {
      trigger: track,
      start: function () { return 'top ' + top + 'px'; },
      end: function () { return '+=' + Math.round(len()); },
      undo: function () {
        ScrollTrigger.removeEventListener('refreshInit', size);
        track.parentNode.insertBefore(sec, track); track.remove();
        sec.classList.remove('is-held'); sec.style.top = '';
      }
    };
  }

  var still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var TOTAL = 1900; /* the lights drawn: you, the ones the count reaches, and the ones still arriving */
  var LIT = 1500; /* the lights on screen when the count reaches COUNT */
  var COUNT = 5000; /* the people the count reaches: the Play Store's 5K+ downloads */
  var sky = new Lights($('.lights'), $('.you-star'), TOTAL);
  var gust = new Gust();
  var story = new Story();

  var mm = gsap.matchMedia();
  mm.add({
    motion: '(prefers-reduced-motion: no-preference)',
    wide: '(min-width: 880px) and (min-height: 560px)', /* a phone on its side gets the stacked afternoon */
    fine: '(pointer: fine)'
  }, function (ctx) {
    var c = ctx.conditions;
    root.classList.toggle('motion', c.motion);
    if (!c.motion) {
      sky.n = TOTAL; sky.zoom = 1; sky.still = true; sky.resize(); sky.draw(0);
      gust.set(1);
      story.measure(); story.set(1, 1);
      var onResize = function () { sky.resize(); sky.draw(0); story.measure(); };
      window.addEventListener('resize', onResize);
      return function () { window.removeEventListener('resize', onResize); sky.still = false; };
    }
    var undo = [hero(c), afternoon(c), privacy(), night(c), ending()];
    return function () { undo.forEach(function (f) { if (f) f(); }); };
  });

  if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { ScrollTrigger.refresh(); });

  /* ---------- Theme ---------- */

  /* the head script already chose light or dark before paint; the toggle flips it and remembers the choice */
  function themeToggle() {
    var btn = $('.theme-toggle'), meta = $('meta[name="theme-color"]');
    if (!btn) return;
    function set(t, save) {
      root.setAttribute('data-theme', t);
      btn.setAttribute('aria-pressed', String(t === 'dark'));
      if (meta) meta.content = t === 'dark' ? '#0D1218' : '#E7ECE1';
      if (save) try { localStorage.setItem('seeding-theme', t); } catch (e) {}
    }
    set(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light', false);
    btn.addEventListener('click', function () { set(root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark', true); });
  }

  /* ---------- App components (HTML stand-ins for screenshots) ---------- */

  function mountCards() {
    $$('[data-card]').forEach(function (slot) {
      var tpl = document.getElementById('card-' + slot.getAttribute('data-card'));
      if (tpl && !slot.firstElementChild) slot.appendChild(tpl.content.cloneNode(true));
    });
    $$('.heat-card').forEach(fillHeat);
    clock();
    /* the wave card starts in its finished state, which is also the page without motion */
    wave = waveCard();
    wave.set(1);
  }

  /* one urge over 0..1: it rises to a peak a little before halfway, then fades slowly */
  function urgeAt(t) { return t <= 0 || t >= 1 ? 0 : t < 0.42 ? sineIO(t / 0.42) : 1 - sineIO((t - 0.42) / 0.58); }

  /* the app's Ride the wave card at a point of a 10-minute ride (0..1); at the end it is logged as a win */
  function waveCard() {
    var card = $('.wave-card');
    if (!card) return { set: function () {} };
    var done = $('.wc-done', card), dot = $('.wc-dot', card), time = $('.wc-time', card), won = $('.wc-won', card), pts = [], last = -1;
    for (var i = 0; i <= 120; i++) { var t = i / 120; pts.push(f1(8 + 360 * t) + ',' + f1(84 - 70 * urgeAt(t))); }
    $('.wc-track', card).setAttribute('d', 'M' + pts.join(' L'));
    return {
      set: function (p) {
        var n = Math.round(clamp01(p) * 120);
        if (n === last) return;
        last = n;
        done.setAttribute('d', 'M' + pts.slice(0, n + 1).join(' L'));
        var xy = pts[n].split(',');
        dot.setAttribute('cx', xy[0]); dot.setAttribute('cy', xy[1]);
        var left = Math.round(600 * (1 - clamp01(p / 0.92)));
        time.textContent = Math.floor(left / 60) + ':' + ('0' + (left % 60)).slice(-2);
        won.classList.toggle('is-off', p < 0.94);
      }
    };
  }

  /* 25 weeks, one square per day, columns are weeks: the current 47-day run has no relapses */
  function fillHeat(card) {
    var grid = $('.hc-grid', card), R = rnd(11), today = new Date().getDay(), wins = 0, rel = 0;
    var RELAPSES = { '4,5': 1, '5,2': 1, '6,3': 1, '8,1': 1, '9,4': 1, '10,0': 1, '12,6': 1, '14,3': 1 };
    for (var c = 0; c < 25; c++) for (var r = 0; r < 7; r++) {
      var i = document.createElement('i');
      if (c === 0 || (c === 1 && r < 3) || (c === 24 && r > today)) i.className = 'later';
      else if (RELAPSES[c + ',' + r]) { i.className = 'rel'; rel++; }
      else {
        var v = R() + c / 24 * 0.55 - 0.28, lv = v < 0.12 ? 0 : v < 0.42 ? 1 : v < 0.66 ? 2 : v < 0.9 ? 3 : 4;
        if (lv) { i.className = 'l' + lv; wins++; }
      }
      grid.appendChild(i);
    }
    $('.hc-head p:last-child', card).textContent = wins + ' win days · ' + rel + ' relapse days';
    card.setAttribute('aria-label', 'Your garden: five streaks of 1 to 4 days, the latest still growing, and a heatmap of the last 25 weeks with ' + wins + ' win days and ' + rel + ' relapse days.');
  }

  /* the timer card counts live from 3 days 7 hours, like the app's Home screen */
  function clock() {
    var cards = $$('.timer-card');
    if (!cards.length) return;
    var start = Date.now() - ((3 * 24 + 7) * 3600 + 29 * 60 + 59) * 1000, NEXT = 60 * 86400000;
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function tick() {
      var ms = Date.now() - start, s = Math.floor(ms / 1000), left = NEXT - ms;
      var vals = { d: Math.floor(s / 86400), h: pad(Math.floor(s / 3600) % 24), m: pad(Math.floor(s / 60) % 60), s: pad(s % 60), next: Math.floor(left / 86400000) + 'd ' + (Math.floor(left / 3600000) % 24) + 'h' };
      cards.forEach(function (card) {
        $$('[data-t]', card).forEach(function (b) { var v = String(vals[b.getAttribute('data-t')]); if (b.textContent !== v) b.textContent = v; });
      });
    }
    tick(); setInterval(tick, 1000);
  }

  /* a card assembles itself when it comes into view: squares sweep in by week, stems and bars grow */
  function cardIntro(card) {
    var tl = gsap.timeline({ paused: true, defaults: { ease: 'power3.out' } });
    var cells = $$('.hc-grid i', card), stems = $$('.hc-garden i', card), buds = $$('.hc-garden img', card), week = $$('.ic-week i', card), tod = $$('.ic-tod i', card), path = $$('.tc-path span', card);
    if (stems.length) tl.from(stems, { scaleY: 0, duration: 0.9, stagger: 0.07 }, 0)
      .from(buds, { y: function (i) { return stems[i].offsetHeight; }, scale: 0, duration: 0.9, stagger: 0.07 }, 0);
    /* 175 squares each popping in is too much for a phone (45-110 ms a step on the OnePlus, #143); on slow devices and
       touch screens the grid simply fades in */
    if (cells.length) {
      if (lite || matchMedia('(pointer: coarse)').matches) tl.from($('.hc-grid', card), { opacity: 0, duration: 0.6, ease: 'power1.out' }, 0.2); /* #143: and on every touch screen */
      else tl.from(cells, { scale: 0.2, opacity: 0, duration: 0.45, ease: 'back.out(1.4)', stagger: 0.0035 }, 0.2);
    }
    if (week.length) tl.from(week, { scaleY: 0, duration: 0.8, stagger: 0.05 }, 0);
    if (tod.length) tl.from(tod, { '--grow': 0, duration: 0.9, stagger: 0.08 }, 0.25);
    if (path.length) tl.from(path, { scale: 0, duration: 0.6, ease: 'back.out(1.4)', stagger: 0.07 }, 0.1);
    return tl;
  }

  /* ---------- Golden hour: the wind ---------- */

  /* p runs 0..1 through one urge. The trunk stands still while each bunch of leaves is pushed downwind and tosses
     on its own, the outer and smaller bunches most; leaves come off near the peak, streaks of wind cross the sky, and
     the card's timer runs alongside. The sway needs time as well as scroll, so it draws every frame, but only while
     the scene is on screen. */
  function Gust() {
    var self = this, streaks = $$('.wind i'), leaves = $$('.urge-tree .leaf'), raf = 0;
    /* each bunch swings about the top of the trunk (60, 64 in the tree's units), by its reach out from it */
    var bunches = $$('.tree-art .tb').map(function (g, i) {
      var c = g.querySelector('circle'), cx = +c.getAttribute('cx'), cy = +c.getAttribute('cy'), r = +c.getAttribute('r');
      return { els: [g], reach: 0.6 + 0.4 * Math.min(1, Math.hypot(cx - 60, cy - 64) / 34) * (15 / r), ph: i * 1.7, ph2: i * 2.9 };
    });
    $$('.tree-art .tbl').forEach(function (b) { var k = bunches[+b.getAttribute('data-b')]; if (k) k.els.push(b); });
    this.p = 1;
    function frame(t) {
      var p = self.p, U = urgeAt(p), W = innerWidth, sway = still ? 0 : 1;
      for (var q = 0; q < bunches.length; q++) {
        var B = bunches[q], toss = sway * (Math.sin(t * 2.6 + B.ph) + 0.45 * Math.sin(t * 7.3 + B.ph2));
        var a = U * B.reach * (3.2 + 2.2 * toss), dx = U * B.reach * (1.6 + 0.7 * toss), dy = U * B.reach * 0.5 * Math.sin(t * 5.1 + B.ph) * sway;
        var tr = U ? 'translate(' + dx.toFixed(2) + ' ' + dy.toFixed(2) + ') rotate(' + a.toFixed(2) + ' 60 64)' : '';
        for (var e = 0; e < B.els.length; e++) B.els[e].setAttribute('transform', tr);
      }
      for (var i = 0; i < streaks.length; i++) {
        var x = ((i * 173 + t * 620 * sway + p * 2600) % (W + 500)) - 300;
        streaks[i].style.transform = 'translate3d(' + f1(x) + 'px,0,0)';
        streaks[i].style.opacity = (U * (0.35 + 0.125 * (i % 3))).toFixed(3);
      }
      for (var m = 0; m < leaves.length; m++) {
        var fp = clamp01((p - 0.2 - m * 0.035) / 0.4), on = fp > 0 && fp < 1;
        leaves[m].style.opacity = on ? Math.sin(Math.PI * fp).toFixed(3) : '0';
        if (on) leaves[m].style.transform = 'translate3d(' + f1(((m % 3) - 1) * 30 + fp * (W * 0.3 + m * 26)) + 'px,' +
          f1((m % 2) * 30 + fp * (140 + m * 16) + Math.sin(fp * 6 + m) * 18) + 'px,0) rotate(' + f1(fp * 520 + m * 40) + 'deg)';
      }
      wave.set(p);
    }
    function tick() { frame(performance.now() / 1000); raf = requestAnimationFrame(tick); }
    this.set = function (p) { self.p = p; if (!raf) frame(performance.now() / 1000); };
    this.start = function () { if (!raf && !still) raf = requestAnimationFrame(tick); };
    this.stop = function () { if (raf) cancelAnimationFrame(raf); raf = 0; };
  }

  /* ---------- Dawn: the camera flies into the valley ---------- */

  function hero(c) {
    var sec = $('.hero'), h1 = $('.hero h1');
    /* letters rise out of their lines; the headline stays light */
    var split = SplitText.create(h1, {
      type: 'lines,words,chars', mask: 'lines', linesClass: 'hline', autoSplit: true,
      onSplit: function (self) { return gsap.from(self.chars, { yPercent: 115, duration: 1.1, ease: 'power3.out', stagger: 0.022, delay: 0.3 }); }
    });

    /* start states are set outright, not through from(): ScrollTrigger's first refresh reverts a timeline's
       from() tweens, so the words and hills painted in their end spots and then snapped back (the reload flicker) */
    gsap.set('.sun', { y: 160 });
    /* each hill is its own layer (.g): the intro lift, the dolly's scale and the pointer's sway all move that layer,
       so the hills are painted once and the GPU only moves them */
    var landH = function () { return $('.land').offsetHeight / 500; };
    gsap.set('.ridges .g', { y: function (i) { return (70 + i * 34) * landH(); }, transformOrigin: '50% 30%' });
    gsap.set('.hero .lede, .hero-actions', { y: 22, opacity: 0 });
    var intro = gsap.timeline({ defaults: { ease: 'power3.out' } })
      .set('[data-intro]', { visibility: 'visible' })
      .to('.sun', { y: 0, duration: 3, ease: 'power2.out' }, 0)
      .to('.ridges .g', { y: 0, duration: 1.8, stagger: 0.1 }, 0.1)
      .to('.hero .lede, .hero-actions', { y: 0, opacity: 1, duration: 1.1, stagger: 0.12 }, 1.2);

    /* scroll: held while the camera flies forward and down into the valley. The whole valley rises to fill the
       frame, faster than the sky, so the sun (the moon) sinks behind the far ridge; each hill also scales about the
       horizon by its nearness, so the near ones sweep under the lens. The words fade away, then the morning climbs up
       from the floor. A phone gets a shorter, gentler flight with no morning veil: on a narrow screen the near hills
       filled it with one flat colour, and the veil then scrolled away as a blank screen. */
    var held = hold(sec, function () { return vh() * (c.wide ? 1.4 : 0.7); });
    var dolly = gsap.timeline({
      defaults: { ease: 'none' },
      scrollTrigger: { trigger: held.trigger, start: held.start, end: held.end, scrub: 1, invalidateOnRefresh: true }
    })
      .to('.land', { y: function () { return -vh() * (c.wide ? 0.5 : 0.22); }, ease: 'power1.inOut', duration: 1 }, 0)
      .to('.sun', { yPercent: function () { return -vh() * 0.12 / ($('.sun').offsetHeight || 1) * 100; }, ease: 'power1.out', duration: 1 }, 0)
      .to('.hero-sky .stars', { y: function () { return -vh() * 0.08; }, duration: 1 }, 0)
      .to('.hero-copy', { y: -28, autoAlpha: 0, duration: 0.32, ease: 'power1.in' }, 0.04);
    if (c.wide) dolly.to('.hero-veil', { opacity: 1, duration: 0.45, ease: 'power1.inOut' }, 0.55);
    (c.wide ? [1.08, 1.25, 1.6, 2.3, 3.4] : [1.03, 1.08, 1.16, 1.3, 1.5]).forEach(function (s, i) { dolly.to('.ridges .g' + (i + 1), { scale: s, ease: 'power1.in', duration: 1 }, 0); });

    /* pointer: five depths of parallax, the far hills barely move, the near ones swing; text floats the other way */
    var off = function () {};
    if (c.fine && !lite) {
      var DX = [5, 10, 18, 30, 46], DY = [2, 4, 7, 11, 17];
      /* in percent of the hill's own box, so the sway doesn't fight the intro's y on the same layer */
      var hills = $$('.ridges .g');
      var qx = hills.map(function (g) { return gsap.quickTo(g, 'xPercent', { duration: 1.5, ease: 'power3.out' }); });
      var qy = hills.map(function (g) { return gsap.quickTo(g, 'yPercent', { duration: 1.5, ease: 'power3.out' }); });
      var qsx = gsap.quickTo('.sun', 'x', { duration: 2, ease: 'power3.out' });
      var qtx = gsap.quickTo('.hero-copy', 'x', { duration: 1.8, ease: 'power3.out' });
      var onMove = function (e) {
        if (e.clientY > innerHeight * 1.2) return;
        var k = e.clientX / innerWidth - 0.5, j = e.clientY / innerHeight - 0.5;
        var gw = hills[0].offsetWidth || 1, gh = hills[0].offsetHeight || 1;
        qx.forEach(function (q, i) { q(-k * DX[i] / gw * 100); });
        qy.forEach(function (q, i) { q(-j * DY[i] / gh * 100); });
        qsx(-k * 4); qtx(k * 8);
      };
      window.addEventListener('pointermove', onMove, { passive: true });
      off = function () { window.removeEventListener('pointermove', onMove); };
    }
    return function () { off(); intro.kill(); split.revert(); held.undo(); };
  }

  /* ---------- Afternoon into golden hour ---------- */

  function afternoon(c) {
    var wrap = $('.afternoon'), tourSec = $('.tour'), track = $('.tour-track'), items = $$('.tour-item');
    var br = $('.urge'), ug = $('.urge-grid'), dg = $$('.dg'), copy = $('.urge-copy'), mtBody = $('.mt-body'), mtWord = $('.mt-word'), skyTime = $('.sky-time');
    var intros = items.map(function (it) { return cardIntro($('.ui-card', it)); });

    /* narrow screens: the cards scroll with the page, straight (#150: the 3D tilt stuttered and blinked out on phones);
       each card is drawn finished and fades up once as it comes in */
    if (!c.wide) {
      items.forEach(function (it, i) {
        intros[i].progress(1).kill(); /* #150: drawn once, finished */
        var slot = $('.card-slot', it);
        if (!still) {
          slot.classList.add('is-waiting');
          ScrollTrigger.create({ trigger: it, start: 'top 90%', once: true, onEnter: function () { slot.classList.remove('is-waiting'); } });
        }
      });
      gsap.from(dg, { y: function (i) { return 40 + i * 50; }, ease: 'none', scrollTrigger: { trigger: '.dusk-land', start: 'top bottom', end: 'bottom bottom', scrub: 0.6 } });
      /* the urge as weather. A phone can't show the clouds and the sea at once (the words and the moon are between
         them), so the clouds drift in along the top while you read, and the rest (the dimmer light, the swells, then
         dusk and stars, and the timer) runs from the moon coming up to the water being fully on screen, so the
         ride ends while the moon is still in view (the user, 1 Dec) */
      var sk = { a: 0 }, se = { b: 0 }, due = false;
      /* (#146) the scrubs only mark it; it's drawn once a frame, after GSAP's tick */
      var flush = function () { if (!due) return; due = false; story.set(sk.a, se.b); };
      var tell = function () { due = true; };
      var fit = function () { story.measure(); };
      story.glide = true; story.stay = true; /* (#146) the clouds glide in on their own, not with every flick of the thumb, and stay */
      fit(); tell(); flush();
      gsap.ticker.add(flush);
      ScrollTrigger.addEventListener('refresh', fit);
      gsap.to(sk, { a: 1, ease: 'none', onUpdate: tell, scrollTrigger: { trigger: br, start: 'top 70%', end: 'bottom 40%', scrub: 0.6 } });
      gsap.to(se, { b: 1, ease: 'none', onUpdate: tell, scrollTrigger: { trigger: '.urge-side', start: 'top 95%', endTrigger: '.dusk-land', end: 'bottom 90%', scrub: 0.6 } });
      return function () {
        $$('.tour .card-slot').forEach(function (s) { s.classList.remove('is-waiting'); }); /* #150 */
        ScrollTrigger.removeEventListener('refresh', fit);
        gsap.ticker.remove(flush); story.glide = false; story.stay = false;
        gust.stop(); gust.set(1); story.set(1, 1);
      };
    }

    /* wide screens: one pinned scene. The cards travel sideways while the sun crosses the sky left to right and the
       light warms; it goes down on the right as the cards end. Then the tour slides up and away as golden hour
       rises and the wind blows through one urge before the page moves on to dusk. Everything is placed by one
       render(px) from the pinned scroll distance, so there is a single source of truth and nothing double-animates. */
    var sun = $('.sky-sun'), body = $('.sky-body'), gold = $('.aft-gold'), dusk = $('.aft-dusk'), tint = $('.sky-gold');
    /* where the heading lies on the moon its letters turn dark: a box over the heading (above the tour) holds the moon's
       paper, clipped to the moon's outline, and on it a copy of the heading in dark ink, all kept in line every frame */
    /* every tour heading has one: the section's title and each card's heading. Only the ones crossing the moon draw */
    var inks = [$('#tour-title')].concat($$('.tour-copy h3')).concat($$('.tour-copy p')).map(function (h, i) { /* (#146) and the cards' words */
      var box = $('.sky-ink[data-ink="' + i + '"]');
      return box ? { h: h, box: box, disc: $('.ink-disc', box), ink: $('.moon-h2', box), on: true } : null;
    }).filter(Boolean);
    function inkFit() {
      inks.forEach(function (k) {
        var cs = getComputedStyle(k.h);
        k.box.style.width = k.h.offsetWidth + 'px'; k.box.style.height = k.h.offsetHeight + 'px';
        k.ink.style.width = k.h.offsetWidth + 'px';
        k.ink.style.fontFamily = cs.fontFamily; k.ink.style.fontSize = cs.fontSize; k.ink.style.lineHeight = cs.lineHeight;
        k.ink.style.letterSpacing = cs.letterSpacing; k.ink.style.fontWeight = cs.fontWeight;
      });
    }
    /* how visible the heading itself is: its own fade, its card's and the tour's */
    function seen(el) {
      var o = 1;
      for (; el && el !== wrap && o > 0; el = el.parentElement) { var cs = getComputedStyle(el); o *= cs.visibility === 'hidden' ? 0 : +cs.opacity; }
      return o;
    }
    function inkAt() {
      if (!inks.length || root.getAttribute('data-theme') !== 'dark') return;
      var w = wrap.getBoundingClientRect(), b = sun.getBoundingClientRect(), so = sun.style.visibility === 'hidden' ? 0 : +(sun.style.opacity || 1);
      var warm = tint ? tint.style.opacity || '0' : '0'; /* the disc warms late in the afternoon (.sky-gold); the ink's paper does too */
      for (var i = 0; i < inks.length; i++) {
        var k = inks[i], a = k.h.getBoundingClientRect();
        var hit = so > 0 && a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom;
        var o = hit ? so * seen(k.h) : 0;
        if (!o) { if (k.on) { k.box.style.opacity = '0'; k.on = false; } continue; }
        k.on = true;
        k.box.style.transform = 'translate3d(' + f1(a.left - w.left) + 'px,' + f1(a.top - w.top) + 'px,0)';
        k.disc.style.width = k.disc.style.height = f1(b.width) + 'px';
        k.disc.style.transform = 'translate3d(' + f1(b.left - a.left) + 'px,' + f1(b.top - a.top) + 'px,0)';
        k.ink.style.transform = 'translate3d(' + f1(a.left - b.left) + 'px,' + f1(a.top - b.top) + 'px,0)';
        k.disc.style.setProperty('--warm', warm);
        k.box.style.opacity = o.toFixed(3);
      }
    }
    wrap.classList.add('is-scene');

    var W = 0, H = 0, T = 0, HAND = 0, HOLD = 0, SET = 0, total = 1, sunPx = 120, geo = [], active = false, moon = { x: 0, y: 0, k: 1 }, DH = 200;
    /* the moon's way: a cubic by length (120 steps), so equal scroll moves it an equal distance */
    var way = null;
    function moonPath(C) {
      var pts = [], len = [0];
      for (var i = 0; i <= 120; i++) {
        var u = i / 120, v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
        pts.push({ x: a * C[0].x + b * C[1].x + c * C[2].x + d * C[3].x, y: a * C[0].y + b * C[1].y + c * C[2].y + d * C[3].y });
        if (i) len.push(len[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
      }
      way = { pts: pts, len: len, total: len[120] };
    }
    function moonAt(s) {
      var L = s * way.total, i = 1;
      while (i < 120 && way.len[i] < L) i++;
      var a = way.len[i - 1], k = way.len[i] > a ? (L - a) / (way.len[i] - a) : 0, p = way.pts[i - 1], q = way.pts[i];
      return { x: p.x + (q.x - p.x) * k, y: p.y + (q.y - p.y) * k };
    }
    /* an even pace, then a soft landing: over the last 40% of the scroll it slows to a stop (a cosine, so the slowing
       itself starts gently too). a is the pace that makes the whole way come out at exactly 1 */
    function glide(g) {
      var g1 = 0.6, a = 2 / (1 + g1), r = 1 - g1;
      if (g <= g1) return a * g;
      var d = g - g1;
      return Math.min(1, a * g1 + a * d / 2 + a * r / (2 * Math.PI) * Math.sin(Math.PI * d / r));
    }
    var HAZE = [0.18, 0.42, 0.7];
    var haze = lite ? [] : HAZE.map(function (k, i) {
      var h = document.createElement('div');
      h.className = 'haze'; h.setAttribute('aria-hidden', 'true');
      h.style.cssText = 'position:absolute;z-index:0;pointer-events:none;border-radius:50%;width:' + [70, 52, 90][i] + 'vw;height:' + [26, 18, 34][i] + 'vh;top:' + [14, 52, 74][i] + '%;left:' + [10, 60, 30][i] + 'vw;' +
        'background:radial-gradient(closest-side, rgb(255 255 255 / 0.5), transparent)';
      tourSec.insertBefore(h, track);
      return h;
    });

    var moved = [track, tourSec, br, ug];
    function measure() {
      var saved = moved.map(function (el) { return el.style.transform; });
      moved.forEach(function (el) { el.style.transform = 'none'; });
      W = innerWidth; H = vh();
      T = Math.max(0, track.scrollWidth - W);
      HAND = H * 1.1; HOLD = H * 2.4; SET = H * 0.9; total = T + HAND + HOLD + SET;
      geo = items.map(function (it, i) { return { left: it.offsetLeft, w: it.offsetWidth, v: $('.card-slot', it), cp: $('.tour-copy', it), on: geo[i] ? geo[i].on : false }; });
      sunPx = Math.min(176, Math.max(96, W * 0.11)) * 1.1;
      /* the sun's afternoon is one arc over the tour, left to right: up from the left, highest in the middle, and
         down on the right, the side the moon comes down on at night */

      sun.style.setProperty('--disc', f1(sunPx) + 'px');
      /* where the moon sits, for the hand-over: the afternoon's disc comes down onto it and grows to its size */
      var wr = wrap.getBoundingClientRect(), mb = mtBody.getBoundingClientRect();
      moon = { x: mb.left - wr.left + mb.width / 2, y: mb.top - wr.top + mb.height / 2, k: mb.width / sunPx };
      DH = $('.dusk-land').offsetHeight;
      var x0 = W * 0.06, dx = moon.x - x0;
      moonPath([{ x: x0, y: H * 0.46 }, { x: x0 + dx * 0.25, y: -H * 0.05 }, { x: x0 + dx * 0.55, y: H * 0.1 }, { x: moon.x, y: moon.y }]);
      moved.forEach(function (el, i) { el.style.transform = saved[i]; });
      inkFit();
      story.measure();
    }

    /* a card swings in from the right, faces you in the middle and swings away on the left; its words drift slower */
    function swing(g, i, x) {
      var left = g.left + x, u = (W - left) / (W + g.w), k, ry, rz, z;
      if (u <= 0.5) { k = 1 - Math.pow(1 - clamp01(u / 0.5), 2); ry = -38 * (1 - k); rz = -3 * (1 - k); z = -180 * (1 - k); }
      else { k = Math.pow(clamp01((u - 0.5) / 0.5), 2); ry = 32 * k; rz = 3 * k; z = -180 * k; }
      g.v.style.transform = 'perspective(1100px) translate3d(0,0,' + f1(z) + 'px) rotateY(' + f1(ry) + 'deg) rotateZ(' + f1(rz) + 'deg)';
      g.cp.style.transform = 'translate3d(' + f1(160 - 240 * clamp01(u)) + 'px,0,0)';
      var on = left < W * 0.7;
      if (on !== g.on) { g.on = on; if (on) intros[i].play(); else intros[i].reverse(); }
    }

    function render(px) {
      var t = T ? clamp01(px / T) : 1, h = clamp01((px - T) / HAND), w = clamp01((px - T - HAND) / HOLD), s = clamp01((px - T - HAND - HOLD) / SET);
      var eh = sineIO(h), x = -T * t;
      track.style.transform = 'translate3d(' + f1(x) + 'px,0,0)';
      /* the hand-over to the urge is a crossfade, not a slide: the tour lifts a little and fades while the land and
         sea rise and the sky goes from golden hour to dusk; then the urge's words fade in */
      /* (round 3) the camera follows the moon down to the right: the tour slides up and to the left and fades late,
         the urge's words and moon come in from the lower right; the land and sea (the whole width) only rise */
      var fo = sineIO(clamp01((eh - 0.3) / 0.6)), fi = sineIO(clamp01((eh - 0.3) / 0.7));
      tourSec.style.transform = 'translate3d(' + f1(-W * 0.55 * eh) + 'px,' + f1(-H * 0.8 * eh) + 'px,0)';
      tourSec.style.opacity = (1 - fo).toFixed(3);
      tourSec.style.visibility = fo >= 1 ? 'hidden' : '';
      ug.style.transform = eh >= 1 ? '' : 'translate3d(' + f1(W * 0.55 * (1 - eh)) + 'px,' + f1(H * 0.8 * (1 - eh)) + 'px,0)';
      copy.style.opacity = fi.toFixed(3);
      copy.style.visibility = fi <= 0 ? 'hidden' : '';
      mtWord.style.opacity = fi.toFixed(3);
      gold.style.opacity = t.toFixed(3);
      dusk.style.opacity = eh.toFixed(3);
      for (var i = 0; i < haze.length; i++) haze[i].style.transform = 'translate3d(' + f1(x * HAZE[i]) + 'px,0,0)';
      for (var j = 0; j < geo.length; j++) swing(geo[j], j, x);

      /* 6% to 94% of the width while the cards go by; then, as golden hour comes up, it eases into the evening sky on
         the right and stays there: the same disc the whole way, so nothing pops in at the seam. It warms as it gets low */
      /* (round 3) one smooth curve the whole way (moonPath), travelled at an even pace through the cards and
         gliding to a stop as it lands on the timer's place (glide), growing to its size as the urge comes in */
      var gm = T + HAND > 0 ? clamp01(px / (T + HAND)) : 1, gu = glide(gm), gh = glide(T / (T + HAND || 1)), P = moonAt(gu);
      /* it grows while it comes down and settles, not after it has stopped */
      var sx = P.x, sy = P.y, sk = 1 + (moon.k - 1) * sineIO(clamp01((gu - gh) / (1 - gh || 1)));
      sun.style.transform = 'translate3d(' + f1(sx) + 'px,' + f1(sy) + 'px,0) scale(' + sk.toFixed(4) + ')';
      /* it brings the countdown and the breath with it, and once it's there the moon takes over (they look the same) */
      moonW = eh;
      skyTime.style.opacity = clamp01((eh - 0.55) / 0.45).toFixed(3);
      var here = eh >= 0.999;
      sun.style.visibility = here ? 'hidden' : '';
      mtBody.style.visibility = here ? '' : 'hidden';
      inkAt();
      if (tint) tint.style.opacity = clamp01((t - 0.6) / 0.4).toFixed(3);
      /* the far ridges (in their own units) and the two waters rise from below the frame, nearest last */
      for (var g = 0; g < dg.length; g++) dg[g].style.transform = 'translateY(' + f1((g < 2 ? 480 + g * 60 : DH * (1.25 + (g - 2) * 0.25)) * (1 - eh)) + 'px)';
      /* then one urge passes (Story) */
      var q = clamp01((w - 0.06) / 0.88);
      story.set(0.4 * eh + 0.6 * q, q); /* (#146) the clouds come in while the moon lands, then stay */
      gust.set(q);
      if (active && h > 0.5 && s < 1) gust.start(); else gust.stop();
    }

    var state = { p: 0 };
    story.stay = true; /* (#146) */
    ScrollTrigger.addEventListener('refreshInit', measure);
    measure(); render(0);
    /* held for the whole afternoon; measure() runs first on a refresh (it was added first), so the track gets the new total */
    var held = hold(wrap, function () { return total; });

    /* the sun shows itself once the scene is mostly in view */
    gsap.fromTo(sun, { opacity: 0 }, { opacity: 1, ease: 'none', scrollTrigger: { trigger: held.trigger, start: 'top 45%', end: 'top 5%', scrub: true } });

    gsap.to(state, {
      p: 1, ease: 'none',
      onUpdate: function () { render(state.p * total); },
      scrollTrigger: {
        trigger: held.trigger, start: held.start, end: held.end, scrub: 0.8,
        onRefresh: function () { measure(); render(state.p * total); },
        onToggle: function (st) { active = st.isActive; render(state.p * total); }
      }
    });

    return function () {
      held.undo();
      ScrollTrigger.removeEventListener('refreshInit', measure);
      wrap.classList.remove('is-scene');
      haze.forEach(function (el) { el.remove(); });
      [track, tourSec, br, ug, sun, body, gold, dusk, tint, copy, mtWord, skyTime].forEach(function (el) { if (el) { el.style.transform = ''; el.style.opacity = ''; el.style.visibility = ''; } });
      mtBody.style.visibility = ''; moonW = 0; if (body) body.style.scale = '';
      story.stay = false; story.set(1, 1);
      dg.forEach(function (el) { el.style.transform = ''; });
      geo.forEach(function (g) { g.v.style.transform = ''; g.cp.style.transform = ''; });
      gust.stop(); gust.set(1);
    };
  }

  /* ---------- Late night: the App lock ---------- */

  /* the App lock card slides up out of the dark and settles at its tilt, then its switch turns on (and off again if
     you scroll back above it). Without motion it simply shows, switched on */
  function privacy() {
    var card = $('.lock-card'), sw = $('.lc-switch');
    gsap.from(card, { y: 80, rotate: matchMedia('(min-width: 880px) and (min-height: 560px)').matches ? 4 : 0, autoAlpha: 0, ease: 'power2.out', /* #150: straight on phones */ scrollTrigger: { trigger: '.slip-stage', start: 'top 85%', end: 'center 60%', scrub: 0.6 } });
    sw.classList.remove('is-on');
    var on = ScrollTrigger.create({ trigger: card, start: 'top 62%', onEnter: function () { sw.classList.add('is-on'); }, onLeaveBack: function () { sw.classList.remove('is-on'); } });
    gsap.fromTo('.stars-dusk', { opacity: 0 }, { opacity: 1, ease: 'none', scrollTrigger: { trigger: '.nightfall', start: 'top 80%', end: 'bottom 60%', scrub: true } });
    return function () { on.kill(); sw.classList.add('is-on'); };
  }

  /* ---------- Night: one of five thousand, and growing ---------- */

  function night(c) {
    var sec = $('.night'), countEl = $('.count-n'), plus = $('.count-plus'), state = { n: 1 };
    var pinIt = vh() >= 680;
    /* the sky draws up to LIT lights while the count runs from you to five thousand */
    function setN() { sky.n = state.n; countEl.textContent = Math.min(COUNT, Math.round(1 + (state.n - 1) * (COUNT - 1) / (LIT - 1))).toLocaleString('en-US'); }
    /* the first few arrive one by one, the middle floods, the end settles on 5,000 */
    var flood = function (p) { return Math.pow(sineIO(p), 1.8); };

    sky.n = 1; sky.boost = 0; sky.zoom = 1.45; setN();
    var held = pinIt ? hold(sec, function () { return vh() * (c.wide ? 3.4 : 2.2); }) : null;
    /* you and the count come up with the night itself, so the sky is never empty on the way in */
    var arrive = gsap.timeline({ scrollTrigger: { trigger: held ? held.trigger : sec, start: 'top 85%', end: 'top 25%', scrub: 0.6 } })
      .from('.you', { autoAlpha: 0, scale: 0.3, duration: 0.5, ease: 'power2.out' })
      .from('.count', { autoAlpha: 0, y: 24, duration: 0.5, ease: 'power2.out' }, '<0.2');
    var tl = gsap.timeline({
      scrollTrigger: held
        ? { trigger: held.trigger, start: held.start, end: held.end, scrub: 0.8 }
        : { trigger: sec, start: 'top 45%', end: 'bottom bottom', scrub: 0.8 }
    });
    tl.set(plus, { autoAlpha: 0 }, 0)
      /* the camera pulls back while they arrive, so the sky widens around you; the count runs the whole way, so
         it never sits still on 5,000 */
      .to(sky, { zoom: 1, duration: 5.6, ease: 'power1.inOut' }, 0.1)
      .to(state, { n: LIT, duration: 5.6, ease: flood, onUpdate: setN }, '<')
      .to(sky, { boost: 1, duration: 0.25, ease: 'power2.out' })
      .fromTo(plus, { autoAlpha: 0, scale: 0.3, x: -12 }, { autoAlpha: 1, scale: 1, x: 0, duration: 0.45, ease: 'back.out(1.4)' }, '<')
      .to(state, { n: TOTAL, duration: 0.9, ease: 'power1.out', onUpdate: setN }, '<')
      .to(sky, { boost: 0, duration: 0.8, ease: 'power2.inOut' }, '<0.25')
      .from('.alone', { autoAlpha: 0, y: 20, duration: 0.6, ease: 'power2.out' }, '-=0.6')
      .to({}, { duration: 0.6 });

    /* draw only while the night is on screen, including the pinned stretch */
    var live = ScrollTrigger.create({
      start: function () { return tl.scrollTrigger.start - innerHeight; },
      end: function () { return tl.scrollTrigger.end + sec.offsetHeight; },
      onToggle: function (st) { if (st.isActive) sky.start(); else sky.stop(); },
      onRefresh: function () { sky.resize(); }
    });
    sky.resize();

    /* tap or click anywhere in the sky: a soft wave goes out and the lights it reaches answer */
    var onTap = function (e) { var r = sky.canvas.getBoundingClientRect(); sky.tap(e.clientX - r.left, e.clientY - r.top); };
    sec.addEventListener('click', onTap);
    return function () { sec.removeEventListener('click', onTap); live.kill(); arrive.kill(); sky.stop(); if (held) held.undo(); countEl.textContent = COUNT.toLocaleString('en-US'); sky.zoom = 1; };
  }

  /* ---------- The ending: back in the valley ---------- */

  /* the night sky carries straight on; the hills rise into it nearest last, and the last words settle above them */
  function ending() {
    var rise = { trigger: '.ending', start: 'top bottom', end: 'bottom bottom', scrub: 0.6 };
    gsap.from('.eg', { yPercent: function (i) { return (30 + i * 34) / 4; }, ease: 'none', scrollTrigger: rise }); /* each hill is its own SVG (#143): 400 viewBox units = 100% */
    gsap.from('.ending-copy > *', { y: 36, autoAlpha: 0, ease: 'power2.out', stagger: 0.12, scrollTrigger: { trigger: '.ending', start: 'top 75%', end: 'top 15%', scrub: 0.6 } });
    /* the moon comes down on the right, the side the sun set on, once the valley is in view. It runs on time, not
       scroll: tied to the scroll it would still drift up the screen as the page moves */
    gsap.fromTo('.ending-moon', { x: 70, y: -170, autoAlpha: 0 }, {
      x: 0, y: 0, autoAlpha: 1, duration: 2.8, ease: 'power2.out',
      scrollTrigger: { trigger: '.ending', start: 'top 45%', toggleActions: 'play none none reverse' }
    });
    return null;
  }

  /* ---------- Golden hour: the moon breathes (round 2, 1 Dec) ---------- */

  /* The moon is Ride the wave's circle now. As the app draws it (RideTheWaveSheet, waveClock): it grows for 4 s as you
     breathe in and shrinks for 6 s as you breathe out, between 0.82 and 1, the words under it follow, and the countdown
     runs a 5-minute ride in real time (#146; it no longer follows the scroll). On wide screens the afternoon's own disc carries the same breath while it
     comes down into the moon's place (moonW, 0..1, set by the scene). Runs only while it's on screen; with reduced
     motion the moon rests and only the words change */
  function ride() {
    var box = $('.moon-timer');
    if (!box) return;
    var disc = $('.mt-disc', box), times = $$('.ride-time'), word = $('.mt-word', box), body = $('.sky-body');
    var calm = matchMedia('(prefers-reduced-motion: reduce)').matches, t0 = performance.now(), raf = 0, said = '', shown = '', lastK = 1;
    /* (#146, the user) the countdown is its own clock, not the scroll: a 5-minute ride, as the app runs it. It starts
       at 5:00 the first time the moon is on screen and keeps real time; at 0:00 the moon comes to rest on "You rode
       the wave" for a few seconds, then a new ride starts */
    var RIDE = 300, REST = 8000, start = 0;
    function frame(now) {
      if (!start) start = now;
      var r = now - start, cyc = RIDE * 1000 + REST, n = Math.floor(r / cyc); r -= n * cyc;
      var done = r >= RIDE * 1000, left = done ? 0 : RIDE - Math.floor(r / 1000);
      var b = r % 10000, p = b < 4000 ? b / 4000 : 1 - (b - 4000) / 6000;
      if (!calm) {
        var s = 0.82 + 0.18 * (1 - Math.cos(Math.PI * p)) / 2;
        /* the breath settles over the last 4 s, so the moon is at rest when the ride ends, and eases back in after */
        var still = sineIO(clamp01((r - (RIDE * 1000 - 4000)) / 4000));
        if (n > 0 && r < 1500) still = Math.max(still, 1 - sineIO(r / 1500));
        s += (1 - s) * still;
        disc.style.scale = s.toFixed(4);
        var k = 1 + (s - 1) * moonW;
        if (body && Math.abs(k - lastK) > 0.0005) { body.style.scale = k.toFixed(4); lastK = k; }
      }
      var w = done ? 'You rode the wave' : b < 4000 ? 'Breathe in' : 'Breathe out';
      if (w !== said) word.textContent = said = w;
      var t = Math.floor(left / 60) + ':' + ('0' + (left % 60)).slice(-2);
      if (t !== shown) { shown = t; times.forEach(function (el) { el.textContent = t; }); }
      raf = requestAnimationFrame(frame);
    }
    if (!('IntersectionObserver' in window)) { raf = requestAnimationFrame(frame); return; }
    new IntersectionObserver(function (es) {
      if (es[0].isIntersecting) { if (!raf) raf = requestAnimationFrame(frame); }
      else if (raf) { cancelAnimationFrame(raf); raf = 0; }
    }).observe(box);
  }
  /* ---------- Golden hour: one urge, told as weather ---------- */

  /* a (the clouds) and b (the light and the sea) each run 0..1 through one urge. As it builds, three paper clouds
     drift in along the top and the light dims a little; the paper sea heaves in low swells that roll in from the right
     and the boat rides them, rocking; then the sea settles, the clouds drift back out, dusk comes down and the first
     stars come out. On wide screens both follow the held scene; on phones the clouds follow the words and the rest
     follows the water. (1, 1) is the calm end, which is also the page with reduced motion and, in CSS, without the
     script. Nothing crosses the words or the moon. */
  function Story() {
    var br = $('.urge');
    var storm = $('.us-storm'), night = $('.us-night'), stars = $('.us-stars'), nightFill = $$('.pd-night');
    var clouds = $$('.cloud').map(function (el) { return { el: el, side: el.getAttribute('data-from') === 'left' ? -1 : 1, k: +(el.getAttribute('data-k') || 1) }; });
    var seas = $$('.sea'), swell = $('.swell'), swF = $('.sw-f'), swS = $('.sw-sh'), swC = $('.sw-co'), boat = $('.boat');
    var W = 0, SH = 0, DH = 0, base = 0, bx = 0, a = 1, b = 1;
    var self = this, cloudKey = '', lastD = null; /* (#146) */
    this.glide = false;
    this.stay = false; /* (#146) */
    /* clouds come in as the urge builds and leave a little sooner than it fades */
    function cloudy(x) {
      if (self.stay) return x <= 0 ? 0 : x < 0.4 ? sineIO(x / 0.4) : 1; /* (#146) once in, they stay */
      return x <= 0 || x >= 1 ? 0 : x < 0.4 ? sineIO(x / 0.4) : 1 - sineIO(clamp01((x - 0.46) / 0.36));
    }
    /* the swells: a long, low train with rounded troughs and softer crests, rolling right to left as you scroll */
    var A = 0, L = 300, ph = 0;
    function hAt(x) { var u = (1 + Math.cos(2 * Math.PI * (x + ph) / L)) / 2; return A * Math.pow(u, 1.5); }
    function draw() {
      if (!br || !storm) return;
      var c = cloudy(a), V = urgeAt(b), n = sineIO(clamp01((b - 0.55) / 0.42)), st = sineIO(clamp01((b - 0.68) / 0.32));
      storm.style.opacity = (V * 0.7).toFixed(3);
      night.style.opacity = n.toFixed(3);
      stars.style.opacity = st.toFixed(3);
      for (var j = 0; j < nightFill.length; j++) nightFill[j].style.opacity = n.toFixed(3);
      if (self.glide) {
        /* (#146) phones: in or out, and the CSS transition carries them there */
        var on = c > 0.35, key = (on ? 'in' : 'out') + W;
        if (key !== cloudKey) {
          cloudKey = key;
          for (var g = 0; g < clouds.length; g++) {
            var G = clouds[g];
            G.el.classList.add('is-glide');
            G.el.style.opacity = on ? '1' : '0';
            G.el.style.transform = 'translate3d(' + (on ? 0 : f1(G.side * (W * 0.35 + 140) * G.k)) + 'px,0,0)';
          }
        }
      } else {
        if (cloudKey) { cloudKey = ''; clouds.forEach(function (G) { G.el.classList.remove('is-glide'); }); }
        for (var i = 0; i < clouds.length; i++) {
          var C = clouds[i], x = C.side * ((1 - c) * (W * 0.35 + 140) * C.k + (self.stay ? 0 : a * 30));
          C.el.style.opacity = Math.min(1, c * 1.6).toFixed(3);
          C.el.style.transform = 'translate3d(' + f1(x) + 'px,0,0)';
        }
      }
      if (!W || !swF) return;
      /* the whole sea lifts a touch at the peak, and the swells grow and roll under the boat */
      A = DH * (W < 600 ? 0.13 : 0.15) * V;
      L = Math.max(220, W * (W < 600 ? 0.62 : 0.3));
      /* (#146) the swells roll on their own (rollSwell); the scroll only sets how high they are */
      var rise = -V * DH * 0.05;
      for (var k = 0; k < seas.length; k++) seas[k].style.translate = '0 ' + f1(rise) + 'px';
      swell.style.opacity = clamp01(A / 4).toFixed(3);
      drawSwell(performance.now());
      if (A > 0.3 && !rollRaf) rollRaf = requestAnimationFrame(rollSwell);
    }
    /* (#146) one wave length every ~6 s, right to left, only while they're up */
    var rollRaf = 0;
    function rollSwell(now) { rollRaf = 0; if (!(A > 0.3)) return; drawSwell(now); rollRaf = requestAnimationFrame(rollSwell); }
    function drawSwell(now) {
      ph = (now / 6000) * L;
      var d = '';
      if (A > 0.3) {
        d = 'M-12 ' + f1(SH);
        for (var px = -12; px <= W + 12; px += 8) d += 'L' + px + ' ' + f1(base - hAt(px));
        d += 'L' + (W + 12) + ' ' + f1(SH) + 'Z';
      }
      if (d !== lastD) { lastD = d; swF.setAttribute('d', d); swS.setAttribute('d', d); swC.setAttribute('d', d); }
      var lift = hAt(bx), ang = -Math.atan((hAt(bx + 3) - hAt(bx - 3)) / 6) * 57.3 * 0.8;
      ang = Math.max(-14, Math.min(14, ang));
      boat.style.transform = lift > 0.05 ? 'translate3d(0,' + f1(-lift) + 'px,0) rotate(' + f1(ang) + 'deg)' : '';
    }
    this.measure = function () {
      if (!br || !swell) return;
      var back = swell.parentNode;
      W = back.offsetWidth; SH = back.offsetHeight; DH = $('.dusk-land').offsetHeight;
      base = DH * 0.233 + 6; /* just under the back water's surface, so the flat sea between the swells doesn't show */
      swell.setAttribute('viewBox', '0 0 ' + W + ' ' + Math.max(1, SH));
      bx = boat.offsetLeft + boat.offsetWidth / 2;
      draw();
    };
    this.set = function (clouds, sea) { a = clamp01(clouds); b = clamp01(sea); draw(); };
  }

  /* The night canvas: background stars plus lights that spread out from your star in order of distance. Magnitudes
     follow the film: a few bright, some mid, the rest pinpricks, with only a soft glow on the bright ones. Behind the
     words the sky stays clear, only faint pinpricks, so the text reads. Toward the bottom edge everything thins out
     to nothing, so no glow is cut off where the ending's sky takes over. zoom > 1 pushes everything outward from the
     star (the camera closer). Each frame is timed; if the sky keeps missing its budget it draws two lights in five
     at 1x resolution from then on. */
  function Lights(canvas, anchor, count) {
    var self = this, ctx = canvas.getContext('2d'), W = 0, H = 0, dpr = 1, raf = 0, frames = 0, slow = 0;
    var R = rnd(17), stars = [], lights = [], waves = [], zone = { cx: -1e4, cy: -1e4, rx: 1, ry: 1 };
    var REACH = 300, SPEED = 130, coarse = matchMedia('(pointer: coarse)').matches;
    for (var s = 0; s < 340; s++) stars.push({ x: R(), y: R(), r: 0.3 + R() * 0.9, a: 0.25 + R() * 0.55, ph: R() * 6.28, tw: 0.4 + R() * 1.4 });
    for (var k = 0; k < count - 1; k++) {
      var q = R(), m = R();
      lights.push({
        ang: R() * 6.2832, d: 0.035 + 1.05 * Math.sqrt(R()),
        col: q < 0.68 ? '#FFF1DA' : q < 0.9 ? '#B4E2BE' : '#FFD9A0', spr: q < 0.68 ? 0 : q < 0.9 ? 1 : 2,
        mag: m < 0.035 ? 2 : m < 0.2 ? 1 : 0, ph: R() * 6.28, tw: 0.5 + R() * 1.6, jx: R() - 0.5, jy: R() - 0.5
      });
    }
    lights.sort(function (a, b) { return a.d - b.d; });
    var sprites = ['#FFF1DA', '#B4E2BE', '#FFD9A0'].map(function (c) {
      var cv = document.createElement('canvas'); cv.width = cv.height = 64;
      var g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, c); gr.addColorStop(0.2, c + '70'); gr.addColorStop(1, c + '00');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return cv;
    });

    this.canvas = canvas; this.n = count; this.boost = 0; this.still = false; this.zoom = 1; this.lite = lite;

    this.resize = function () {
      dpr = Math.min(self.lite || coarse ? 1 : 1.5, window.devicePixelRatio || 1);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      /* the clear patch: an oval around the count and "You're not alone" */
      var c = canvas.getBoundingClientRect(), a = $('.count-num').getBoundingClientRect(), b = $('.alone').getBoundingClientRect();
      zone = { cx: (a.left + a.right) / 2 - c.left, cy: (a.top + b.bottom) / 2 - c.top, rx: Math.max(a.width, b.width) / 2 + 80, ry: (b.bottom - a.top) / 2 + 60 };
    };
    function clearAt(x, y) {
      var zx = (x - zone.cx) / zone.rx, zy = (y - zone.cy) / zone.ry, d = zx * zx + zy * zy;
      return d > 1.6 ? 1 : clamp01((Math.sqrt(d) - 0.7) / 0.55);
    }
    /* 1 over most of the sky, falling to 0 at the bottom edge */
    function edgeAt(y) { return clamp01((H - y) / (H * 0.24)); }
    this.tap = function (x, y) {
      if (self.still || !raf) return;
      waves.push({ x: x, y: y, t0: performance.now() / 1000 });
      if (waves.length > 3) waves.shift();
    };

    this.draw = function (t) {
      if (!W) return;
      var t0 = performance.now(), c = canvas.getBoundingClientRect(), a = anchor.getBoundingClientRect();
      var ox = a.left + a.width / 2 - c.left, oy = a.top + a.height / 2 - c.top, z = self.zoom, sz = 1 + (z - 1) * 0.25;
      var rx = Math.max(W * 0.62, 320) * z, ry = Math.max(H * 0.95, 420) * z, n = self.n, b = self.boost, lt = self.lite;
      for (var w = waves.length - 1; w >= 0; w--) if (t - waves[w].t0 > REACH / SPEED + 1.4) waves.splice(w, 1);
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#FFFFFF';
      for (var i = 0; i < stars.length; i++) {
        var st = stars[i], px = W / 2 + (st.x - 0.5) * W * sz, py = H / 2 + (st.y - 0.5) * H * sz;
        ctx.globalAlpha = st.a * (self.still ? 0.8 : 0.65 + 0.35 * Math.sin(t * st.tw + st.ph)) * (0.3 + 0.7 * clearAt(px, py)) * edgeAt(py);
        ctx.fillRect(px, py, st.r * 1.6, st.r * 1.6);
      }
      for (var j = 0; j < lights.length && j < n; j++) {
        if (lt && j % 5 > 1) continue;
        var L = lights[j], arrive = clamp01((n - j) / 14), drift = self.still ? 0 : t;
        var x = ox + Math.cos(L.ang) * L.d * rx + L.jx * 16 + Math.sin(drift * 0.23 + L.ph) * 4;
        var y = oy + Math.sin(L.ang) * L.d * ry + L.jy * 16 + Math.cos(drift * 0.19 + L.ph * 1.3) * 3;
        if (x < -20 || x > W + 20 || y < -20 || y > H + 20) continue;
        var clear = clearAt(x, y), edge = edgeAt(y), f = 0;
        if (edge <= 0) continue;
        for (var v = 0; v < waves.length; v++) {
          var wv = waves[v], dx = x - wv.x, dy = y - wv.y, dd = Math.sqrt(dx * dx + dy * dy);
          if (dd < REACH) { var u = (t - wv.t0 - 0.05 - dd / SPEED) / 1.1; if (u > 0 && u < 1) f = Math.max(f, Math.sin(Math.PI * u) * (1 - 0.5 * dd / REACH)); }
        }
        var tw = self.still ? 0.85 : 0.7 + 0.3 * Math.sin(t * L.tw + L.ph);
        var la = arrive * tw * (0.12 + 0.88 * clear) * edge * (1 + b * 0.8) * (1 + f * 2.2);
        var mag = clear < 0.6 || edge < 0.5 ? 0 : L.mag;
        if (f > 0.3 && mag === 0 && clear > 0.3 && edge > 0.5) mag = 1;
        if (mag === 2) {
          ctx.globalAlpha = Math.min(1, la * 0.45); ctx.drawImage(sprites[L.spr], x - 11, y - 11, 22, 22);
          ctx.globalAlpha = Math.min(1, la * 0.9); ctx.fillStyle = L.col; ctx.beginPath(); ctx.arc(x, y, 1.8, 0, 6.2832); ctx.fill();
        } else if (mag === 1 && !lt) {
          ctx.globalAlpha = Math.min(1, la * 0.35); ctx.drawImage(sprites[L.spr], x - 6, y - 6, 12, 12);
          ctx.globalAlpha = Math.min(1, la * 0.9); ctx.fillStyle = L.col; ctx.beginPath(); ctx.arc(x, y, 1.2, 0, 6.2832); ctx.fill();
        } else {
          ctx.globalAlpha = Math.min(1, la * 0.8); ctx.fillStyle = L.col; ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
        }
      }
      /* the wave itself: a press where you tapped, then a faint ring travelling out */
      ctx.lineWidth = 1.5;
      for (var p = 0; p < waves.length; p++) {
        var wa = waves[p], age = t - wa.t0, r = Math.max(0, (age - 0.05) * SPEED);
        if (r < REACH) { ctx.globalAlpha = 0.3 * (1 - r / REACH); ctx.strokeStyle = '#C8ECCE'; ctx.beginPath(); ctx.arc(wa.x, wa.y, r, 0, 6.2832); ctx.stroke(); }
        if (age < 0.7) { ctx.globalAlpha = 0.7 * Math.sin(Math.PI * age / 0.7); ctx.strokeStyle = '#EEF3EA'; ctx.beginPath(); ctx.arc(wa.x, wa.y, 12 + 6 * Math.min(1, age / 0.35), 0, 6.2832); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
      if (!lt && !self.still) {
        frames++; if (performance.now() - t0 > 9) slow++;
        if (frames >= 45) { if (slow > 22) { self.lite = true; root.classList.add('lite'); self.resize(); } frames = slow = 0; }
      }
    };

    function tick() { self.draw(performance.now() / 1000); raf = requestAnimationFrame(tick); }
    this.start = function () { if (!raf && !self.still) { self.resize(); raf = requestAnimationFrame(tick); } };
    this.stop = function () { if (raf) cancelAnimationFrame(raf); raf = 0; };
  }
})();

/* Speed (#143): the sea, the boat and the "you" star move on endless CSS animations, and while any of them runs the
   browser re-styles the page every frame, wherever you are. Each part pauses while it is off screen, and carries on
   from the same spot when it comes back. */
(function () {
  if (!('IntersectionObserver' in window)) return;
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { e.target.classList.toggle('is-away', !e.isIntersecting); });
  }, { rootMargin: '25% 0px 25% 0px' });
  Array.prototype.forEach.call(document.querySelectorAll('.dusk-land, .you'), function (el) {
    el.classList.add('is-away'); /* until the first report: nothing moves before it is needed */
    io.observe(el);
  });
})();

/* Speed (#143, round 2): the water strips are drawn 2,600 px plus one wave wide, for the widest screens. Each keeps
   only what this screen can show, the sea's width plus the one wave it slides by, so a phone draws about a third.
   The strips are 1:1 across and the waves repeat every wave length, so what shows is the same. */
(function () {
  var strips = Array.prototype.slice.call(document.querySelectorAll('.sea-l'));
  if (!strips.length) return;
  var full = strips.map(function (s) {
    var vb = (s.getAttribute('viewBox') || '').split(/\s+/).map(Number);
    return { w: vb[2], h: vb[3], p: parseFloat(s.style.getPropertyValue('--p')) || 0 };
  });
  function fit() {
    strips.forEach(function (s, i) {
      var f = full[i];
      if (!f.w || !f.h) return;
      var box = (s.parentNode && s.parentNode.clientWidth) || innerWidth;
      var w = Math.min(f.w, Math.ceil(box + f.p + 8));
      s.style.width = w + 'px';
      s.setAttribute('viewBox', '0 0 ' + w + ' ' + f.h);
    });
  }
  fit();
  var t = 0;
  addEventListener('resize', function () { clearTimeout(t); t = setTimeout(fit, 150); });
})();
