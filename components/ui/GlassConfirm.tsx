'use client';

import { useState, type ReactNode } from 'react';
import {
  GlassDialog, GlassDialogClose, GlassDialogContent, GlassDialogDescription, GlassDialogFooter, GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';

type Question = { title: string; description?: string; action: string; cancel?: string; onConfirm: () => void };

/** Asks before something is removed or replaced. Render `dialog` once and call `ask` from the button. */
export function useGlassConfirm(): { ask: (question: Question) => void; dialog: ReactNode } {
  const [question, setQuestion] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  return {
    ask: next => { setQuestion(next); setOpen(true); },
    // The question stays while the dialog closes, so its words do not vanish first.
    dialog: question && <GlassDialog alert open={open} onOpenChange={setOpen}>
      <GlassDialogContent>
        <GlassDialogTitle>{question.title}</GlassDialogTitle>
        {question.description && <GlassDialogDescription>{question.description}</GlassDialogDescription>}
        <GlassDialogFooter>
          <GlassDialogClose>{question.cancel ?? 'Keep'}</GlassDialogClose>
          <GlassDialogClose variant="destructive" onClick={question.onConfirm}>{question.action}</GlassDialogClose>
        </GlassDialogFooter>
      </GlassDialogContent>
    </GlassDialog>,
  };
}
