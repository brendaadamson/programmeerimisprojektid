export const dateLabel = day => day ? day.split('-').reverse().join('.') : '';

export function parseDateLabel(value) {
  if (!/^\d{2}\.\d{2}\.\d{4}$/.test(value)) return '';
  const day = value.split('.').reverse().join('-');
  const instant = new Date(`${day}T00:00:00Z`);
  return day >= '0001-01-01' && Number.isFinite(+instant) && instant.toISOString().slice(0, 10) === day ? day : '';
}

export const calendarDate = day => new Date(`${day}T00:00:00Z`);
export const calendarDay = value => value.toISOString().slice(0, 10);
export function addCalendarDays(day, amount) {
  const value = calendarDate(day);
  value.setUTCDate(value.getUTCDate() + amount);
  return calendarDay(value);
}
export const mondayOf = day => addCalendarDays(day, -((calendarDate(day).getUTCDay() + 6) % 7));
export const calendarMonthLabel = new Intl.DateTimeFormat('et-EE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
