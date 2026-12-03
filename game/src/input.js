// input.js — keyboard + mouse handling for Duskline Grand Prix.
// Owns key state and maps keys/clicks to game callbacks. No game logic here.
export function createInput() {
  return {
    state: {
      up: false,
      down: false,
      left: false,
      right: false,
      handbrake: false,
    },
    anyKey: false,
  };
}

const GAME_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' ',
  'Spacebar', 'KeyW', 'KeyA', 'KeyS', 'KeyD',
]);

export function bindInput(input, canvas, callbacks = {}) {
  const { onStart, onRestart, onMute } = callbacks;
  let screen = 'title';

  // main.js updates this so a canvas click only starts from the title screen.
  const api = {
    setScreen(s) { screen = s; },
  };

  function setKey(code, pressed) {
    const s = input.state;
    switch (code) {
      case 'ArrowUp':
      case 'KeyW':
        s.up = pressed;
        break;
      case 'ArrowDown':
      case 'KeyS':
        s.down = pressed;
        break;
      case 'ArrowLeft':
      case 'KeyA':
        s.left = pressed;
        break;
      case 'ArrowRight':
      case 'KeyD':
        s.right = pressed;
        break;
      case 'Space':
      case ' ':
      case 'Spacebar':
        s.handbrake = pressed;
        break;
      default:
        break;
    }
  }

  function onKeyDown(e) {
    input.anyKey = true;
    if (GAME_KEYS.has(e.code) || e.code === 'Space') e.preventDefault();
    if (e.repeat) {
      setKey(e.code, true);
      return;
    }
    setKey(e.code, true);
    switch (e.code) {
      case 'Enter':
        if (onStart) onStart();
        break;
      case 'KeyR':
        if (onRestart) onRestart();
        break;
      case 'KeyM':
        if (onMute) onMute();
        break;
      default:
        break;
    }
  }

  function onKeyUp(e) {
    setKey(e.code, false);
  }

  function onMouseDown() {
    // Clicking focuses the game and starts from the title screen.
    if (canvas && typeof canvas.focus === 'function') canvas.focus();
    if (screen === 'title' && onStart) onStart();
  }

  function onBlur() {
    // Don't leave a key stuck down when the window loses focus.
    const s = input.state;
    s.up = false;
    s.down = false;
    s.left = false;
    s.right = false;
    s.handbrake = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);
  if (canvas) canvas.addEventListener('mousedown', onMouseDown);

  return api;
}
