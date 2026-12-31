import { MAKER_CONTACT, MAKER_LINE, MAKER_PHONES, OAKDUO_LEAF, OAKDUO_LOGO_BOX, OAKDUO_MARK_BOX, OAKDUO_RINGS, OAKDUO_WORD } from '@/lib/maker-credit';
import { cn } from '@/lib/utils';

/** "Developed by OaKDuO" with its phone numbers. `mark` shows the symbol alone, for the folded side menu. */
export function MakerCredit({ mark = false, className }: { mark?: boolean; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11.5px] text-fg-3', className)} title={mark ? `${MAKER_LINE} OaKDuO · ${MAKER_CONTACT}` : undefined}>
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      {!mark && MAKER_LINE}
      <svg viewBox={mark ? OAKDUO_MARK_BOX : OAKDUO_LOGO_BOX} role="img" aria-label={mark ? MAKER_LINE + ' OaKDuO' : 'OaKDuO'} className="h-[18px] w-auto shrink-0">
        <path d={OAKDUO_RINGS} fill="#e58a4c" />
        <path d={OAKDUO_LEAF} className="fill-[#0e2a22] dark:fill-[#d9e85b] print:fill-[#0e2a22]" />
        {!mark && <path d={OAKDUO_WORD} className="fill-[#0e2a22] dark:fill-[#f3f5ec] print:fill-[#0e2a22]" />}
      </svg>
    </span>
    {!mark && <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
      {MAKER_PHONES.map((phone, index) => <span key={phone} className="contents">
        {index > 0 && <span aria-hidden="true">·</span>}
        <a href={'tel:' + phone.replace('-', '')} className="rounded-sm transition-colors hover:text-fg">{phone}</a>
      </span>)}
    </span>}
  </div>;
}
