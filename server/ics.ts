import type { CalendarEventItem } from '../shared/types';

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsDateTime(dateStr: string, timeStr?: string): string {
  const cleanDate = dateStr.replace(/-/g, '');
  if (!timeStr) {
    return cleanDate;
  }
  const [hh, mm] = timeStr.split(':');
  return `${cleanDate}T${(hh || '09').padStart(2, '0')}${(mm || '00').padStart(2, '0')}00`;
}

export function buildCalendarIcs(events: CalendarEventItem[], profileName: string): string {
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//DEEP PROFILE//Mental Wellness Calendar//RU',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`DEEP PROFILE — ${profileName}`)}`,
  ];

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

  for (const ev of events) {
    const isAllDay = !ev.time;
    const dtStart = formatIcsDateTime(ev.date, ev.time);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@deep-profile.local`);
    lines.push(`DTSTAMP:${stamp}`);
    if (isAllDay) {
      lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    } else {
      lines.push(`DTSTART:${dtStart}`);
    }

    if (ev.recurrence === 'daily') {
      lines.push('RRULE:FREQ=DAILY');
    } else if (ev.recurrence === 'weekdays') {
      lines.push('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR');
    } else if (ev.recurrence === 'weekly') {
      lines.push('RRULE:FREQ=WEEKLY');
    }

    lines.push(`SUMMARY:${escapeIcsText(ev.title)}`);
    const statusLabel = ev.completed ? '[Выполнено] ' : '';
    if (ev.notes || statusLabel) {
      lines.push(`DESCRIPTION:${escapeIcsText(`${statusLabel}${ev.notes || ''}`.trim())}`);
    }
    lines.push(`STATUS:${ev.completed ? 'COMPLETED' : 'CONFIRMED'}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
