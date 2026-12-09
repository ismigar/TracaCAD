import { epochMilliseconds } from './gh-date.js'

// IDs are the known on-disk selector values, not .NET's internal enum.
export const calendars = Object.freeze([
  [0, 'Gregorian', true], [1, 'Julian', true], [2, 'Hebrew', false],
  [3, 'Persian', false], [4, 'Um al-Qura', false], [5, 'Thai Buddhist', true],
  [6, 'Hijri', false], [10, 'Chinese Lunisolar', false], [11, 'Japanese (Reiwa)', true],
  [12, 'Japanese Lunisolar', false], [13, 'Korean (Dangun)', true],
  [14, 'Korean Lunisolar', false], [15, 'Taiwan (ROC)', true], [16, 'Taiwan Lunisolar', false],
].map(([id, name, supported]) => Object.freeze({ id, name, supported })))
const byId = new Map(calendars.map((entry) => [entry.id, entry]))
const dayMillis = 864e5

export function solarGregorian(y, m, d) {
  if (![y,m,d].every(Number.isInteger) || y<1 || y>9999 || m<1 || m>12 || d<1 || d>31) return null
  const utc = new Date(0)
  utc.setUTCFullYear(y, m - 1, d)
  return utc.getUTCMonth() === m - 1 ? (utc.getTime() + epochMilliseconds) / dayMillis : null
}

function solarJulian(y, m, d) {
  if (![y,m,d].every(Number.isInteger) || y<1 || y>9999 || m<1 || m>12 || d<1) return null
  const lengths = [31, y % 4 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  if (d > lengths[m - 1]) return null
  // Gregorian 0001-01-01 (day 0) corresponds to Julian 0001-01-03.
  const prior = y - 1
  return prior * 365 + Math.floor(prior / 4) + lengths.slice(0, m - 1).reduce((a,b) => a+b, 0) + d - 3
}

export function publicCalendarDay(y, m, d, id) {
  const spec = byId.get(id)
  if (!spec?.supported)
    throw Error('Calendari no verificat en aquesta edició · ' + (spec?.name ?? ('codi ' + id)) +
      '. Es conserva el valor original; obre’l a Rhino/Grasshopper per recalcular.')
  if (!Number.isInteger(y) || y < 1) return null
  switch (id) {
    case 0: return solarGregorian(y, m, d)
    case 1: return solarJulian(y, m, d)
    case 5: return solarGregorian(y - 543, m, d)
    case 11:
      if (y === 1 && m < 5) return null
      return solarGregorian(y + 2018, m, d)
    case 13: return solarGregorian(y - 2333, m, d)
    case 15: return solarGregorian(y + 1911, m, d)
  }
}
