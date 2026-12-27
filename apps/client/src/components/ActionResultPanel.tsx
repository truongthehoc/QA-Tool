import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { ActionResult, StepStatus } from '../types';

function stepIcon(status: StepStatus) {
  switch (status) {
    case 'success':
      return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />;
    case 'warning':
      return <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />;
    case 'error':
      return <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />;
    default:
      return <Info className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />;
  }
}

interface ActionResultPanelProps {
  result: ActionResult;
}

export function ActionResultPanel({ result }: ActionResultPanelProps) {
  return (
    <div className="rounded-2xl border border-slate-200/80 bg-white/90 p-4 dark:border-slate-700/60 dark:bg-slate-800/50">
      <div className="mb-2 flex items-center justify-between gap-2 text-sm font-semibold">
        <span className="flex items-center gap-2 text-slate-900 dark:text-white">
          {result.ok ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
          ) : (
            <XCircle className="h-4 w-4 shrink-0 text-rose-500" />
          )}
          {result.message}
        </span>
        <span className="shrink-0 font-mono text-[11px] font-normal text-slate-500 dark:text-slate-400">
          {result.duration_ms} ms
        </span>
      </div>
      <ul className="space-y-1.5 border-t border-slate-100 pt-2.5 text-xs dark:border-slate-700/60">
        {result.steps.map((step, i) => (
          <li key={i} className="flex items-start gap-2">
            {stepIcon(step.status)}
            <div className="min-w-0">
              <div className="font-semibold text-slate-800 dark:text-slate-200">{step.label}</div>
              <div className="whitespace-pre-line break-words text-slate-500 dark:text-slate-400">
                {step.detail}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
