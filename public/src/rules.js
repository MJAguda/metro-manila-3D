// Road rules that depend on the day and the hour. Change them here when MMDA changes them; hours are 24-hour times in Manila.
//   Number coding (MMDA expanded scheme): private vehicles stay off the road by the last digit of their plate, Monday to Friday.
//   Truck ban: trucks above 4,500 kg stay off the main roads, Monday to Saturday; expressways stay open. EDSA from North Avenue
//     to Magallanes is closed to them all day (that stretch is in cities/routes.json). News in April 2026 gave other hours for a
//     time (6 to 9 and 16 to 20, with food and fuel exempt); no MMDA notice of the hours in force was found.
//   Both are lifted on holidays.
export const CODING = { hours: [[7, 10], [17, 20]], digits: { 1: [1, 2], 2: [3, 4], 3: [5, 6], 4: [7, 8], 5: [9, 0] } };
export const TRUCKS = { hours: [[6, 10], [17, 22]], days: [1, 2, 3, 4, 5, 6] };
// holidays with a fixed date, month-day. Those that move and are proclaimed each year (Eid, Chinese New Year) must be added by date
const FIXED = { '1-1': 'New Year’s Day', '4-9': 'Araw ng Kagitingan', '5-1': 'Labor Day', '6-12': 'Independence Day', '8-21': 'Ninoy Aquino Day', '11-1': 'All Saints’ Day', '11-30': 'Bonifacio Day', '12-8': 'Immaculate Conception', '12-24': 'Christmas Eve', '12-25': 'Christmas Day', '12-30': 'Rizal Day', '12-31': 'New Year’s Eve' }, MOVED = {};
const easter = y => { const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return Date.UTC(y, Math.floor(n / 31) - 1, n % 31 + 1); };
export function holiday(y, m, d) { const t = Date.UTC(y, m - 1, d), e = Math.round((t - easter(y)) / 864e5); if (MOVED[`${y}-${m}-${d}`]) return MOVED[`${y}-${m}-${d}`]; if (FIXED[`${m}-${d}`]) return FIXED[`${m}-${d}`]; if (e >= -3 && e < 0) return ['Maundy Thursday', 'Good Friday', 'Black Saturday'][e + 3]; return m === 8 && d > 24 && new Date(t).getUTCDay() === 1 ? 'National Heroes Day' : null; }
const within = (H, h) => H.some(([a, b]) => h >= a && h < b);
// day: 0 Sunday to 6; h: hour with fraction; date: [year, month, day] or null for an ordinary day
export function rulesAt({ day, h, date = null }) { const free = date && holiday(...date), D = CODING.digits[day]; return { holiday: free || null, today: free ? null : D || null, digits: !free && D && within(CODING.hours, h) ? D : null, truckDay: !free && TRUCKS.days.includes(day), truck: !free && TRUCKS.days.includes(day) && within(TRUCKS.hours, h) }; }
const clock = h => `${(h + 11) % 12 + 1} ${h < 12 ? 'AM' : 'PM'}`, span = H => H.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(' and ');
export function say(r) {
  const [a, b] = r.today || [];
  return [r.holiday ? `Number coding is off: ${r.holiday}.` : !r.today ? 'No number coding on weekends.' : r.digits ? `Number coding is on: no plates ending in ${a} or ${b}.` : `Number coding is off now. Plates ending in ${a} or ${b}: ${span(CODING.hours)}.`,
    r.truck ? 'Truck ban is on: no trucks on main roads.' : r.truckDay ? `Truck ban is off now. It runs ${span(TRUCKS.hours)}, and all day on EDSA.` : `No truck ban ${r.holiday ? 'on holidays' : 'on Sundays'}, except on EDSA.`];
}
