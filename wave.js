const canvas = document.getElementById('topoCanvas');
const ctx = canvas.getContext('2d');
const coast = document.createElement('canvas');
const coastCtx = coast.getContext('2d');
const sound = document.querySelector('.sound');
const Audio = window.AudioContext || window.webkitAudioContext;
const motion = matchMedia('(prefers-reduced-motion: reduce)');
let width, height, dpr, contours, background;
let frame = 0;
let audio;
let lastTone = -Infinity;
const pointer = { x: 0, y: 0, active: false, pendingTone: false };

function shore(u) {
  return 1.12 - 0.89 * u
    + Math.sin(u * 18 + .4) * .058
    + Math.sin(u * 46 + .8) * .021
    + Math.sin(u * 91 + 1.4) * .009;
}

function grit(u) {
  return Math.sin(u * 179) * .008 + Math.sin(u * 437 + 1) * .006 + Math.sin(u * 971) * .0035;
}

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function drawCoast() {
  coastCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const rand = seededRandom(2026);
  const n = Math.min(29000, Math.round(width * height / 23));
  for (let i = 0; i < n; i++) {
    const x = rand() * width;
    const u = x / width;
    const depth = Math.pow(rand(), 2.7) * height * .32;
    const y = (shore(u) + .069 + grit(u)) * height + depth;
    if (y > height) continue;
    const pockets = Math.sin(u * 49 + depth * .065) + Math.cos(u * 91 - depth * .13) + Math.sin(u * 177 + depth * .026) * .5;
    if (depth > height * .015 && pockets < -.43 + depth / (height * .13)) continue;
    const opacity = (.12 + rand() * .54) * Math.max(.22, 1 - depth / (height * .24));
    coastCtx.fillStyle = 'rgba(224, 224, 224,' + opacity.toFixed(2) + ')';
    const size = .32 + rand() * 1.65;
    coastCtx.fillRect(x, y, size * (1 + rand() * 1.4), size);
  }
  coastCtx.fillStyle = '#b2b2b2';
  for (let i = 0; i < 1450; i++) {
    const x = rand() * width;
    const u = x / width;
    if (Math.sin(u * 71) + rand() < .08) continue;
    const y = (shore(u) + .069 + grit(u)) * height + rand() * 2.8;
    coastCtx.globalAlpha = rand() * .42;
    coastCtx.fillRect(x, y, .4 + rand() * 2.9, .45 + rand() * 1.1);
  }
  coastCtx.globalAlpha = 1;
}

function resize() {
  ({ width, height } = canvas.getBoundingClientRect());
  if (!width || !height) return;
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = coast.width = Math.round(width * dpr);
  canvas.height = coast.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const steps = Math.ceil(width / 4);
  const count = width < 550 ? 29 : 38;
  contours = Array.from({ length: count }, (_, line) => {
    const r = line / (count - 1);
    const depth = Math.pow(r, 1.63) * .46;
    return Array.from({ length: steps + 1 }, (_, step) => {
      const u = step / steps;
      const relief = Math.sin(u * 33 - r * 9) * r * .028
        + Math.sin(u * 69 + r * 8) * r * .012
        + grit(u + r * .017) * .24;
      return [(step / steps) * width, (shore(u) + .052 - depth + relief) * height];
    });
  });
  background = ctx.createLinearGradient(0, height, width, 0);
  background.addColorStop(0, '#696969');
  background.addColorStop(.52, '#d6d6d6');
  background.addColorStop(1, '#969696');
  drawCoast();
  render();
}

function playTone(y, now) {
  if (!audio || audio.state !== 'running' || now - lastTone < 95) return;
  lastTone = now;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const time = audio.currentTime;
  osc.frequency.value = 140 + (1 - y / Math.max(height, 1)) * 220;
  gain.gain.setValueAtTime(.0001, time);
  gain.gain.exponentialRampToValueAtTime(.075, time + .025);
  gain.gain.exponentialRampToValueAtTime(.0001, time + .18);
  osc.connect(gain).connect(audio.destination);
  osc.start(time);
  osc.stop(time + .19);
}

function render(now = performance.now()) {
  frame = 0;
  if (!contours) return;
  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(coast, 0, 0, width, height);
  const radius = Math.max(72, Math.min(160, width * .19));
  const strength = motion.matches ? .28 : 1;
  let touched;
  ctx.strokeStyle = background;
  for (const [line, points] of contours.entries()) {
    ctx.beginPath();
    ctx.lineWidth = line % 5 === 0 ? 1 : .72;
    ctx.globalAlpha = (line % 5 === 0 ? .7 : .49) * (1 - .63 * Math.pow(line / (contours.length - 1), 2));
    for (const [i, [x, y]] of points.entries()) {
      let offset = 0;
      if (pointer.active && Math.abs(x - pointer.x) < radius && Math.abs(y - pointer.y) < radius) {
        const distance = Math.hypot(x - pointer.x, y - pointer.y);
        if (distance < radius) {
          const falloff = (1 - distance / radius) ** 2;
          offset = falloff * Math.sin(distance * .071 - now / 125 * (motion.matches ? 0 : 1)) * 17 * strength;
          if (!touched || distance < touched.distance) touched = { y, distance };
        }
      }
      if (i === 0) ctx.moveTo(x, y + offset);
      else ctx.lineTo(x, y + offset);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  if (pointer.pendingTone && touched) playTone(touched.y, now);
  pointer.pendingTone = false;
  if (pointer.active && !motion.matches) queueFrame();
}

function queueFrame() {
  if (!frame) frame = requestAnimationFrame(render);
}

function move(event) {
  const box = canvas.getBoundingClientRect();
  pointer.x = event.clientX - box.left;
  pointer.y = event.clientY - box.top;
  pointer.active = true;
  pointer.pendingTone = true;
  queueFrame();
}

function release() {
  pointer.active = false;
  pointer.pendingTone = false;
  queueFrame();
}

canvas.addEventListener('pointermove', move);
canvas.addEventListener('pointerdown', event => {
  if (event.pointerType !== 'mouse') canvas.setPointerCapture(event.pointerId);
  move(event);
});
canvas.addEventListener('pointerleave', release);
canvas.addEventListener('pointercancel', release);
canvas.addEventListener('pointerup', event => { if (event.pointerType !== 'mouse') release(); });
window.addEventListener('blur', release);
document.addEventListener('visibilitychange', () => { if (document.hidden) release(); });
motion.addEventListener('change', queueFrame);
new ResizeObserver(() => {
  cancelAnimationFrame(frame);
  resize();
}).observe(canvas);
resize();

if (Audio) {
  sound.hidden = false;
  sound.addEventListener('click', async () => {
    sound.disabled = true;
    try {
      audio ??= new Audio();
      if (sound.getAttribute('aria-pressed') === 'true') await audio.suspend();
      else {
        await audio.resume();
        playTone(height * .53, performance.now());
      }
    } catch {
      // Some embedded browsers disable Web Audio; the visual still works.
    } finally {
      const audible = audio?.state === 'running';
      sound.setAttribute('aria-pressed', String(audible));
      sound.textContent = audible ? 'Sound on' : 'Sound';
      sound.disabled = false;
    }
  });
}
