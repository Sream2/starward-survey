// Mouse, touch and keyboard: click (or tap) a neighbouring system to plot a
// course, Enter to fly it; S scans, number keys survey planets, M mutes.
// Input only translates intent — every rule lives in state.js. Optional hooks
// (help, mute) are called only when main.js provides them.
export function attachInput(canvas, renderer, hooks) {
  function pickSystem(event) {
    const rect = canvas.getBoundingClientRect();
    const world = renderer.toWorld(event.clientX - rect.left, event.clientY - rect.top);
    return hooks.pickAt(world.x, world.y);
  }

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return; // hover is a mouse idea
    hooks.hover(pickSystem(event));
  });

  canvas.addEventListener('click', (event) => {
    const id = pickSystem(event);
    if (id != null) hooks.select(id);
  });

  canvas.addEventListener('dblclick', (event) => {
    const id = pickSystem(event);
    if (id != null) hooks.travel(id);
  });

  // Touch: a tap plots the course, a second tap on the same system flies it —
  // the touch equivalent of click + double-click, with a short memory.
  let lastTap = { id: null, at: 0 };
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch') return;
    const id = pickSystem(event);
    if (id == null) return;
    const now = performance.now();
    if (lastTap.id === id && now - lastTap.at < 450) {
      hooks.travel(id);
      lastTap = { id: null, at: 0 };
    } else {
      hooks.select(id);
      lastTap = { id, at: now };
    }
  });

  globalThis.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    const key = event.key;
    if (key === 'Enter') hooks.confirm();
    else if (key === 'Escape') hooks.select(null);
    else if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'Tab') {
      event.preventDefault();
      hooks.cycle(1);
    } else if (key === 'ArrowLeft' || key === 'ArrowUp') hooks.cycle(-1);
    else if (key === 's' || key === 'S') hooks.scan();
    else if (key >= '1' && key <= '4') hooks.survey(Number(key) - 1);
    else if (key === 'f' || key === 'F') hooks.buyFuel();
    else if (key === 'r' || key === 'R') hooks.repair();
    else if (key === 'm' || key === 'M') hooks.mute?.();
    else if (key === '?') hooks.help?.();
  });
}
