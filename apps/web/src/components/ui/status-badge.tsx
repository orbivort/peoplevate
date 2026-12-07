import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type Status = 'Active' | 'Probation' | 'On Leave' | 'Terminated' | 'New Hire';

const statusConfig: Record<Status, { variant: string; dot: string }> = {
  Active: { variant: 'border-transparent bg-accent-100 text-accent-800', dot: 'bg-accent-500' },
  Probation: { variant: 'border-transparent bg-info-100 text-info-700', dot: 'bg-info-500' },
  'On Leave': {
    variant: 'border-transparent bg-warning-100 text-warning-800',
    dot: 'bg-warning-500',
  },
  Terminated: { variant: 'border-transparent bg-danger-100 text-danger-700', dot: 'bg-danger-500' },
  'New Hire': { variant: 'border-transparent bg-ink-100 text-ink-700', dot: 'bg-ink-400' },
};

export function StatusBadge({
  status,
  className,
}: {
  status: Status | (string & {});
  className?: string;
}) {
  const config = statusConfig[status as Status] ?? statusConfig['New Hire'];
  return (
    <Badge className={cn(config.variant, 'gap-1.5 capitalize', className)}>
      <span className={cn('size-1.5 rounded-full', config.dot)} />
      {status}
    </Badge>
  );
}
