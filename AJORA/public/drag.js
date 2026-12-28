// Broneeringu lohistamine kalendris. Hiirega kohe, telefonis pärast lühikest vajutust.
import { time } from './core.js';

const STEP = 15;
export function draggable(box, { first, length, canDrop, onDrop }) {
  const scroller = box.querySelector('.timeline-scroll');
  let drag = null, blockClick = false;

  const lanes = () => [...box.querySelectorAll('[data-column]')];
  function begin() {
    const { block } = drag;
    drag.active = true;
    drag.ghost = document.createElement('div');
    drag.ghost.className = 'drop-place';
    drag.ghost.innerHTML = '<b></b>';
    block.classList.add('dragging');
    document.body.classList.add('is-dragging');
    navigator.vibrate?.(15);
    place();
  }
  function place() {
    const { x, y, ghost, minutes, grab, block } = drag;
    const lane = lanes().find(item => { const b = item.getBoundingClientRect(); return x >= b.left && x < b.right; });
    drag.target = null;
    ghost.remove();
    if (!lane) return;
    const bounds = lane.getBoundingClientRect();
    const raw = first + (y - grab - bounds.top) / bounds.height * length;
    const start = Math.max(first, Math.min(first + length - minutes, Math.round(raw / STEP) * STEP));
    const day = lane.dataset.day, person = Number(lane.dataset.column);
    const allowed = canDrop(Number(block.dataset.booking), day, person, start);
    ghost.classList.toggle('refused', !allowed);
    ghost.style.setProperty('top', `${(start - first) / length * 100}%`);
    ghost.style.setProperty('height', `${minutes / length * 100}%`);
    ghost.firstChild.textContent = allowed ? `${time(start)}–${time(start + minutes)}` : 'Siia ei saa';
    lane.append(ghost);
    if (allowed) drag.target = { day, person, start };
  }
  // Kui sõrm või hiir on ajatelje servas, keritakse kalendrit edasi.
  function autoScroll() {
    if (!drag?.active) return;
    const b = scroller.getBoundingClientRect(), edge = 44;
    const dx = drag.x > b.right - edge ? 5 : drag.x < b.left + edge + 30 ? -5 : 0;
    const dy = drag.y > Math.min(b.bottom, innerHeight - 70) - edge ? 5 : drag.y < b.top + 52 + edge ? -5 : 0;
    if (dx || dy) { scroller.scrollBy(dx, dy); place(); }
    requestAnimationFrame(autoScroll);
  }
  function finish(drop) {
    if (!drag) return;
    const { active, target, block, ghost, timer } = drag;
    clearTimeout(timer);
    drag = null;
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', key);
    if (!active) return;
    blockClick = true;
    setTimeout(() => { blockClick = false; }, 60);
    ghost.remove();
    block.classList.remove('dragging');
    document.body.classList.remove('is-dragging');
    if (drop && target) onDrop(Number(block.dataset.booking), target);
  }
  const start = () => { begin(); requestAnimationFrame(autoScroll); };
  function move(event) {
    if (!drag || event.pointerId !== drag.pointer) return;
    drag.x = event.clientX; drag.y = event.clientY;
    if (drag.active) { place(); return; }
    if (Math.hypot(drag.x - drag.startX, drag.y - drag.startY) < 6) return;
    if (drag.touch) finish(false); else start();
  }
  const up = event => { if (event.pointerId === drag?.pointer) finish(true); };
  const cancel = event => { if (event.pointerId === drag?.pointer) finish(false); };
  const key = event => { if (event.key === 'Escape') finish(false); };

  box.addEventListener('pointerdown', event => {
    const block = event.target.closest('[data-draggable]');
    if (!block || event.button !== 0 || drag) return;
    const touch = event.pointerType === 'touch';
    drag = { block, touch, pointer: event.pointerId, minutes: Number(block.dataset.minutes), grab: event.clientY - block.getBoundingClientRect().top, x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY, active: false };
    if (touch) drag.timer = setTimeout(start, 350);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', key);
  });
  // Lohistamise ajal ei tohi telefon lehte kerida ega brauser avada menüüd või broneeringut.
  box.addEventListener('touchmove', event => { if (drag?.active) event.preventDefault(); }, { passive: false });
  box.addEventListener('contextmenu', event => { if (event.target.closest('[data-draggable]') && drag) event.preventDefault(); });
  box.addEventListener('dragstart', event => event.preventDefault());
  box.addEventListener('click', event => { if (blockClick) { event.stopPropagation(); event.preventDefault(); } }, true);
}
