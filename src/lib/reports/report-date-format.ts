export type ReportDateKind = 'date' | 'datetime' | 'time';

const DEFAULT_ZONE = 'Asia/Kolkata';
const calendarDate = /^(\d{4})-(\d{2})-(\d{2})$/;
const displayDate = /^(\d{2})-(\d{2})-(\d{4})(?: (\d{2}:\d{2}(?::\d{2})?))?$/;
const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

function validCalendarDay(year: string, month: string, day: string): boolean {
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  return date.getUTCFullYear() === Number(year) && date.getUTCMonth() + 1 === Number(month) && date.getUTCDate() === Number(day);
}

export function formatReportDate(value: unknown, kind: ReportDateKind = 'date', timeZone = DEFAULT_ZONE, seconds = true): string {
  if (value == null || value === '' || value === '-') return '-';
  if (typeof value === 'object' && !(value instanceof Date)) {
    const obj = value as Record<string, unknown>;
    const raw = kind === 'date'
      ? obj.full_iso ?? obj.datejs ?? obj.datetimejs ?? obj.iso ?? obj.datetime ?? obj.timestamp
      : obj.full_iso ?? obj.datetimejs ?? obj.datetime ?? obj.iso ?? obj.timestamp ?? obj.datejs ?? obj.time;
    return raw == null ? '-' : formatReportDate(raw, kind, timeZone, seconds);
  }
  if (typeof value === 'string') {
    const input = value.trim();
    const alreadyFormatted = displayDate.exec(input);
    if (alreadyFormatted) {
      if (!validCalendarDay(alreadyFormatted[3], alreadyFormatted[2], alreadyFormatted[1])) return '-';
      if (kind === 'time') return alreadyFormatted[4] || '-';
      if (kind === 'date') return input;
      return input;
    }
    const dateOnly = calendarDate.exec(input);
    if (dateOnly && kind !== 'time') return validCalendarDay(dateOnly[1], dateOnly[2], dateOnly[3]) ? `${dateOnly[3]}-${dateOnly[2]}-${dateOnly[1]}` : '-';
    const wallTime = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}:\d{2}(?::\d{2})?)(?:\.\d+)?$/.exec(input);
    if (wallTime) {
      if (!validCalendarDay(wallTime[1], wallTime[2], wallTime[3])) return '-';
      const day = `${wallTime[3]}-${wallTime[2]}-${wallTime[1]}`;
      const time = seconds ? wallTime[4] : wallTime[4].slice(0, 5);
      return kind === 'date' ? day : kind === 'time' ? time : `${day} ${time}`;
    }
    const legacyDayFirst = /^(\d{1,2})[- ]([A-Za-z]+)[- ](\d{4})$/.exec(input);
    const legacyMonthFirst = /^([A-Za-z]+) (\d{1,2}),? (\d{4})$/.exec(input);
    if (kind === 'date' && (legacyDayFirst || legacyMonthFirst)) {
      const day = (legacyDayFirst?.[1] || legacyMonthFirst![2]).padStart(2, '0');
      const month = String(months.indexOf((legacyDayFirst?.[2] || legacyMonthFirst![1]).slice(0, 3).toLowerCase()) + 1).padStart(2, '0');
      const year = (legacyDayFirst || legacyMonthFirst)![3];
      return validCalendarDay(year, month, day) ? `${day}-${month}-${year}` : '-';
    }
    if (kind === 'time' && /^\d{1,2}:\d{2}(?::\d{2})?(?: [AP]M)?$/i.test(input)) return input;
    if (/^\d{11,15}$/.test(input)) return formatReportDate(Number(input), kind, timeZone, seconds);
    // Only parse ISO instants or unambiguous legacy month-name strings.
    if (!/^\d{4}-\d{2}-\d{2}[T ]/.test(input) && !/\b(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\b/i.test(input)) return '-';
  }
  if (typeof value !== 'string' && typeof value !== 'number' && !(value instanceof Date)) return '-';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  const parts = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone }).formatToParts(date);
  const part = (type: string) => parts.find((entry) => entry.type === type)?.value;
  const formatted = `${part('day')}-${part('month')}-${part('year')}`;
  if (kind === 'date') return formatted;
  const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', ...(seconds && { second: '2-digit' }), hourCycle: 'h23', timeZone }).format(date);
  return kind === 'time' ? time : `${formatted} ${time}`;
}
