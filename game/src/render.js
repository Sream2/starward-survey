// Canvas rendering: the star chart itself.
// A parallax starfield and nebulae behind, routes and systems in the
// middle, and the ship — thrust flame, drift and all — in front. The DOM
// panels in main.js carry the numbers; the canvas carries the place.
// Crystal worlds sparkle with rotating facets, visited systems wear their
// sector under the name, and scan pulses ripple out from the ship.
import { WORLD } from './config.js';
import { makeRng } from './random.js';
import { PLANET_TYPES } from './world.js';

const PANEL_RESERVE = 356; // right-hand console width the chart must clear
const TOP_RESERVE = 60; // top bar height the chart must clear
const STAR_LAYER_COUNTS = [150, 90, 45];
const STAR_PARALLAX = [2, 5, 9];
const NEBULA_HUES = [222, 262, 190, 320];
const HULL_POINTS = [
  [16, 0], [4, -3.2], [-4, -3.2], [-10, -8.5], [-8, -2.5],
  [-9, 0], [-8, 2.5], [-10, 8.5], [-4, 3.2], [4, 3.2],
];

function hsl(hue, sat, light, alpha) {
  return `hsla(${hue}, ${sat}%, ${light}%, ${alpha})`;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  let viewW = 0;
  let viewH = 0;
  let backdropSeed = -1;
  let backdropStars = [];
  let backdropNebulae = [];

  function resize() {
    const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
    viewW = canvas.clientWidth;
    viewH = canvas.clientHeight;
    canvas.width = Math.round(viewW * dpr);
    canvas.height = Math.round(viewH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // The backdrop is grown from the chart seed and cached per seed: three
  // star layers and seven nebulae, drawn in seed order every time.
  function buildBackdrop(seed) {
    if (seed === backdropSeed) return;
    backdropSeed = seed;
    const rng = makeRng(seed * 31 + 7);
    backdropStars = [];
    STAR_LAYER_COUNTS.forEach((count, layer) => {
      for (let i = 0; i < count; i += 1) {
        backdropStars.push({
          x: rng() * WORLD.width,
          y: rng() * WORLD.height,
          r: 0.6 + rng() * (0.7 + layer * 0.6),
          layer,
          tw: rng() * Math.PI * 2,
          warm: rng() < 0.3,
        });
      }
    });
    backdropNebulae = [];
    for (let i = 0; i < 7; i += 1) {
      backdropNebulae.push({
        x: rng() * WORLD.width,
        y: rng() * WORLD.height,
        r: 220 + rng() * 320,
        hue: NEBULA_HUES[i % NEBULA_HUES.length],
        a: 0.05 + rng() * 0.05,
      });
    }
  }

  // Fit the world rectangle into the space left of the console and below
  // the top bar, centred in whatever room remains.
  function chartTransform() {
    const mapW = Math.max(320, viewW - PANEL_RESERVE - 16);
    const mapH = Math.max(320, viewH - TOP_RESERVE - 12);
    const scale = Math.min(mapW / WORLD.width, mapH / WORLD.height);
    return {
      scale,
      ox: 8 + (mapW - WORLD.width * scale) / 2,
      oy: TOP_RESERVE + 6 + (mapH - WORLD.height * scale) / 2,
    };
  }

  function project(vt, x, y) {
    return { x: vt.ox + x * vt.scale, y: vt.oy + y * vt.scale };
  }

  // Inverse of project, for mouse picking.
  function toWorld(px, py) {
    const vt = chartTransform();
    return { x: (px - vt.ox) / vt.scale, y: (py - vt.oy) / vt.scale };
  }

  function paintSky(vt, time, driftX, driftY) {
    const sky = ctx.createLinearGradient(0, 0, 0, viewH);
    sky.addColorStop(0, '#070b1d');
    sky.addColorStop(0.55, '#050914');
    sky.addColorStop(1, '#03050d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, viewW, viewH);

    for (const nebula of backdropNebulae) {
      const p = project(vt, nebula.x + driftX * 6, nebula.y + driftY * 6);
      const radius = nebula.r * vt.scale;
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
      glow.addColorStop(0, hsl(nebula.hue, 70, 55, nebula.a));
      glow.addColorStop(1, hsl(nebula.hue, 70, 55, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const star of backdropStars) {
      const shift = STAR_PARALLAX[star.layer];
      const p = project(vt, star.x + driftX * shift, star.y + driftY * shift);
      const twinkle = 0.55 + 0.45 * Math.sin(time * 1.6 + star.tw);
      const alpha = 0.5 * twinkle + 0.2;
      ctx.fillStyle = star.warm
        ? `rgba(255, 226, 178, ${alpha})`
        : `rgba(200, 225, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(p.x, p.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function paintRoutes(state, vt) {
    const { chart } = state;
    for (const route of chart.routes) {
      const a = project(vt, chart.systems[route.a].x, chart.systems[route.a].y);
      const b = project(vt, chart.systems[route.b].x, chart.systems[route.b].y);
      const fromHere = route.a === state.at || route.b === state.at;
      const travelled = chart.systems[route.a].visited && chart.systems[route.b].visited;
      ctx.strokeStyle = fromHere
        ? 'rgba(110, 231, 255, 0.55)'
        : travelled
          ? 'rgba(130, 170, 230, 0.45)'
          : 'rgba(120, 155, 215, 0.26)';
      ctx.lineWidth = fromHere ? 1.6 : 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    // The plotted course: a dashed gold line to the selected neighbour.
    if (state.selected != null && state.phase === 'play') {
      const from = project(vt, chart.systems[state.at].x, chart.systems[state.at].y);
      const to = project(vt, chart.systems[state.selected].x, chart.systems[state.selected].y);
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  function paintWorldDisc(x, y, r, planet, time) {
    const kind = PLANET_TYPES[planet.type];
    const shade = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.2, x, y, r);
    shade.addColorStop(0, hsl(kind.hue, 75, 72, 1));
    shade.addColorStop(0.6, hsl(kind.hue, 65, 48, 1));
    shade.addColorStop(1, hsl(kind.hue, 60, 26, 1));
    ctx.fillStyle = shade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    if (planet.type === 'gas') {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.clip();
      ctx.fillStyle = hsl(kind.hue, 60, 62, 0.5);
      ctx.fillRect(x - r, y - r * 0.35, r * 2, r * 0.22);
      ctx.fillStyle = hsl(kind.hue, 55, 38, 0.5);
      ctx.fillRect(x - r, y + r * 0.12, r * 2, r * 0.18);
      ctx.restore();
    }

    if (planet.type === 'crystal') {
      // Rotating facet sparkles: glints orbit the disc, one extra while
      // the world is still unsurveyed (and still singing).
      const glints = planet.surveyed ? 2 : 3;
      for (let i = 0; i < glints; i += 1) {
        const ang = time * 1.4 + i * ((Math.PI * 2) / glints) + x * 0.01;
        const gx = x + Math.cos(ang) * r * 0.72;
        const gy = y + Math.sin(ang) * r * 0.72;
        const sparkle = 0.5 + 0.5 * Math.sin(time * 3 + i * 2.1);
        ctx.fillStyle = hsl(kind.hue, 80, 88, 0.35 + 0.6 * sparkle);
        ctx.beginPath();
        ctx.arc(gx, gy, Math.max(1.2, r * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (planet.ring) {
      ctx.strokeStyle = hsl(kind.hue, 50, 80, 0.75);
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

  function paintOrbits(vt, system, time, enlarged) {
    const centre = project(vt, system.x, system.y);
    system.planets.forEach((planet, i) => {
      const orbitR = (34 + i * 22) * vt.scale * (enlarged ? 1.25 : 1);
      const speed = 0.12 / (1 + i * 0.35);
      const ang = time * speed + i * 1.7 + system.id;
      const px = centre.x + Math.cos(ang) * orbitR;
      const py = centre.y + Math.sin(ang) * orbitR * 0.82;
      ctx.strokeStyle = 'rgba(150, 190, 255, 0.18)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.ellipse(centre.x, centre.y, orbitR, orbitR * 0.82, 0, 0, Math.PI * 2);
      ctx.stroke();
      paintWorldDisc(px, py, (enlarged ? 9 : 7) * vt.scale + 2, planet, time);
    });
  }

  function ringAt(p, radius, style, width) {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }

  function paintSystems(state, vt, time) {
    const { chart } = state;
    for (const system of chart.systems) {
      const p = project(vt, system.x, system.y);
      const isHere = system.id === state.at;
      const isSelected = system.id === state.selected;
      const neighbourOfHere = chart.neighbours[state.at].some((e) => e.to === system.id);
      const known = system.visited || system.scanned || (state.upgrades.scanner && neighbourOfHere);

      // Star glow, then the core.
      const glowR = system.starSize * vt.scale * 3.4;
      const glow = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, glowR);
      glow.addColorStop(0, hsl(system.hue, 90, 70, 0.5));
      glow.addColorStop(1, hsl(system.hue, 90, 60, 0));
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(p.x, p.y, glowR, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = hsl(system.hue, 85, 78, 1);
      ctx.beginPath();
      ctx.arc(p.x, p.y, Math.max(3, system.starSize * vt.scale * 0.62), 0, Math.PI * 2);
      ctx.fill();

      if (system.beacon) {
        const pulse = 1 + 0.25 * Math.sin(time * 3);
        ringAt(p, 20 * vt.scale * pulse + 6, 'rgba(255, 209, 102, 0.9)', 2);
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('CORE BEACON', p.x, p.y - 30 * vt.scale - 8);
      }

      if (system.station && known) {
        const half = 13 * vt.scale + 4;
        ctx.strokeStyle = 'rgba(140, 255, 190, 0.8)';
        ctx.lineWidth = 1.4;
        ctx.strokeRect(p.x - half, p.y - half, half * 2, half * 2);
      }
      if (isSelected) ringAt(p, 17 * vt.scale + 6, 'rgba(255, 209, 102, 0.95)', 2);
      if (isHere) ringAt(p, 22 * vt.scale + 8, 'rgba(110, 231, 255, 0.85)', 1.6);

      // Name label: visited systems always; the beacon, the selection and
      // charted neighbours of here, dimmer. Visited systems also wear
      // their sector underneath.
      if (system.visited || isSelected || system.beacon || neighbourOfHere) {
        ctx.fillStyle = system.visited ? 'rgba(225, 240, 255, 0.95)' : 'rgba(170, 200, 240, 0.8)';
        ctx.font = `${system.visited ? '600' : '400'} 11px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(system.name, p.x, p.y + 26 * vt.scale + 12);
        if (system.visited && system.sector) {
          ctx.fillStyle = 'rgba(140, 175, 220, 0.65)';
          ctx.font = '400 9px system-ui, sans-serif';
          ctx.fillText(`${system.sector} sector`, p.x, p.y + 26 * vt.scale + 24);
        }
      }
    }
    // Planet orbits: the system we are in, enlarged; the selected one,
    // smaller, when its contents are known.
    paintOrbits(vt, chart.systems[state.at], time, true);
    if (state.selected != null && state.selected !== state.at) {
      const selected = chart.systems[state.selected];
      if (selected.scanned || state.upgrades.scanner) paintOrbits(vt, selected, time, false);
    }
  }

  // Where the ship is on screen, which way it faces, how hard it burns.
  // Mid-hop it eases along the route with a gentle sideways drift; at
  // rest it hovers off the star, bobbing.
  function vesselPose(state, vt) {
    const { chart } = state;
    if (state.travel) {
      const from = chart.systems[state.travel.from];
      const to = chart.systems[state.travel.to];
      const t = Math.min(1, state.travel.t);
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const drift = Math.sin(t * Math.PI * 3) * 7 * Math.sin(t * Math.PI);
      const x = from.x + dx * eased + (-dy / len) * drift;
      const y = from.y + dy * eased + (dx / len) * drift;
      return { ...project(vt, x, y), angle: Math.atan2(dy, dx), thrust: Math.sin(t * Math.PI) };
    }
    const here = chart.systems[state.at];
    const p = project(vt, here.x, here.y);
    const bob = Math.sin(performance.now() / 900) * 2;
    return {
      x: p.x + 16,
      y: p.y - 14 + bob,
      angle: -0.6 + Math.sin(performance.now() / 1400) * 0.08,
      thrust: 0,
    };
  }

  function paintVessel(state, vt, particles) {
    const pose = vesselPose(state, vt);
    if (state.travel && pose.thrust > 0.05) {
      particles.push({
        x: pose.x - Math.cos(pose.angle) * 12,
        y: pose.y - Math.sin(pose.angle) * 12,
        vx: -Math.cos(pose.angle) * (30 + Math.random() * 30),
        vy: -Math.sin(pose.angle) * (30 + Math.random() * 30),
        life: 0.5,
        hue: 200,
      });
    }
    ctx.save();
    ctx.translate(pose.x, pose.y);
    // A soft halo so the ship reads at a glance, even shrunk on a contact sheet.
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 26);
    halo.addColorStop(0, 'rgba(110, 231, 255, 0.28)');
    halo.addColorStop(1, 'rgba(110, 231, 255, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(pose.angle);
    const shipScale = Math.max(1.15, vt.scale * 2.1);
    ctx.scale(shipScale, shipScale);
    if (pose.thrust > 0.03) {
      const flame = (10 + Math.random() * 7) * pose.thrust;
      const flameShade = ctx.createLinearGradient(-9, 0, -9 - flame, 0);
      flameShade.addColorStop(0, 'rgba(190, 240, 255, 0.95)');
      flameShade.addColorStop(0.4, 'rgba(110, 200, 255, 0.7)');
      flameShade.addColorStop(1, 'rgba(80, 140, 255, 0)');
      ctx.fillStyle = flameShade;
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
    HULL_POINTS.forEach(([hx, hy], i) => {
      if (i === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    });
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
    return pose;
  }

  function paintParticles(particles, dt) {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const particle = particles[i];
      particle.life -= dt;
      if (particle.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      ctx.fillStyle = hsl(particle.hue, 90, 75, Math.min(0.8, particle.life * 1.4));
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function paintScanRings(state, vt, pulse) {
    if (!pulse) return;
    const here = state.chart.systems[state.at];
    const centre = project(vt, here.x, here.y);
    for (let ring = 0; ring < 2; ring += 1) {
      const ringT = Math.max(0, pulse.t - ring * 0.18);
      if (ringT <= 0 || ringT > 1) continue;
      ringAt(centre, ringT * 130 * vt.scale + 10, `rgba(110, 231, 255, ${(1 - ringT) * 0.8})`, 2);
    }
  }

  function draw(state, view, dt) {
    buildBackdrop(state.chart.seed);
    const vt = chartTransform();
    const ship = state.travel ? vesselPose(state, vt) : null;
    const driftX = ship ? (ship.x - viewW / 2) / viewW : 0;
    const driftY = ship ? (ship.y - viewH / 2) / viewH : 0;
    paintSky(vt, view.time, driftX, driftY);
    paintRoutes(state, vt);
    paintSystems(state, vt, view.time);
    paintScanRings(state, vt, view.scanPulse);
    paintVessel(state, vt, view.particles);
    paintParticles(view.particles, dt);
  }

  // Title-screen backdrop: the chart dimmed under the title card.
  function drawTitleBackdrop(state, view, dt) {
    buildBackdrop(state.chart.seed);
    const vt = chartTransform();
    paintSky(vt, view.time, Math.sin(view.time * 0.05) * 0.4, Math.cos(view.time * 0.04) * 0.3);
    ctx.save();
    ctx.globalAlpha = 0.55;
    paintRoutes(state, vt);
    paintSystems(state, vt, view.time);
    ctx.restore();
    paintParticles(view.particles, dt);
  }

  return {
    resize,
    draw,
    drawTitleBackdrop,
    toWorld,
    shipScreenPos: (state) => vesselPose(state, chartTransform()),
  };
}
