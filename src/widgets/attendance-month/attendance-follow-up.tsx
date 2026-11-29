import { useTranslation } from 'react-i18next';
import { CheckCircle2, ClipboardList, MessageSquareText } from 'lucide-react';
import type { AttendanceMonth } from '@/entities/maintenance/schemas';
import { formatCairoDay, formatCairoDayShort } from '@/shared/lib/cairo';
import { cn } from '@/shared/lib/cn';
import { CollapsibleSection } from '@/shared/ui/collapsible-section';
import { KIND_TONE, markedDays, type MonthSummary } from './lib';

function WorkerLink({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="max-w-full truncate rounded text-start font-medium text-primary underline-offset-2 [unicode-bidi:plaintext] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {name}
    </button>
  );
}

/**
 * What the office has to chase the garage for: past days nobody marked, and
 * check-ins that were never closed. Today is left out: it is not over.
 */
export function AttendanceFollowUp({
  summary,
  onOpenWorker,
}: {
  summary: MonthSummary;
  onOpenWorker: (workerId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const lists = [
    {
      key: 'unmarked',
      label: t('attendance.followUp.unmarked'),
      pick: (s: MonthSummary['workers'][number]) => s.unmarkedBefore,
    },
    {
      key: 'noCheckOut',
      label: t('attendance.noCheckOut'),
      pick: (s: MonthSummary['workers'][number]) => s.noCheckOut,
    },
  ]
    .map((l) => ({ ...l, rows: summary.workers.filter((s) => l.pick(s).length > 0) }))
    .filter((l) => l.rows.length > 0);

  return (
    <CollapsibleSection
      alwaysOpen
      icon={<ClipboardList className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      title={<h2 className="text-sm font-semibold">{t('attendance.followUp.title')}</h2>}
    >
      {lists.length === 0 ? (
        <p className="flex items-center gap-2 p-3 text-sm text-muted-foreground">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
          {t('attendance.followUp.none')}
        </p>
      ) : (
        <div className="grid gap-4 p-3">
          {lists.map((l) => (
            <section key={l.key} aria-label={l.label}>
              <h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{l.label}</h3>
              <ul className="grid gap-1.5 text-sm">
                {l.rows.map((s) => {
                  const dates = l.pick(s);
                  return (
                    <li key={s.worker.worker_id} className="flex min-w-0 items-baseline gap-2">
                      <WorkerLink
                        name={s.worker.name}
                        onClick={() => onOpenWorker(s.worker.worker_id)}
                      />
                      <span
                        className="min-w-0 truncate text-xs text-muted-foreground"
                        title={dates.map((d) => formatCairoDay(d, lang)).join(' · ')}
                      >
                        <span className="font-semibold tabular-nums text-foreground">
                          {dates.length}
                        </span>
                        {' · '}
                        {dates
                          .map((d) => formatCairoDayShort(d, lang))
                          .join(lang.startsWith('ar') ? '، ' : ', ')}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
}

/** Every note the garage left this month, newest first. */
export function AttendanceNotes({
  month,
  onOpenWorker,
}: {
  month: AttendanceMonth;
  onOpenWorker: (workerId: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const notes = markedDays(month).filter((d) => d.cell.note);
  if (notes.length === 0) return null;

  return (
    <CollapsibleSection
      icon={<MessageSquareText className="h-4 w-4 text-muted-foreground" aria-hidden="true" />}
      title={
        <h2 className="text-sm font-semibold">
          {t('attendance.notes')}{' '}
          <span className="font-normal text-muted-foreground">({notes.length})</span>
        </h2>
      }
    >
      <ol className="divide-y">
        {notes.map((n) => (
          <li key={`${n.worker.worker_id}-${n.date}`} className="grid gap-0.5 px-3 py-2 text-sm">
            <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <span className="text-muted-foreground">{formatCairoDay(n.date, lang)}</span>
              <WorkerLink name={n.worker.name} onClick={() => onOpenWorker(n.worker.worker_id)} />
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 text-[11px] font-medium',
                  KIND_TONE[n.cell.kind],
                )}
              >
                {t(`attendance.status.${n.cell.kind}`)}
              </span>
            </div>
            <p dir="auto" className="whitespace-pre-line">
              {n.cell.note}
            </p>
            {n.cell.marked_by && (
              <p className="text-[11px] text-muted-foreground">
                {t('attendance.markedBy', { name: n.cell.marked_by })}
              </p>
            )}
          </li>
        ))}
      </ol>
    </CollapsibleSection>
  );
}
