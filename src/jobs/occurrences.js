const formatters = new Map();
const DAY_MS = 24 * 60 * 60 * 1000;

function formatterFor(timeZone) {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23'
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

function localParts(date, timeZone) {
  const values = Object.fromEntries(
    formatterFor(timeZone).formatToParts(date)
      .filter(({ type }) => type !== 'literal')
      .map(({ type, value }) => [type, Number(value)])
  );
  return {
    year: values.year,
    month: values.month,
    day: values.day,
    hour: values.hour,
    minute: values.minute,
    second: values.second
  };
}

export function localDateString(date, timeZone) {
  const parts = localParts(date, timeZone);
  return `${String(parts.year).padStart(4, '0')}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

function dateMilliseconds(dateString) {
  const [year, month, day] = dateString.split('-').map(Number);
  return Date.UTC(year, month - 1, day);
}

function dateStringFromMilliseconds(milliseconds) {
  return new Date(milliseconds).toISOString().slice(0, 10);
}

function addDays(dateString, days) {
  return dateStringFromMilliseconds(dateMilliseconds(dateString) + days * DAY_MS);
}

function daysBetween(startDate, endDate) {
  return Math.round((dateMilliseconds(endDate) - dateMilliseconds(startDate)) / DAY_MS);
}

function weekday(dateString) {
  return new Date(`${dateString}T00:00:00.000Z`).getUTCDay();
}

function matchesRecurrence(schedule, dateString) {
  if (dateString < schedule.starts_on
      || (schedule.ends_on && dateString > schedule.ends_on)) {
    return false;
  }
  if (schedule.frequency === 'daily') {
    return daysBetween(schedule.starts_on, dateString) % schedule.interval_count === 0;
  }
  if (schedule.frequency === 'weekly') {
    const weekStart = addDays(schedule.starts_on, -weekday(schedule.starts_on));
    const currentWeekStart = addDays(dateString, -weekday(dateString));
    const weekNumber = Math.floor(daysBetween(weekStart, currentWeekStart) / 7);
    return weekNumber % schedule.interval_count === 0
      && schedule.days_of_week.includes(weekday(dateString));
  }
  const starts = schedule.starts_on.split('-').map(Number);
  const current = dateString.split('-').map(Number);
  const monthNumber = (current[0] - starts[0]) * 12 + current[1] - starts[1];
  return monthNumber >= 0
    && monthNumber % schedule.interval_count === 0
    && current[2] === starts[2];
}

function sameLocalDateTime(parts, target) {
  return parts.year === target.year
    && parts.month === target.month
    && parts.day === target.day
    && parts.hour === target.hour
    && parts.minute === target.minute
    && parts.second === 0;
}

export function localDateTimeToUtc(dateString, timeString, timeZone) {
  const [year, month, day] = dateString.split('-').map(Number);
  const [hour, minute] = timeString.split(':').map(Number);
  const target = { year, month, day, hour, minute, second: 0 };
  const naiveMilliseconds = Date.UTC(year, month - 1, day, hour, minute);
  const offsets = new Set();
  for (const hours of [-36, -12, 0, 12, 36]) {
    const sample = new Date(naiveMilliseconds + hours * 60 * 60 * 1000);
    const parts = localParts(sample, timeZone);
    const localAsUtc = Date.UTC(
      parts.year, parts.month - 1, parts.day,
      parts.hour, parts.minute, parts.second
    );
    offsets.add(localAsUtc - sample.getTime());
  }

  const matches = [];
  for (const offset of offsets) {
    const candidate = new Date(naiveMilliseconds - offset);
    if (sameLocalDateTime(localParts(candidate, timeZone), target)) {
      matches.push(candidate);
    }
  }
  if (matches.length === 0) {
    const error = new RangeError(`Local time does not exist in timezone on ${dateString}`);
    error.code = 'nonexistent_local_time';
    throw error;
  }
  return matches.sort((left, right) => left - right)[0];
}

export function generateScheduleTimes(schedule, {
  now = new Date(),
  horizonDays = 90,
  limit = 1000
} = {}) {
  const firstDate = localDateString(now, schedule.time_zone);
  const endDate = localDateString(new Date(now.getTime() + horizonDays * DAY_MS), schedule.time_zone);
  const date = schedule.starts_on > firstDate ? schedule.starts_on : firstDate;
  const occurrences = [];
  const failures = [];

  for (let current = date; current <= endDate; current = addDays(current, 1)) {
    if (!matchesRecurrence(schedule, current)) continue;
    if (occurrences.length + failures.length >= limit) {
      throw new RangeError('Occurrence generation limit exceeded');
    }
    try {
      const start = localDateTimeToUtc(current, schedule.start_time, schedule.time_zone);
      const end = localDateTimeToUtc(current, schedule.end_time, schedule.time_zone);
      if (start > now) occurrences.push({ date: current, start, end });
    } catch (error) {
      if (error.code !== 'nonexistent_local_time') throw error;
      failures.push({ date: current, reason: error.code });
    }
  }
  return { occurrences, failures };
}
