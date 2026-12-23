import * as React from 'react';
import { cn } from 'cn';

export function Card({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn('bg-card rounded-xl border p-5 shadow-xs', className)}
      {...props}
    />
  );
}
