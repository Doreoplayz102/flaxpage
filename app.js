/* flaxpage — mist, embers, steel; music by The Stranglers */

(() => {
  "use strict";

  const rand = (min, max) => min + Math.random() * (max - min);

  // ============================================================ stars

  const starsEl = document.getElementById("stars");
  if (starsEl) {
    for (let i = 0; i < 90; i++) {
      const s = document.createElement("span");
      s.className = "star";
      s.style.left = `${rand(0, 100)}%`;
      s.style.top = `${rand(0, 100)}%`;
      s.style.setProperty("--dur", `${rand(2.2, 6)}s`);
      s.style.animationDelay = `${rand(0, 6)}s`;
      if (Math.random() < 0.15) s.style.transform = `scale(${rand(1.5, 2.2)})`;
      starsEl.appendChild(s);
    }
  }

  // ============================================================ fog banks

  const fogLayers = [
    [document.getElementById("fog-mid"), 0.55, 6],
    [document.getElementById("fog-near"), 0.8, 4],
  ];
  fogLayers.forEach(([el, depth, count]) => {
    if (!el) return;
    for (let i = 0; i < count; i++) {
      const f = document.createElement("div");
      f.className = "fog-bank";
      f.style.top = `${rand(30, 82)}%`;
      f.style.opacity = depth === 0.8 ? rand(0.7, 1) : rand(0.5, 0.8);
      const duration = rand(80, 150) / depth;
      f.style.animationDuration = `${duration}s`;
      f.style.animationDelay = `${-rand(0, duration)}s`;   // already mid-drift
      f.style.transform = `translate3d(${rand(-60, 160)}vw, 0, 0)`;
      el.appendChild(f);
    }
  });

  // ============================================================ embers

  const embersEl = document.getElementById("embers");
  const EMBER_COLORS = ["#d8b96a", "#c9925a", "#e6d194", "#9c7a4a"];

  function spawnEmber() {
    if (!embersEl) return;
    const e = document.createElement("span");
    e.className = "ember";
    const size = rand(2, 4);
    e.style.width = `${size}px`;
    e.style.height = `${size}px`;
    e.style.left = `${rand(5, 95)}%`;
    e.style.setProperty("--ember", EMBER_COLORS[Math.floor(Math.random() * EMBER_COLORS.length)]);
    e.style.setProperty("--drift", `${rand(-6, 8)}vw`);
    const dur = rand(9, 18);
    e.style.animationDuration = `${dur}s`;
    embersEl.appendChild(e);
    setTimeout(() => e.remove(), dur * 1000);
  }
  setInterval(spawnEmber, 700);
  for (let i = 0; i < 8; i++) spawnEmber();

  // ============================================================ parallax

  const layers = [...document.querySelectorAll(".layer")];
  let px = 0, py = 0, tx = 0, ty = 0;
  addEventListener("mousemove", (e) => {
    tx = (e.clientX / innerWidth - 0.5) * 2;
    ty = (e.clientY / innerHeight - 0.5) * 2;
  });
  (function parallaxLoop() {
    px += (tx - px) * 0.035;
    py += (ty - py) * 0.035;
    layers.forEach((el) => {
      const depth = parseFloat(el.dataset.depth || "0.5");
      el.style.transform = `translate3d(${-px * 16 * depth}px, ${-py * 9 * depth}px, 0)`;
    });
    requestAnimationFrame(parallaxLoop);
  })();

  // ============================================================ gate

  const gate = document.getElementById("gate");
  const STAGGER_MS = 500;

  function enter() {
    if (document.body.classList.contains("entered")) return;
    gate.classList.add("open");
    setTimeout(() => document.body.classList.add("entered"), STAGGER_MS);
    startTypewriter();
    loadViews();
    startMusic();          // the click is our "user gesture" for autoplay
    gate.removeEventListener("click", enter);
    removeEventListener("keydown", onKey);
  }
  const onKey = (e) => { if (e.key === "Enter" || e.key === " ") enter(); };
  gate.addEventListener("click", enter);
  addEventListener("keydown", onKey);

  // ============================================================ music (YouTube: Golden Brown — The Stranglers)

  let player = null;
  let ytReady = false;
  let wantMusic = true;
  const VIDEO_ID = "EoKHu7YFWaU";

  window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player("ytplayer", {
      videoId: VIDEO_ID,
      playerVars: {
        autoplay: 0,
        controls: 0,
        disablekb: 1,
        loop: 1,
        playlist: VIDEO_ID,   // makes loop actually work
        modestbranding: 1,
      },
      events: {
        onReady: () => { ytReady = true; },
        onStateChange: (ev) => {
          if (ev.data === YT.PlayerState.ENDED) {
            player.seekTo(0);
            player.playVideo();
          }
        },
      },
    });
  };

  function startMusic() {
    if (!ytReady) return setTimeout(startMusic, 300);
    player.setVolume(45);
    player.playVideo();
    btnState(true);
  }

  document.getElementById("soundBtn").addEventListener("click", () => {
    if (!player || !ytReady) return;
    if (wantMusic) {
      player.pauseVideo();
    } else {
      player.playVideo();
    }
    wantMusic = !wantMusic;
    btnState(!wantMusic ? false : true);
  });

  function btnState(playing) {
    const btn = document.getElementById("soundBtn");
    btn.classList.toggle("playing", playing);
    btn.querySelector(".icon-off").classList.toggle("hidden", playing);
    btn.querySelector(".icon-on").classList.toggle("hidden", !playing);
  }

  // ============================================================ card tilt + glare

  const card = document.getElementById("card");
  const glare = document.getElementById("glare");
  const MAX_TILT = 9;

  addEventListener("mousemove", (e) => {
    if (!document.body.classList.contains("entered")) return;
    const r = card.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const dx = (e.clientX - cx) / (r.width / 2);
    const dy = (e.clientY - cy) / (r.height / 2);

    if (Math.abs(dx) > 1.6 || Math.abs(dy) > 1.6) {
      card.style.transform = "";
      return;
    }
    card.style.transform = `rotateX(${(-dy * MAX_TILT).toFixed(2)}deg) rotateY(${(dx * MAX_TILT).toFixed(2)}deg)`;
    glare.style.setProperty("--gx", `${((e.clientX - r.left) / r.width) * 100}%`);
    glare.style.setProperty("--gy", `${((e.clientY - r.top) / r.height) * 100}%`);
  });

  addEventListener("mouseleave", () => (card.style.transform = ""));

  // ============================================================ typewriter

  const PHRASES = [
    "keeper of the high watch",
    "the mist remembers my name",
    "sworn to the old ways ⚔",
    "somewhere beyond the fog line",
  ];

  function startTypewriter() {
    const el = document.getElementById("typewriter");
    let phrase = 0, i = 0, deleting = false;

    (function tick() {
      const text = PHRASES[phrase];
      el.textContent = text.slice(0, i);

      let delay = deleting ? 34 : 64;
      if (!deleting && i === text.length) { delay = 2400; deleting = true; }
      else if (deleting && i === 0) {
        deleting = false;
        phrase = (phrase + 1) % PHRASES.length;
        delay = 450;
      } else {
        i += deleting ? -1 : 1;
      }
      setTimeout(tick, delay);
    })();
  }

  // ============================================================ views

  async function loadViews() {
    const el = document.getElementById("views");
    // Real cross-visitor counter if the optional local server is running;
    // otherwise a per-browser counter (static hosting keeps no state).
    try {
      const res = await fetch("/api/views");
      if (!res.ok) throw new Error();
      const data = await res.json();
      el.textContent = `✦ ${data.views.toLocaleString()} visits`;
      return;
    } catch {
      /* fall through to localStorage */
    }
    const key = "flaxpage-visits";
    const visits = (Number(localStorage.getItem(key)) || 0) + 1;
    localStorage.setItem(key, String(visits));
    el.textContent = `✦ ${visits.toLocaleString()} visits (you)`;
  }

  // ============================================================ cursor sparks + ripples

  const trail = document.getElementById("trail");
  const SPARKS = ["#d8b96a", "#e6d194", "#c8b47a", "#8fa3c8"];
  let lastSpark = 0;

  addEventListener("mousemove", (e) => {
    const now = performance.now();
    if (now - lastSpark < 45) return;
    lastSpark = now;
    const s = document.createElement("span");
    s.className = "spark";
    s.style.left = `${e.clientX - 3}px`;
    s.style.top = `${e.clientY - 3}px`;
    s.style.setProperty("--spark", SPARKS[Math.floor(Math.random() * SPARKS.length)]);
    trail.appendChild(s);
    setTimeout(() => s.remove(), 750);
  });

  addEventListener("pointerdown", (e) => {
    const r = document.createElement("span");
    r.className = "ripple";
    r.style.left = `${e.clientX}px`;
    r.style.top = `${e.clientY}px`;
    trail.appendChild(r);
    setTimeout(() => r.remove(), 700);
  });
})();
