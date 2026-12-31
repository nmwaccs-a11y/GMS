import { MAKER_LINE, OAKDUO_LEAF, OAKDUO_LOGO_BOX, OAKDUO_MARK_BOX, OAKDUO_RINGS, OAKDUO_WORD } from '@/lib/maker-credit';
import { cn } from '@/lib/utils';

/** "Software by OaKDuO". `mark` shows the symbol alone, for the folded side menu. */
export function MakerCredit({ mark = false, className }: { mark?: boolean; className?: string }) {
  return <p className={cn('flex items-center gap-1.5 whitespace-nowrap text-[11.5px] text-fg-3', className)} title={mark ? MAKER_LINE + ' OaKDuO' : undefined}>
    {!mark && MAKER_LINE}
    <svg viewBox={mark ? OAKDUO_MARK_BOX : OAKDUO_LOGO_BOX} role="img" aria-label={mark ? MAKER_LINE + ' OaKDuO' : 'OaKDuO'} className="h-[18px] w-auto shrink-0">
      <path d={OAKDUO_RINGS} fill="#e58a4c" />
      <path d={OAKDUO_LEAF} className="fill-[#0e2a22] dark:fill-[#d9e85b] print:fill-[#0e2a22]" />
      {!mark && <path d={OAKDUO_WORD} className="fill-[#0e2a22] dark:fill-[#f3f5ec] print:fill-[#0e2a22]" />}
    </svg>
  </p>;
}
