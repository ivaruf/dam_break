// Unified mouse/touch/keyboard input. FABLE owns.
// Emits (see ARCHITECTURE.md §6):
//   input:down/move/up {x, y, px, py, id, button, cancel}
//   input:pan {dx, dy}   (screen px)
//   input:zoom {px, py, factor}
//   input:key {key, code}
// Single pointer → down/move/up (builder decides meaning).
// Two-finger touch → pan + pinch zoom. Middle-mouse drag → pan. Wheel → zoom.

import { emit } from './events.js';

// :focus-visible is what the browser shows a ring for: reached by keyboard.
// An engine without it throws on the selector, and keeps the game's Space.
function keyboardFocused(el) {
  try {
    return el.matches(':focus-visible');
  } catch {
    return false;
  }
}

export function initInput(canvas, camera) {
  const pointers = new Map(); // pointerId -> {px, py, button}
  let gesture = null;         // 'single' | 'pinch' | 'midpan'

  function world(px, py) {
    const [x, y] = camera.screenToWorld(px, py);
    return { x, y, px, py };
  }

  function pos(e) {
    const r = canvas.getBoundingClientRect();
    return [
      (e.clientX - r.left) * (canvas.width / r.width),
      (e.clientY - r.top) * (canvas.height / r.height),
    ];
  }

  canvas.addEventListener('pointerdown', (e) => {
    try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic events */ }
    const [px, py] = pos(e);
    pointers.set(e.pointerId, { px, py, button: e.button });

    if (pointers.size === 2) {
      // second finger: cancel any in-progress build gesture, start pinch
      if (gesture === 'single') {
        const p = world(px, py);
        emit('input:up', { ...p, id: e.pointerId, button: 0, cancel: true });
      }
      gesture = 'pinch';
    } else if (pointers.size === 1) {
      if (e.button === 1) {
        gesture = 'midpan';
      } else {
        gesture = 'single';
        emit('input:down', { ...world(px, py), id: e.pointerId, button: e.button, cancel: false, ptype: e.pointerType || 'mouse' });
      }
    }
    e.preventDefault();
  });

  canvas.addEventListener('pointermove', (e) => {
    const rec = pointers.get(e.pointerId);
    const [px, py] = pos(e);

    if (!rec) { // hover
      emit('input:move', { ...world(px, py), id: e.pointerId, button: -1, cancel: false, hover: true, ptype: e.pointerType || 'mouse' });
      return;
    }

    if (gesture === 'pinch' && pointers.size === 2) {
      const ids = [...pointers.keys()];
      const other = pointers.get(ids[0] === e.pointerId ? ids[1] : ids[0]);
      const beforeMidX = (rec.px + other.px) / 2, beforeMidY = (rec.py + other.py) / 2;
      const beforeDist = Math.hypot(rec.px - other.px, rec.py - other.py) || 1;
      rec.px = px; rec.py = py;
      const midX = (rec.px + other.px) / 2, midY = (rec.py + other.py) / 2;
      const dist = Math.hypot(rec.px - other.px, rec.py - other.py) || 1;
      emit('input:pan', { dx: midX - beforeMidX, dy: midY - beforeMidY });
      const f = dist / beforeDist;
      if (Math.abs(f - 1) > 0.002) emit('input:zoom', { px: midX, py: midY, factor: f });
      return;
    }

    if (gesture === 'midpan') {
      emit('input:pan', { dx: px - rec.px, dy: py - rec.py });
      rec.px = px; rec.py = py;
      return;
    }

    rec.px = px; rec.py = py;
    if (gesture === 'single') {
      emit('input:move', { ...world(px, py), id: e.pointerId, button: rec.button, cancel: false, hover: false, ptype: e.pointerType || 'mouse' });
    }
  });

  function release(e, cancel) {
    const rec = pointers.get(e.pointerId);
    if (!rec) return;
    pointers.delete(e.pointerId);
    const [px, py] = pos(e);
    if (gesture === 'single') {
      emit('input:up', { ...world(px, py), id: e.pointerId, button: rec.button, cancel, ptype: e.pointerType || 'mouse' });
    }
    gesture = pointers.size >= 2 ? 'pinch' : pointers.size === 1 ? gesture : null;
    if (pointers.size === 0) gesture = null;
  }

  canvas.addEventListener('pointerup', (e) => release(e, false));
  canvas.addEventListener('pointercancel', (e) => release(e, true));

  canvas.addEventListener('wheel', (e) => {
    const [px, py] = pos(e);
    emit('input:zoom', { px, py, factor: Math.exp(-e.deltaY * 0.0012) });
    e.preventDefault();
  }, { passive: false });

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    const t = e.target;
    // A focused field keeps its keys — except Escape, which is the hub's "one
    // step back" from anywhere, a focused volume fader included.
    const field = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT');
    if (field && e.key !== 'Escape') return;
    // Space on a button the keyboard focused is that button's own press (as in
    // maxgear): swallowing it made every menu mouse-only for a keyboard player.
    // A button only clicked with the mouse keeps focus too, but not
    // :focus-visible, and there Space still lets the flood go.
    if (e.key === ' ' && t && t.tagName === 'BUTTON' && keyboardFocused(t)) return;
    // Escape's default is swallowed as well as Space's: game.js gives it a
    // meaning on every screen, and the press must do that one thing only.
    if (e.key === ' ' || e.key === 'Escape') e.preventDefault();
    // A held Escape auto-repeats, and each repeat is one more step back: two
    // would open the pause menu and shut it again, three would walk from a
    // panel clean out of the game. One press, one step. The same for Space,
    // which would toggle the flood ~30 times a second, and R, which would
    // restart on every repeat.
    if (e.repeat && (e.key === 'Escape' || e.key === ' ' || e.key === 'r' || e.key === 'R')) return;
    emit('input:key', { key: e.key, code: e.code });
  });
}
