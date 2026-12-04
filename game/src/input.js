// Translating hands into intent.
// Mouse, touch and keyboard all funnel into the same hook calls; every
// rule about what an intent may do lives in state.js. Optional hooks
// (mute, help) fire only when the caller supplies them.

const DOUBLE_TAP_MS = 450;

export function attachInput(canvas, renderer, hooks) {
  const systemAtPointer = (event) => {
    const bounds = canvas.getBoundingClientRect();
    const world = renderer.toWorld(event.clientX - bounds.left, event.clientY - bounds.top);
    return hooks.pickAt(world.x, world.y);
  };

  canvas.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return; // hover is a mouse idea
    hooks.hover(systemAtPointer(event));
  });

  canvas.addEventListener('click', (event) => {
    const id = systemAtPointer(event);
    if (id != null) hooks.select(id);
  });

  canvas.addEventListener('dblclick', (event) => {
    const id = systemAtPointer(event);
    if (id != null) hooks.travel(id);
  });

  // Touch has no double-click, so a second tap on the same system inside
  // the window means "fly it"; the first tap only plots the course.
  let lastTap = { id: null, at: 0 };
  canvas.addEventListener('pointerup', (event) => {
    if (event.pointerType !== 'touch') return;
    const id = systemAtPointer(event);
    if (id == null) return;
    const now = performance.now();
    const isSecondTap = lastTap.id === id && now - lastTap.at < DOUBLE_TAP_MS;
    if (isSecondTap) {
      hooks.travel(id);
      lastTap = { id: null, at: 0 };
    } else {
      hooks.select(id);
      lastTap = { id, at: now };
    }
  });

  globalThis.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    switch (event.key) {
      case 'Enter':
        hooks.confirm();
        break;
      case 'Escape':
        hooks.select(null);
        break;
      case 'ArrowRight':
      case 'ArrowDown':
      case 'Tab':
        event.preventDefault();
        hooks.cycle(1);
        break;
      case 'ArrowLeft':
      case 'ArrowUp':
        hooks.cycle(-1);
        break;
      case 's':
      case 'S':
        hooks.scan();
        break;
      case '1':
      case '2':
      case '3':
      case '4':
        hooks.survey(Number(event.key) - 1);
        break;
      case 'f':
      case 'F':
        hooks.buyFuel();
        break;
      case 'r':
      case 'R':
        hooks.repair();
        break;
      case 'm':
      case 'M':
        hooks.mute?.();
        break;
      case '?':
        hooks.help?.();
        break;
      default:
        break;
    }
  });
}
