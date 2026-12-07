import { cx } from '@/shared/ui'
import { VISIT_LABELS, type VisitStatus } from '../model/types'

/** Map pins and timeline blocks need the colour as a value. */
export const VISIT_COLORS: Record<VisitStatus, string> = {
  pending: '#60a5fa',
  done: '#5f9024',
  failed: '#dc2626',
  skipped: '#d97706',
}

export function VisitBadge({ status, className }: { status: VisitStatus; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5', className)}>
      <span className="size-3 shrink-0 rounded-full" style={{ backgroundColor: VISIT_COLORS[status] }} />
      {VISIT_LABELS[status]}
    </span>
  )
}
