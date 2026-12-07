import { cx } from '@/shared/ui'
import { STATUS_LABELS, type RouteStatus } from '../model/types'

const STATUS_COLOR: Record<RouteStatus, string> = {
  planned: 'bg-slate-300',
  started: 'bg-green-700',
  paused: 'bg-amber-500',
  completed: 'bg-go-500',
}

export function Status({ status }: { status: RouteStatus }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={cx('size-3 rounded-full', STATUS_COLOR[status])} />
      {STATUS_LABELS[status]}
    </span>
  )
}
