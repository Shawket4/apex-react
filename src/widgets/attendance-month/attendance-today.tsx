import { useTranslation } from 'react-i18next';
import { formatCairoDay, formatCairoTime } from '@/shared/lib/cairo';
import { cn } from '@/shared/lib/cn';
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/ui/card';
import { KIND_TONE, TODAY_GROUPS, type TodayBoard, type TodayEntry, type TodayGroup } from './lib';

const TONE: Record<TodayGroup, string> = {
  in: KIND_TONE.present,
  left: 'bg-muted text-muted-foreground',
  absent: KIND_TONE.absent,
  leave: KIND_TONE.leave,
  sick: KIND_TONE.sick,
  unmarked: KIND_TONE.unmarked,
};

/** The time that goes with a name: since when they are in, or when they left. */
function when(g: TodayGroup, e: TodayEntry, lang: string): string | null {
  if (g === 'in' && e.cell.check_in_at) return formatCairoTime(e.cell.check_in_at, lang);
  if (g === 'left' && e.cell.check_out_at) return formatCairoTime(e.cell.check_out_at, lang);
  return null;
}

/** Who is at the garage right now, and where everyone else stands today. */
export function AttendanceToday({
  board,
  onOpenWorker,
}: {
  board: TodayBoard;
  onOpenWorker: (workerId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const shown = TODAY_GROUPS.filter((g) => board.groups[g].length > 0);
  if (shown.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">
          {t('attendance.today.title', { date: formatCairoDay(board.date, lang) })}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((g) => (
          <section key={g} aria-labelledby={`today-${g}`} className="min-w-0">
            <h3
              id={`today-${g}`}
              className="mb-1.5 flex items-center gap-2 text-xs font-medium text-muted-foreground"
            >
              <span
                className={cn(
                  'grid h-5 min-w-5 place-items-center rounded px-1 text-[11px] font-semibold tabular-nums',
                  TONE[g],
                )}
              >
                {board.groups[g].length}
              </span>
              {t(`attendance.today.${g}`)}
            </h3>
            <ul className="flex flex-wrap gap-1.5">
              {board.groups[g].map((e) => {
                const time = when(g, e, lang);
                return (
                  <li key={e.worker.worker_id}>
                    <button
                      type="button"
                      onClick={() => onOpenWorker(e.worker.worker_id)}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <span className="truncate [unicode-bidi:plaintext]">{e.worker.name}</span>
                      {time && (
                        <bdi className="shrink-0 tabular-nums text-muted-foreground">{time}</bdi>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
