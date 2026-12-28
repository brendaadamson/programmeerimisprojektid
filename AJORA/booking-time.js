const studioClock = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Tallinn', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
});
export const DAY_MS = 24 * 60 * 60 * 1000;
export const localNow = (at = Date.now()) => Object.fromEntries(studioClock.formatToParts(at).map(part => [part.type, part.value]));
export const today = (now = localNow()) => [now.year, now.month, now.day].join('-');

// Translate a Tallinn wall-clock start to an instant. If the clock repeats,
// the earlier occurrence owns the slot; non-existent wall-clock slots are not offered.
export function bookingStartAt(day, start) {
  const wall = Date.parse(`${day}T00:00:00Z`) + start * 60000;
  if (!Number.isFinite(wall)) return null;
  const offsets = [wall - DAY_MS, wall + DAY_MS].map(probe => {
    const p = localNow(probe);
    return Date.parse(`${today(p)}T${p.hour}:${p.minute}:00Z`) - probe;
  });
  const matches = [...new Set(offsets)].map(offset => wall - offset).filter(candidate => {
    const p = localNow(candidate);
    return today(p) === day && Number(p.hour) * 60 + Number(p.minute) === start;
  });
  return matches.length ? Math.min(...matches) : null;
}

export function canChangeAsClient(booking, now = Date.now()) {
  const start = bookingStartAt(booking.day, booking.start);
  return booking.status === 'confirmed' && !booking.paid && start !== null && start - now >= DAY_MS;
}
