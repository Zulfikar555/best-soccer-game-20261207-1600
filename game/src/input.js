// Keyboard + mouse: WASD/arrows to move, Shift to sprint, hold Space to charge a shot
// (release to shoot toward the mouse, or straight at goal), X or left-click to pass,
// Q to switch player, P pause, M mute. One `input` object is produced per frame; the world
// consumes the edge flags (pass/shootReleased/switchPlayer/tackle) in a single step.
export const ACTION_PAUSE = 'pause';
export const ACTION_MUTE = 'mute';
export const ACTION_CONFIRM = 'confirm';

export function createInput(canvas, onAction) {
  const keys = new Set();
  const state = {
    mx: 0, my: 0, sprint: false,
    shootHeld: false, shootReleased: false,
    pass: false, tackle: false, switchPlayer: false,
    aimX: undefined, aimY: undefined,
  };
  let mouseX = 0, mouseY = 0;

  function canvasPoint(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const scaleX = 1280 / rect.width, scaleY = 720 / rect.height;
    return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
  }

  function moveFromKeys() {
    let x = 0, y = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) x -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) x += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) y -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) y += 1;
    const l = Math.sqrt(x * x + y * y) || 1;
    return { x: x / l, y: y / l };
  }

  window.addEventListener('keydown', (event) => {
    if (event.repeat) { if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(event.code)) event.preventDefault(); return; }
    keys.add(event.code);
    if (event.code === 'Space') { state.shootHeld = true; event.preventDefault(); }
    if (event.code === 'KeyX') state.pass = true;
    if (event.code === 'KeyQ') state.switchPlayer = true;
    if (event.code === 'KeyC' || event.code === 'ShiftLeft' || event.code === 'ShiftRight') state.tackle = true;
    if (event.code === 'KeyP' || event.code === 'Escape') onAction(ACTION_PAUSE);
    if (event.code === 'KeyM') onAction(ACTION_MUTE);
    if (event.code === 'Enter') onAction(ACTION_CONFIRM);
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(event.code)) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
    if (event.code === 'Space') { state.shootHeld = false; state.shootReleased = true; }
  });
  canvas.addEventListener('mousemove', (event) => {
    const p = canvasPoint(event.clientX, event.clientY);
    mouseX = p.x; mouseY = p.y;
  });
  canvas.addEventListener('mousedown', (event) => {
    const p = canvasPoint(event.clientX, event.clientY);
    mouseX = p.x; mouseY = p.y;
    if (event.button === 0) state.pass = true;
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  return {
    /** Read the frame's input and clear the edge flags. */
    read() {
      const move = moveFromKeys();
      const out = {
        mx: move.x, my: move.y,
        sprint: keys.has('ShiftLeft') || keys.has('ShiftRight'),
        shootHeld: state.shootHeld,
        shootReleased: state.shootReleased,
        pass: state.pass,
        tackle: state.tackle,
        switchPlayer: state.switchPlayer,
        aimX: mouseX, aimY: mouseY,
      };
      state.shootReleased = false; state.pass = false;
      state.tackle = false; state.switchPlayer = false;
      return out;
    },
  };
}
