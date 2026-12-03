// The "Quando" column: `dd/mm HH:mm` in the user's time zone (E10-34). The detail and the tooltip show the full date.

const shortFormat = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** "10/12 13:55"; empty if the date is invalid (the table shows "—"). */
export function shortDateTime(iso: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return '';
  const parts = shortFormat.formatToParts(when);
  const value = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? '';
  return `${value('day')}/${value('month')} ${value('hour')}:${value('minute')}`;
}
