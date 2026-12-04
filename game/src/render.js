// Canvas rendering: the star chart itself. Parallax starfield and nebulae behind,
// routes and systems in the middle, the ship — thrust flame, drift and all — in
// front. DOM panels (in main.js) carry the numbers; the canvas carries the place.
// Revision notes: crystal worlds sparkle with rotating facets, visited systems
// show their sector under the name, and a live survey streak draws a small
// chain of sparks around the ship so the bonus is visible on the chart.
import { WORLD } from './config.js';
import { PLANET_TYPES } from './world.js';
import { makeRng } from './random.js';

const RIGHT_PANEL = 356;
const TOP_BAR = 60;

function hsla(h, s, l, a) {
  return `hsla(${h}, ${s}%, ${l}%, ${a})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  let stars = [];
  let nebulae = [];
  let starSeed = -1;

  function resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  function buildBackdrop(seed) {
    if (seed === starSeed) return;
    starSeed = seed;
    const rng = makeRng(seed * 31 + 7);
    stars = [];
    for (let layer = 0; layer < 3; layer += 1) {
      const count = [150, 90, 45][layer];
      for (let i = 0; i < count; i += 1) {
        stars.push({
          x: rng() * WORLD.width,
          y: rng() * WORLD.height,
          r: 0.6 + rng() * (0.7 + layer * 0.6),
          layer,
          tw: rng() * Math.PI * 2,
          warm: rng() < 0.3,
        });
      }
    }
    nebulae = [];
    for (let i = 0; i < 7; i += 1) {
      nebulae.push({
        x: rng() * WORLD.width,
        y: rng() * WORLD.height,
        r: 220 + rng() * 320,
        hue: [222, 262, 190, 320][i % 4],
        a: 0.05 + rng() * 0.05,
      });
    }
  }

  function viewTransform() {
    const mapW = Math.max(320, W - RIGHT_PANEL - 16);
    const mapH = Math.max(320, H - TOP_BAR - 12);
    const scale = Math.min(mapW / WORLD.width, mapH / WORLD.height);
    return {
      scale,
      ox: 8 + (mapW - WORLD.width * scale) / 2,
      oy: TOP_BAR + 6 + (mapH - WORLD.height * scale) / 2,
    };
  }

  function toScreen(vt, x, y) {
    return { x: vt.ox + x * vt.scale, y: vt.oy + y * vt.scale };
  }

  /** Inverse of toScreen, for mouse picking. */
  function toWorld(px, py) {
    const vt = viewTransform();
    return { x: (px - vt.ox) / vt.scale, y: (py - vt.oy) / vt.scale };
  }

  function drawBackdrop(vt, time, driftX, driftY) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#070b1d');
    grad.addColorStop(0.55, '#050914');
    grad.addColorStop(1, '#03050d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    for (const n of nebulae) {
      const p = toScreen(vt, n.x + driftX * 6, n.y + driftY * 6);
      const r = n.r * vt.scale;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, hsla(n.hue, 70, 55, n.a));
      g.addColorStop(1, hsla(n.hue, 70, 55, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const s of stars) {
      const par = [2, 5, 9][s.layer];
      const p = toScreen(vt, s.x + driftX * par, s.y + driftY * par);
      const tw = 0.55 + 0.45 * Math.sin(time * 1.6 + s.tw);
      ctx.fillStyle = s.warm ? `rgba(255, 226, 178, ${0.5 * tw + 0.2})` : `rgba(200, 225, 255, ${0.5 * tw + 0.2})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRoutes(state, vt) {
    const { chart } = state;
    for (const r of chart.routes) {
      const a = toScreen(vt, chart.systems[r.a].x, chart.systems[r.a].y);
      const b = toScreen(vt, chart.systems[r.b].x, chart.systems[r.b].y);
      const travelled = chart.systems[r.a].visited && chart.systems[r.b].visited;
      const fromHere = r.a === state.at || r.b === state.at;
      ctx.strokeStyle = fromHere ? 'rgba(110, 231, 255, 0.55)' : travelled ? 'rgba(130, 170, 230, 0.45)' : 'rgba(120, 155, 215, 0.26)';
      ctx.lineWidth = fromHere ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    if (state.selected != null && state.phase === 'play') {
      const a = toScreen(vt, chart.systems[state.at].x, chart.systems[state.at].y);
      const b = toScreen(vt, chart.systems[state.selected].x, chart.systems[state.selected].y);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function drawPlanetDisc(x, y, r, planet, time) {
    const t = PLANET_TYPES[planet.type];
    const g = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.2, x, y, r);
    g.addColorStop(0, hsla(t.hue, 75, 72, 1));
    g.addColorStop(0.6, hsla(t.hue, 65, 48, 1));
    g.addColorStop(1, hsla(t.hue, 60, 26, 1));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    if (planet.type === 'gas') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = hsla(t.hue, 60, 62, 0.5);
      ctx.fillRect(x - r, y - r * 0.35, r * 2, r * 0.22);
      ctx.fillStyle = hsla(t.hue, 55, 38, 0.5);
      ctx.fillRect(x - r, y + r * 0.12, r * 2, r * 0.18);
      ctx.restore();
    }
    if (planet.type === 'crystal') {
      // Rotating facet sparkles: three glints that orbit the disc, brighter
      // while the world is still unsurveyed (and still singing).
      const glints = planet.surveyed ? 2 : 3;
      for (let i = 0; i < glints; i += 1) {
        const ang = time * 1.4 + i * ((Math.PI * 2) / glints) + x * 0.01;
        const gx = x + Math.cos(ang) * r * 0.72;
        const gy = y + Math.sin(ang) * r * 0.72;
        const tw = 0.5 + 0.5 * Math.sin(time * 3 + i * 2.1);
        ctx.fillStyle = hsla(t.hue, 80, 88, 0.35 + 0.6 * tw);
        ctx.beginPath();
        ctx.arc(gx, gy, Math.max(1.2, r * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (planet.ring) {
      ctx.strokeStyle = hsla(t.hue, 50, 80, 0.75);
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.7, r * 0.5, -0.35, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (planet.surveyed) {
      ctx.fillStyle = 'rgba(140, 255, 190, 0.95)';
      ctx.font = `bold ${Math.max(9, r)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('✓', x, y + r * 0.4);
    }
  }

  function drawOrbits(state, vt, system, time, big) {
    const c = toScreen(vt, system.x, system.y);
    system.planets.forEach((planet, i) => {
      const orbitR = (34 + i * 22) * vt.scale * (big ? 1.25 : 1);
      const speed = 0.12 / (1 + i * 0.35);
      const ang = time * speed + i * 1.7 + system.id;
      const px = c.x + Math.cos(ang) * orbitR;
      const py = c.y + Math.sin(ang) * orbitR * 0.82;
      ctx.strokeStyle = 'rgba(150, 190, 255, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(c.x, c.y, orbitR, orbitR * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();
      drawPlanetDisc(px, py, (big ? 9 : 7) * vt.scale + 2, planet, time);
    });
  }

  function drawSystems(state, vt, time) {
    const { chart } = state;
    for (const s of chart.systems) {
      const p = toScreen(vt, s.x, s.y);
      const isHere = s.id === state.at;
      const isSelected = s.id === state.selected;
      const known = s.visited || s.scanned || (state.upgrades.scanner && chart.neighbours[state.at].some((e) => e.to === s.id));
      // Star glow + core.
      const glowR = s.starSize * vt.scale * 3.4;
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
      g.addColorStop(0, hsla(s.hue, 90, 70, 0.5));
      g.addColorStop(1, hsla(s.hue, 90, 60, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hsla(s.hue, 85, 78, 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, s.starSize * vt.scale * 0.62), 0, Math.PI * 2);
      ctx.fill();
      if (s.beacon) {
        const pulse = 1 + 0.25 * Math.sin(time * 3);
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 20 * vt.scale * pulse + 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CORE BEACON', p.x, p.y - 30 * vt.scale - 8);
      }
      if (s.station && known) {
        ctx.strokeStyle = 'rgba(140, 255, 190, 0.8)';
        ctx.lineWidth = 1.4;
        const rr = 13 * vt.scale + 4;
        ctx.strokeRect(p.x - rr, p.y - rr, rr * 2, rr * 2);
      }
      if (isSelected) {
        ctx.strokeStyle = 'rgba(255, 209, 102, 0.95)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 17 * vt.scale + 6, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (isHere) {
        ctx.strokeStyle = 'rgba(110, 231, 255, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 22 * vt.scale + 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Name label: visited systems always; charted neighbours of where we are, dimmer.
      const chartedNeighbour = chart.neighbours[state.at].some((e) => e.to === s.id);
      if (s.visited || isSelected || s.beacon || chartedNeighbour) {
        ctx.fillStyle = s.visited ? 'rgba(225, 240, 255, 0.95)' : 'rgba(170, 200, 240, 0.8)';
        ctx.font = `${s.visited ? '600' : '400'} 11px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(s.name, p.x, p.y + 26 * vt.scale + 12);
        if (s.visited && s.sector) {
          ctx.fillStyle = 'rgba(140, 175, 220, 0.65)';
          ctx.font = '400 9px system-ui, sans-serif';
          ctx.fillText(`${s.sector} sector`, p.x, p.y + 26 * vt.scale + 24);
        }
      }
    }
    // Planet orbits for the system we are in (big) and the selected one (small).
    drawOrbits(state, vt, chart.systems[state.at], time, true);
    if (state.selected != null && state.selected !== state.at) {
      const sel = chart.systems[state.selected];
      if (sel.scanned || state.upgrades.scanner) drawOrbits(state, vt, sel, time, false);
    }
  }

  function shipPosition(state, vt) {
    const { chart } = state;
    if (state.travel) {
      const a = chart.systems[state.travel.from];
      const b = chart.systems[state.travel.to];
      const t = Math.min(1, state.travel.t);
      const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const drift = Math.sin(t * Math.PI * 3) * 7 * Math.sin(t * Math.PI);
      const x = a.x + dx * ease + (-dy / len) * drift;
      const y = a.y + dy * ease + (dx / len) * drift;
      return { ...toScreen(vt, x, y), angle: Math.atan2(dy, dx), thrust: Math.sin(t * Math.PI) };
    }
    const here = chart.systems[state.at];
    const p = toScreen(vt, here.x, here.y);
    const bob = Math.sin(performance.now() / 900) * 2;
    return { x: p.x + 16, y: p.y - 14 + bob, angle: -0.6 + Math.sin(performance.now() / 1400) * 0.08, thrust: 0 };
  }

  function drawShip(state, vt, time, particles) {
    const pos = shipPosition(state, vt);
    if (state.travel && pos.thrust > 0.05) {
      particles.push({
        x: pos.x - Math.cos(pos.angle) * 12,
        y: pos.y - Math.sin(pos.angle) * 12,
        vx: -Math.cos(pos.angle) * (30 + Math.random() * 30),
        vy: -Math.sin(pos.angle) * (30 + Math.random() * 30),
        life: 0.5,
        hue: 200,
      });
    }
    ctx.save();
    ctx.translate(pos.x, pos.y);
    // A soft halo so the ship reads at a glance, even shrunk on a contact sheet.
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
    halo.addColorStop(0, 'rgba(110, 231, 255, 0.28)');
    halo.addColorStop(1, 'rgba(110, 231, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(pos.angle);
    const s = Math.max(1.15, vt.scale * 2.1);
    ctx.scale(s, s);
    if (pos.thrust > 0.03) {
      const flame = (10 + Math.random() * 7) * pos.thrust;
      const fg = ctx.createLinearGradient(-9, 0, -9 - flame, 0);
      fg.addColorStop(0, 'rgba(190, 240, 255, 0.95)');
      fg.addColorStop(0.4, 'rgba(110, 200, 255, 0.7)');
      fg.addColorStop(1, 'rgba(80, 140, 255, 0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.moveTo(-9, -3.4);
      ctx.lineTo(-9 - flame, 0);
      ctx.lineTo(-9, 3.4);
      ctx.closePath();
      ctx.fill();
    }
    // Hull: a slim survey ship — needle nose, swept fins, lit canopy.
    ctx.fillStyle = '#dfe9f5';
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.lineTo(4, -3.2);
    ctx.lineTo(-4, -3.2);
    ctx.lineTo(-10, -8.5);
    ctx.lineTo(-8, -2.5);
    ctx.lineTo(-9, 0);
    ctx.lineTo(-8, 2.5);
    ctx.lineTo(-10, 8.5);
    ctx.lineTo(-4, 3.2);
    ctx.lineTo(4, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#8fb8d8';
    ctx.beginPath();
    ctx.moveTo(4, -3.2);
    ctx.lineTo(-4, -3.2);
    ctx.lineTo(-4, 3.2);
    ctx.lineTo(4, 3.2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#6ee7ff';
    ctx.beginPath();
    ctx.arc(7.5, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return pos;
  }

  function drawParticles(particles, dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      ctx.fillStyle = hsla(p.hue, 90, 75, Math.min(0.8, p.life * 1.4));
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawScanPulse(state, vt, pulse) {
    if (!pulse) return;
    const here = state.chart.systems[state.at];
    const c = toScreen(vt, here.x, here.y);
    const t = pulse.t;
    for (let ring = 0; ring < 2; ring += 1) {
      const rt = Math.max(0, t - ring * 0.18);
      if (rt <= 0 || rt > 1) continue;
      ctx.strokeStyle = `rgba(110, 231, 255, ${(1 - rt) * 0.8})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, rt * 130 * vt.scale + 10, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  function draw(state, view, dt) {
    buildBackdrop(state.chart.seed);
    const vt = viewTransform();
    const time = view.time;
    const ship = state.travel ? shipPosition(state, vt) : null;
    const driftX = ship ? (ship.x - W / 2) / W : 0;
    const driftY = ship ? (ship.y - H / 2) / H : 0;
    drawBackdrop(vt, time, driftX, driftY);
    drawRoutes(state, vt);
    drawSystems(state, vt, time);
    drawScanPulse(state, vt, view.scanPulse);
    drawShip(state, vt, time, view.particles);
    drawParticles(view.particles, dt);
  }

  /** Title-screen backdrop: the chart dimmed, a ship cruising a slow loop. */
  function drawTitleBackdrop(state, view, dt) {
    buildBackdrop(state.chart.seed);
    const vt = viewTransform();
    drawBackdrop(vt, view.time, Math.sin(view.time * 0.05) * 0.4, Math.cos(view.time * 0.04) * 0.3);
    ctx.save();
    ctx.globalAlpha = 0.55;
    drawRoutes(state, vt);
    drawSystems(state, vt, view.time);
    ctx.restore();
    drawParticles(view.particles, dt);
  }

  return { resize, draw, drawTitleBackdrop, toWorld, shipScreenPos: (state) => shipPosition(state, viewTransform()) };
}
