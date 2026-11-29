import * as React from 'react';
import { useTranslation } from 'react-i18next';
import type { AttendanceMonth, AttendanceTotals } from '@/entities/maintenance/schemas';
import { formatCairoDay } from '@/shared/lib/cairo';
import { cn } from '@/shared/lib/cn';
import { KIND_TONE, SHOWN, cellTitle, formatRate, kindCode, type MonthSummary } from './lib';

const PINNED: { key: keyof AttendanceTotals; label: string; tone: string }[] = [
  { key: 'present', label: 'attendance.totals.present', tone: 'text-success' },
  { key: 'absent', label: 'attendance.totals.absent', tone: 'text-destructive' },
  { key: 'leave', label: 'attendance.totals.leave', tone: 'text-primary' },
  { key: 'sick', label: 'attendance.totals.sick', tone: 'text-violet-600 dark:text-violet-400' },
];
const LAST = PINNED.length - 1;

/**
 * The month as the garage marked it: workers down, days across. The name and
 * the month's totals stay put while the days scroll; the grid opens on today.
 * The foot counts who was in each day. A worker's name opens their month.
 */
export function AttendanceGrid({
  month,
  summary,
  onOpenWorker,
}: {
  month: AttendanceMonth;
  summary: MonthSummary;
  onOpenWorker: (workerId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const scroller = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    // Scroll the grid only: scrollIntoView also scrolled the page down to it.
    // A screen-space delta needs no RTL branch: +scrollLeft moves the view the
    // same way in both directions.
    const box = scroller.current;
    const today = box?.querySelector<HTMLElement>('[data-today]');
    if (!box || !today) return;
    const b = box.getBoundingClientRect();
    const d = today.getBoundingClientRect();
    box.scrollLeft += d.left + d.width / 2 - (b.left + b.width / 2);
  }, [month.month]);

  // The name always stays put; the totals join it from tablet width up (on a
  // phone they would cover every day).
  const pinned = 'sticky z-10 bg-card';
  const pinnedWide = 'bg-card md:sticky md:z-10';
  const at = (rem: number): React.CSSProperties => ({ insetInlineStart: `${rem}rem` });

  return (
    <div ref={scroller} className="overflow-x-auto rounded-lg border bg-card">
      <table className="w-full border-separate border-spacing-0 text-xs">
        <thead>
          <tr>
            <th
              scope="col"
              className={cn(
                pinned,
                'start-0 z-20 w-32 min-w-32 border-b px-3 py-2 text-start font-semibold md:w-44 md:min-w-44',
              )}
            >
              {t('attendance.worker')}
            </th>
            {PINNED.map((c, i) => (
              <th
                key={c.key}
                scope="col"
                style={at(11 + i * 3.5)}
                className={cn(
                  pinnedWide,
                  'w-14 min-w-14 border-b px-1 py-2 text-center font-medium md:z-20',
                  i === LAST && 'border-e-2',
                )}
              >
                {t(c.label)}
              </th>
            ))}
            {month.days.map((d) => (
              <th
                key={d.date}
                scope="col"
                data-today={d.is_today || undefined}
                className={cn(
                  'min-w-8 border-b px-0.5 py-1.5 text-center font-medium tabular-nums',
                  d.is_today && 'text-primary',
                )}
              >
                <div className="text-[10px] font-normal text-muted-foreground">
                  {t(`attendance.weekdayShort.${d.weekday}`)}
                </div>
                {d.day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {summary.workers.map(({ worker: w, rate }) => (
            <tr key={w.worker_id}>
              <th
                scope="row"
                className={cn(pinned, 'start-0 w-32 min-w-32 border-b p-0 md:w-44 md:min-w-44')}
              >
                <button
                  type="button"
                  onClick={() => onOpenWorker(w.worker_id)}
                  aria-label={t('attendance.openWorker', { name: w.name })}
                  className="block w-full px-3 py-1.5 text-start transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                >
                  <span className="block max-w-28 truncate text-sm font-medium text-primary underline-offset-2 [unicode-bidi:plaintext] hover:underline md:max-w-40">
                    {w.name}
                  </span>
                  {w.job && (
                    <span className="block max-w-28 truncate text-[11px] font-normal text-muted-foreground [unicode-bidi:plaintext] md:max-w-40">
                      {w.job}
                    </span>
                  )}
                </button>
              </th>
              {PINNED.map((c, i) => (
                <td
                  key={c.key}
                  style={at(11 + i * 3.5)}
                  className={cn(
                    pinnedWide,
                    'border-b px-1 text-center text-sm font-semibold tabular-nums',
                    w.totals[c.key] > 0 ? c.tone : 'text-muted-foreground/50',
                    i === LAST && 'border-e-2',
                  )}
                >
                  {w.totals[c.key] > 0 ? w.totals[c.key] : '—'}
                  {/* The rate rides under the present count: one column fewer to pin. */}
                  {c.key === 'present' && (
                    <span
                      className="block text-[10px] font-normal text-muted-foreground"
                      title={t('attendance.rate')}
                    >
                      {formatRate(rate)}
                    </span>
                  )}
                </td>
              ))}
              {w.cells.map((c, i) => {
                const d = month.days[i];
                const title =
                  c.kind === 'future'
                    ? undefined
                    : cellTitle(c, formatCairoDay(d.date, lang), t, lang);
                return (
                  <td key={d.date} className="border-b p-0.5 text-center">
                    <span
                      title={title}
                      aria-label={title ? `${w.name} — ${title}` : undefined}
                      className={cn(
                        'relative grid h-8 min-w-7 place-items-center rounded-md text-xs font-semibold',
                        KIND_TONE[c.kind] ?? '',
                        d.is_today && c.kind !== 'future' && 'ring-2 ring-primary/50',
                      )}
                    >
                      {kindCode(c.kind, t)}
                      {c.note && (
                        <span
                          aria-hidden="true"
                          className="absolute end-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-warning"
                        />
                      )}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row" className={cn(pinned, 'start-0 px-3 py-2 text-start font-semibold')}>
              {t('attendance.total')}
            </th>
            {PINNED.map((c, i) => (
              <td
                key={c.key}
                style={at(11 + i * 3.5)}
                className={cn(
                  pinnedWide,
                  'px-1 py-2 text-center text-sm font-semibold tabular-nums',
                  i === LAST && 'border-e-2',
                )}
              >
                {month.totals[c.key]}
                {c.key === 'present' && (
                  <span className="block text-[10px] font-normal text-muted-foreground">
                    {formatRate(summary.rate)}
                  </span>
                )}
              </td>
            ))}
            {summary.perDay.map((n, i) => {
              const title =
                n.due > 0
                  ? t('attendance.presentOfDue', { present: n.present, due: n.due })
                  : undefined;
              return (
                <td
                  key={month.days[i].date}
                  title={title}
                  aria-label={title}
                  className="px-0.5 py-2 text-center font-medium tabular-nums text-muted-foreground"
                >
                  {n.due > 0 ? n.present : ''}
                </td>
              );
            })}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

/** The key under the grid. */
export function AttendanceLegend() {
  const { t } = useTranslation();
  return (
    <ul
      className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground"
      aria-label={t('attendance.legend')}
    >
      {SHOWN.map((k) => (
        <li key={k} className="inline-flex items-center gap-1.5">
          <span
            className={cn(
              'grid h-6 w-6 place-items-center rounded text-[11px] font-semibold',
              KIND_TONE[k],
            )}
            aria-hidden="true"
          >
            {kindCode(k, t)}
          </span>
          {t(`attendance.status.${k}`)}
        </li>
      ))}
      <li className="inline-flex items-center gap-1.5">
        <span
          className="relative grid h-6 w-6 place-items-center rounded bg-muted"
          aria-hidden="true"
        >
          <span className="absolute end-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-warning" />
        </span>
        {t('attendance.hasNote')}
      </li>
      <li>{t('attendance.footNote')}</li>
    </ul>
  );
}
