import {
  Box,
  FileText,
  PackageSearch,
  ScanSearch,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import { Card } from './ui/card';

/** The six steps from a package name to a private report. */
export const STEPS = [
  {
    icon: PackageSearch,
    title: 'Fetch safely',
    short: 'Download one exact version and unpack it without running its code.',
  },
  {
    icon: ScanSearch,
    title: 'Scan',
    short:
      'CodeQL follows untrusted input to writes that could change every object.',
  },
  {
    icon: Sparkles,
    title: 'Triage',
    short: 'A local model says which findings to read first, and why.',
  },
  {
    icon: Box,
    title: 'Reproduce',
    short: 'You write the test and run it in a container without network.',
  },
  {
    icon: UserCheck,
    title: 'Decide',
    short: 'Confirming is possible only after the sandbox observed the bug.',
  },
  {
    icon: FileText,
    title: 'Report',
    short: 'Draft a private report to the maintainer, with a checklist.',
  },
];

export function Pipeline() {
  return (
    <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {STEPS.map(({ icon: Icon, title, short }, index) => (
        <li key={title}>
          <Card className="hover:border-ring h-full transition-[border-color,translate] hover:-translate-y-0.5">
            <div className="flex items-center gap-2">
              <Icon className="text-accent size-5" aria-hidden />
              <h3 className="font-medium">
                {index + 1}. {title}
              </h3>
            </div>
            <p className="text-muted-foreground mt-2 text-sm">{short}</p>
          </Card>
        </li>
      ))}
    </ol>
  );
}
