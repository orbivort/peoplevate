import { cva, type VariantProps } from 'class-variance-authority';
import * as React from 'react';

import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-ink-900 text-ink-50',
        secondary: 'border-transparent bg-ink-100 text-ink-700',
        outline: 'border-ink-300 text-ink-700',
        accent: 'border-transparent bg-accent-100 text-accent-800',
        success: 'border-transparent bg-accent-100 text-accent-800',
        warning: 'border-transparent bg-warning-100 text-warning-800',
        danger: 'border-transparent bg-danger-100 text-danger-700',
        info: 'border-transparent bg-info-100 text-info-700',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  },
);

function Badge({
  className,
  variant,
  ...props
}: React.ComponentProps<'span'> & VariantProps<typeof badgeVariants>) {
  return (
    <span data-slot="badge" className={cn(badgeVariants({ variant }), className)} {...props} />
  );
}

export { Badge };
