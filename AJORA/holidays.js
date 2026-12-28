// Eesti riigipühad ja rahvuspüha. Kindla kuupäevaga pühad on loendis,
// ülestõusmispühade järgi liikuvad pühad arvutatakse iga aasta jaoks eraldi.
const FIXED = {
  '01-01': 'Uusaasta', '02-24': 'Iseseisvuspäev', '05-01': 'Kevadpüha', '06-23': 'Võidupüha',
  '06-24': 'Jaanipäev', '08-20': 'Taasiseseisvumispäev', '12-24': 'Jõululaupäev',
  '12-25': 'Esimene jõulupüha', '12-26': 'Teine jõulupüha'
};

// Gregoriuse kalendri ülestõusmispüha (Meeuse'i/Jonesi/Butcheri algoritm).
function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const n = h + l - 7 * m + 114;
  return Date.UTC(year, Math.floor(n / 31) - 1, n % 31 + 1);
}

export function holidayName(day) {
  const fixed = FIXED[day.slice(5)];
  if (fixed) return fixed;
  const offset = (Date.parse(day + 'T00:00:00Z') - easterSunday(Number(day.slice(0, 4)))) / 86400000;
  return { '-2': 'Suur reede', 0: 'Ülestõusmispühade 1. püha', 49: 'Nelipühade 1. püha' }[offset] ?? null;
}
