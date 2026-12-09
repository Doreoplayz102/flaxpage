/* flaxpage — clouds, tilt, sparkles, ambient sound */

(() => {
  "use strict";

  // ============================================================ clouds
  // Realistic-ish clouds: groups of blurred ellipses run through an SVG
  // fractal-noise displacement filter, so the edges get wispy and organic.
  // Three parallax layers drift at different speeds and sizes.

  const rand = (min, max) => min + Math.random() * (max - min);

  function cloudFilterDefs() {
    return `
      <svg width="0" height="0" style="position:absolute" aria-hidden="true">
        <defs>
          <filter id="fluffA" x="-40%" y="-40%" width="180%" height="180%">
            <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="4" seed="3" result="n"/>
            <feDisplacementMap in="SourceGraphic" in2="n" scale="52"/>
            <feGaussianBlur stdDeviation="1.4"/>
          </filter>
          <filter id="fluffB" x="-40%" y="-40%" width="180%" height="180%">
            <feTurbulence type="fractalNoise" baseFrequency="0.041" numOctaves="3" seed="11" result="n"/>
            <feDisplacementMap in="SourceGraphic" in2="n" scale="38"/>
            <feGaussianBlur stdDeviation="1.1"/>
          </filter>
          <filter id="fluffC" x="-40%" y="-40%" width="180%" height="180%">
            <feTurbulence type="fractalNoise" baseFrequency="0.06" numOctaves="3" seed="29" result="n"/>
            <feDisplacementMap in="SourceGraphic" in2="n" scale="26"/>
            <feGaussianBlur stdDeviation="0.8"/>
          </filter>
        </defs>
      </svg>`;
  }

  // One cloud = a horizontal stack of puffy ellipses, flat-bottomed like
  // real cumulus: bigger puffs at the bottom, smaller on top.
  function makeCloudSVG(layerIndex) {
    const filter = ["fluffC", "fluffB", "fluffA"][layerIndex];
    const W = 420, H = 200;
    const puffs = [];
    const count = 7 + Math.floor(rand(0, 3));
    const baseY = H * 0.72;

    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const cx = W * (0.16 + 0.68 * t) + rand(-18, 18);
      // envelope: tall in the middle, shorter at the ends
      const envelope = Math.sin(Math.PI * (0.18 + 0.64 * t)) ** 0.8;
      const ry = rand(26, 44) * envelope + 12;
      const rx = ry * rand(1.15, 1.5);
      const cy = baseY - ry * rand(0.35, 0.75);
      puffs.push(
        `<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="rgba(255,255,255,${rand(0.82, 0.97).toFixed(2)})"/>`
      );
    }
    // flat shading: faint lavender shadow along the underside
    puffs.push(
      `<ellipse cx="${W / 2}" cy="${baseY + 6}" rx="${W * 0.34}" ry="${H * 0.1}" fill="rgba(205,190,235,0.28)"/>`
    );

    return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="overflow:visible">
              <g filter="url(#${filter})">${puffs.join("")}</g>
            </svg>`;
  }

  function spawnClouds(layerEl, depth, layerIndex) {
    const count = [4, 5, 6][layerIndex];
    for (let i = 0; i < count; i++) {
      const el = document.createElement("div");
      el.className = "cloud";
      const scale = (depth === 1.0 ? rand(0.9, 1.35) : depth === 0.55 ? rand(0.55, 0.8) : rand(0.3, 0.5));
      el.style.width = `${420 * scale}px`;
      el.innerHTML = makeCloudSVG(layerIndex);
      el.style.top = `${rand(2, 78)}%`;
      el.style.opacity = depth === 1.0 ? rand(0.85, 1) : depth === 0.55 ? rand(0.6, 0.8) : rand(0.4, 0.6);
      el.style.filter = `blur(${(1 - depth) * 4 + 1}px)`;
      const duration = rand(70, 130) / depth;
      el.style.animationDuration = `${duration}s`;
      el.style.animationDelay = `${-rand(0, duration)}s`;   // negative = already mid-flight
      el.style.transform = `translate3d(${rand(-30, 130)}vw, 0, 0)`;
      layerEl.appendChild(el);
    }
  }

  const defs = document.createElement("div");
  defs.innerHTML = cloudFilterDefs();
  document.body.prepend(defs);

  const layers = [
    [document.getElementById("clouds-far"), 0.25, 0],
    [document.getElementById("clouds-mid"), 0.55, 1],
    [document.getElementById("clouds-near"), 1.0, 2],
  ];
  layers.forEach(([el, depth, i]) => spawnClouds(el, depth, i));

  // mouse parallax on the cloud layers
  let px = 0, py = 0, tx = 0, ty = 0;
  addEventListener("mousemove", (e) => {
    tx = (e.clientX / innerWidth - 0.5) * 2;
    ty = (e.clientY / innerHeight - 0.5) * 2;
  });
  (function parallaxLoop() {
    px += (tx - px) * 0.04;
    py += (ty - py) * 0.04;
    layers.forEach(([el, depth]) => {
      el.style.translate = `${-px * 18 * depth}px ${-py * 10 * depth}px`;
    });
    requestAnimationFrame(parallaxLoop);
  })();

  // ============================================================ gate

  const gate = document.getElementById("gate");
  const STAGGER_MS = 500;   // fade gate, then let card/links animate

  function enter() {
    if (document.body.classList.contains("entered")) return;
    gate.classList.add("open");
    setTimeout(() => document.body.classList.add("entered"), STAGGER_MS);
    startTypewriter();
    loadViews();
    initAudio();          // browsers require a gesture before audio — this is it
    gate.removeEventListener("click", enter);
    removeEventListener("keydown", onKey);
  }
  const onKey = (e) => { if (e.key === "Enter" || e.key === " ") enter(); };
  gate.addEventListener("click", enter);
  addEventListener("keydown", onKey);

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

    const inside = Math.abs(dx) <= 1.6 && Math.abs(dy) <= 1.6;
    if (!inside) {
      card.style.transform = "";
      return;
    }
    const tiltX = -dy * MAX_TILT;
    const tiltY = dx * MAX_TILT;
    card.style.transform = `rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;

    const gx = ((e.clientX - r.left) / r.width) * 100;
    const gy = ((e.clientY - r.top) / r.height) * 100;
    glare.style.setProperty("--gx", `${gx}%`);
    glare.style.setProperty("--gy", `${gy}%`);
  });

  addEventListener("mouseleave", () => (card.style.transform = ""));

  // ============================================================ typewriter

  const PHRASES = [
    "professional cloud watcher ☁",
    "touching grass, digitally",
    "somewhere between dreams and wifi",
    "collecting soft moments ✦",
  ];

  function startTypewriter() {
    const el = document.getElementById("typewriter");
    let phrase = 0, i = 0, deleting = false;

    (function tick() {
      const text = PHRASES[phrase];
      el.textContent = text.slice(0, i);

      let delay = deleting ? 34 : 62;
      if (!deleting && i === text.length) { delay = 2200; deleting = true; }
      else if (deleting && i === 0) {
        deleting = false;
        phrase = (phrase + 1) % PHRASES.length;
        delay = 420;
      } else {
        i += deleting ? -1 : 1;
      }
      setTimeout(tick, delay);
    })();
  }

  // ============================================================ views (from the C++ server)

  async function loadViews() {
    const el = document.getElementById("views");
    // Real cross-visitor counter if the optional local server is running;
    // otherwise fall back to a per-browser counter (static hosting can't
    // keep server-side state).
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

  // ============================================================ cursor sparkles + ripples

  const trail = document.getElementById("trail");
  const COLORS = ["#d8c2ff", "#ffc2dd", "#c2e3ff", "#fff3c4"];
  let lastSpark = 0;

  addEventListener("mousemove", (e) => {
    const now = performance.now();
    if (now - lastSpark < 40) return;
    lastSpark = now;
    const s = document.createElement("span");
    s.className = "spark";
    s.style.left = `${e.clientX - 4}px`;
    s.style.top = `${e.clientY - 4}px`;
    s.style.setProperty("--spark", COLORS[Math.floor(Math.random() * COLORS.length)]);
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

  // ============================================================ ambient sound (generated, no files)

  let audioCtx = null, padOn = false, nodes = [];

  function initAudio() {
    if (audioCtx) return;
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }

  document.getElementById("soundBtn").addEventListener("click", () => {
    initAudio();
    if (audioCtx.state === "suspended") audioCtx.resume();

    if (padOn) {
      nodes.forEach((n) => n.stop && n.stop());
      nodes.forEach((n) => n.disconnect && n.disconnect());
      nodes = [];
      padOn = false;
      btnState(false);
      return;
    }

    // soft Cmaj9 pad: quiet detuned sines + slow breathing LFO
    const master = audioCtx.createGain();
    master.gain.value = 0;
    master.connect(audioCtx.destination);
    master.gain.linearRampToValueAtTime(0.045, audioCtx.currentTime + 3);

    const lfo = audioCtx.createOscillator();
    const lfoGain = audioCtx.createGain();
    lfo.frequency.value = 0.07;
    lfoGain.gain.value = 0.015;
    lfo.connect(lfoGain).connect(master.gain);
    lfo.start();

    [261.63, 329.63, 392.0, 493.88].forEach((freq, idx) => {
      [0, 3].forEach((detune) => {
        const osc = audioCtx.createOscillator();
        const g = audioCtx.createGain();
        osc.type = "sine";
        osc.frequency.value = freq;
        osc.detune.value = detune;
        g.gain.value = 0.25 / (idx + 1);
        osc.connect(g).connect(master);
        osc.start();
        nodes.push(osc, g);
      });
    });

    nodes.push(master, lfo, lfoGain);
    padOn = true;
    btnState(true);
  });

  function btnState(playing) {
    const btn = document.getElementById("soundBtn");
    btn.classList.toggle("playing", playing);
    btn.querySelector(".icon-off").classList.toggle("hidden", playing);
    btn.querySelector(".icon-on").classList.toggle("hidden", !playing);
  }
})();
