(() => {
  const clips = Array.from(document.querySelectorAll('article video[data-focus-loop]'), video => ({
    video, held: false, scriptedPlays: 0, scriptedPauses: 0
  }));
  if (!clips.length) return;

  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const setLoops = () => { for (const { video } of clips) video.loop = !motion.matches; };
  for (const { video } of clips) {
    video.muted = true;
    video.playsInline = true;
  }
  setLoops();

  const observeMotion = callback => {
    if (motion.addEventListener) motion.addEventListener('change', callback);
    else motion.addListener(callback);
  };
  if (typeof window.IntersectionObserver !== 'function') {
    observeMotion(setLoops);
    return; // Leave playback entirely to the native controls.
  }

  let current = null, preferred = null, manual = null;
  let foreground = document.hasFocus(), frame = 0;

  function select(next) {
    for (const clip of clips) {
      if (clip !== next && !clip.video.paused) {
        clip.scriptedPauses++;
        clip.video.pause();
      }
    }
    if (manual !== next) manual = null;
    if (next === current) return;
    current = next;
    if (!next || next.held || motion.matches || !next.video.paused) return;

    next.video.muted = true;
    const attempt = next.video.play();
    if (!next.video.paused) next.scriptedPlays++; // play() queued a native play event.
    // A denied/interrupted request is not retried on every scroll. Controls still work.
    if (attempt) attempt.catch(() => {});
  }

  function update() {
    if (document.hidden || !foreground) { select(null); return; }
    const { clientWidth: width, clientHeight: height } = document.documentElement;
    let best = null, bestScore = -Infinity;
    for (const clip of clips) {
      const r = clip.video.getBoundingClientRect();
      const w = Math.min(width, r.right) - Math.max(0, r.left);
      const h = Math.min(height, r.bottom) - Math.max(0, r.top);
      if (w <= 0 || h <= 0) {
        clip.held = false; // A later entrance starts a new viewing.
        if (preferred === clip) preferred = null;
        if (manual === clip) manual = null;
        continue;
      }
      // Normalize to the *attainable* visible area, even for clips taller than the screen.
      const coverage = (w / Math.min(width, r.width)) * (h / Math.min(height, r.height));
      if (coverage < (clip === current ? 0.35 : 0.55)) continue;
      const distance = Math.abs((r.top + r.bottom - height) / 2) / Math.max(height, r.height);
      const score = coverage - 0.35 * distance + (clip === current ? 0.08 : 0);
      if (score > bestScore) { best = clip; bestScore = score; }
    }
    select(motion.matches ? manual : (preferred || best));
  }

  function schedule() {
    if (!frame) frame = requestAnimationFrame(() => { frame = 0; update(); });
  }
  const observer = new IntersectionObserver(schedule, { threshold: [0, 0.35, 0.55, 1] });
  for (const clip of clips) {
    const { video } = clip;
    if (document.activeElement === video) preferred = clip;
    video.addEventListener('focus', () => { preferred = clip; schedule(); });
    video.addEventListener('blur', () => {
      if (preferred === clip) preferred = null;
      schedule();
    });
    video.addEventListener('play', () => {
      if (clip.scriptedPlays) { clip.scriptedPlays--; return; }
      if (video.paused) return;
      clip.held = false;
      preferred = manual = clip;
      update(); // A native play command takes priority over the scroll choice.
    });
    video.addEventListener('pause', () => {
      if (clip.scriptedPauses) { clip.scriptedPauses--; return; }
      if (!video.paused) return;
      clip.held = true;
      if (manual === clip) manual = null;
      schedule();
    });
    observer.observe(video);
  }

  observeMotion(() => { setLoops(); update(); });
  window.addEventListener('scroll', schedule, { passive: true, capture: true });
  window.addEventListener('resize', schedule);
  window.addEventListener('blur', () => { foreground = false; select(null); });
  window.addEventListener('focus', () => { foreground = true; schedule(); });
  window.addEventListener('pagehide', () => { foreground = false; select(null); });
  window.addEventListener('pageshow', () => { foreground = document.hasFocus(); schedule(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) select(null);
    else { foreground = document.hasFocus(); schedule(); }
  });
  schedule();
})();
