'use client';

import { Bone, Spinner } from '@/components/ui/Loading';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { MessageCircle, Printer } from '@/components/ui/icons';
import { Modal, secondaryBtnClass } from '@/components/ui/Primitives';
import { PrimaryButton } from '@/components/ui/Glass';
import { purchasePaperHtml, purchasePdfFile } from '@/lib/purchase-paper';
import type { PurchaseDocument } from '@/lib/print-purchase';
import { cn } from '@/lib/utils';

export function PurchasePrintPreview({ record, company, onClose, title, subtitle, extraActions, before, footer }: {
  record: PurchaseDocument;
  company: { name: string; address: string };
  onClose: () => void;
  /** Dialog heading; defaults to the document's own title and reference. */
  title?: string;
  subtitle?: string;
  /** Buttons shown before WhatsApp PDF and Print. */
  extraActions?: ReactNode;
  /** Content shown above the document, such as a choice of copies. */
  before?: ReactNode;
  footer?: ReactNode;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const pdfRef = useRef<File | null>(null);
  const [ready, setReady] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [feedback, setFeedback] = useState('');
  const html = purchasePaperHtml(record, company);
  const [shownHtml, setShownHtml] = useState(html);
  if (shownHtml !== html) {
    setShownHtml(html);
    setFeedback('');
  }
  useEffect(() => { pdfRef.current = null; }, [html]);

  useEffect(() => {
    const frame = frameRef.current;
    const paper = frame?.contentDocument?.querySelector('.gms-paper');
    if (!ready || !frame || !paper) return;
    const resize = () => {
      const borderHeight = frame.offsetHeight - frame.clientHeight;
      frame.style.height = Math.ceil(paper.getBoundingClientRect().height) + borderHeight + 'px';
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(paper);
    return () => observer.disconnect();
  }, [ready]);

  function print() {
    const frameWindow = frameRef.current?.contentWindow;
    if (!frameWindow || typeof frameWindow.print !== 'function') {
      setFeedback('The browser could not open printing. Try again or download the PDF using WhatsApp PDF.');
      return;
    }
    setFeedback('');
    frameWindow.print();
  }

  async function sharePdf() {
    setSharing(true);
    setFeedback('');
    try {
      const file = pdfRef.current ?? await purchasePdfFile(record, company);
      pdfRef.current = file;
      if (!frameRef.current) return;
      const shareData = { files: [file] };
      if (navigator.canShare?.(shareData) && navigator.share) {
        if (navigator.userActivation && !navigator.userActivation.isActive) {
          setFeedback('The PDF is ready. Select WhatsApp PDF again to open sharing.');
          return;
        }
        try {
          await navigator.share(shareData);
          return;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
        }
      }
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      setFeedback('PDF downloaded. Attach it to a WhatsApp chat.');
    } catch {
      setFeedback('The PDF could not be prepared. Try again or use Print to save it as PDF.');
    } finally {
      setSharing(false);
    }
  }

  return <Modal open compact maxWidth="max-w-3xl" bodyClassName="p-3 sm:p-4" title={title ?? record.title} subtitle={subtitle ?? record.reference} onClose={onClose} footer={footer}
    headerActions={<>
      {extraActions}
      <button type="button" onClick={sharePdf} disabled={sharing || !ready}
        className={cn(secondaryBtnClass, 'border-emerald-200 text-emerald-800 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-300 dark:hover:bg-emerald-950')}>
        {sharing ? <Spinner label="Preparing PDF" /> : <MessageCircle className="size-4" aria-hidden="true" />} WhatsApp PDF
      </button>
      <PrimaryButton type="button" onClick={print} disabled={!ready}>
        <Printer className="size-4" aria-hidden="true" /> Print
      </PrimaryButton>
    </>}>
    {before}
    {feedback && <p role="status" className="mb-3 text-sm text-fg-2 dark:text-fg-2">{feedback}</p>}
    <div className="relative">
      {!ready && (
        <div role="status" className="absolute inset-0 z-10 space-y-4 rounded-lg border border-line bg-white p-6">
          <span className="sr-only">Preparing the document</span>
          <div className="flex justify-between gap-6"><div className="space-y-2"><Bone className="h-5 w-40" /><Bone className="h-3 w-56" /></div><Bone className="h-10 w-28" /></div>
          <Bone className="h-3 w-full" /><Bone className="h-3 w-4/5" />
          {Array.from({ length: 4 }, (_, index) => <Bone key={index} className="h-7 w-full" />)}
        </div>
      )}
      <iframe ref={frameRef} srcDoc={html} onLoad={() => setReady(true)}
        title={record.title + ' ' + record.reference + ' document'} className={cn('block w-full rounded-lg border border-line bg-white', ready ? 'min-h-28' : 'min-h-72')} />
    </div>
  </Modal>;
}
