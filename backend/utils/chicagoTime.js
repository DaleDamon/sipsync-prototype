// The restaurants and their guests are in Chicago; the server's clock is UTC.
const FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Chicago', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

// { day: '2026-12-23', hour: 22, time: '22:41:05' }
const chicago = (date) => {
  const p = Object.fromEntries(FORMAT.formatToParts(date).map(({ type, value }) => [type, value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), time: `${p.hour}:${p.minute}:${p.second}` };
};

// The moment a Chicago day begins. Midnight there is 05:00 or 06:00 UTC.
const startOfDay = (day) => {
  for (const hour of ['05', '06']) {
    const at = new Date(`${day}T${hour}:00:00Z`);
    const local = chicago(at);
    if (local.day === day && local.hour === 0) return at;
  }
  return new Date(NaN);
};

const nextDay = (day) => new Date(Date.parse(`${day}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ?from=&to= as whole Chicago days, both included. Defaults to the last 30 days.
const dayRange = ({ from, to } = {}, now = new Date()) => {
  const last = DAY.test(to) ? to : chicago(now).day;
  const first = DAY.test(from) ? from : chicago(new Date(now.getTime() - 30 * 86400000)).day;
  return { fromDate: startOfDay(first), toDate: new Date(startOfDay(nextDay(last)).getTime() - 1) };
};

module.exports = { chicago, dayRange };
