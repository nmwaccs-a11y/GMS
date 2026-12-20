'use client';

/**
 * Branched sidebar menu, adapted from React Bits "BranchedMenu" (JS + CSS variant)
 * to the GMS design: the app's own icons, colours and routes.
 *
 * - Each section opens into a tree; a curved branch leads to every page. One section is open at a time.
 * - The branch to the open page is drawn in the accent colour.
 * - One white highlight slides from the old page to the new one when you switch pages,
 *   and follows the page while sections fold open or shut.
 *
 * Roll back to the classic sidebar with DEFAULT_NAV_STYLE in nav-style.ts,
 * or per browser from the sidebar footer.
 */
import { useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from '@/components/ui/icons';
import { useErp } from '@/lib/erp-store';
import type { NavSectionId, SubPageId } from '@/lib/erp-types';
import { cn } from '@/lib/utils';
import { ERP_NAVIGATION, NAV_HEADINGS, type NavChildItem } from './nav-config';

const ROW = 30; // page row height
const PAD = 3; // space above and below the page rows
const TRUNK = 18; // the tree's trunk sits under the centre of the section icon
const END = 30; // where a branch meets its page row
const RADIUS = 7;

const rowY = (k: number) => PAD + k * ROW + ROW / 2;
const branch = (k: number) => `M ${TRUNK} ${rowY(k) - RADIUS} A ${RADIUS} ${RADIUS} 0 0 0 ${TRUNK + RADIUS} ${rowY(k)} H ${END}`;
const reach = (k: number) => `M ${TRUNK} 0 V ${rowY(k) - RADIUS} A ${RADIUS} ${RADIUS} 0 0 0 ${TRUNK + RADIUS} ${rowY(k)} H ${END}`;
const reachLength = (k: number) => rowY(k) - RADIUS + (Math.PI * RADIUS) / 2 + (END - TRUNK - RADIUS);

const rowClass = 'relative z-[1] flex w-full cursor-pointer items-center rounded-lg text-left text-[13px] outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-accent/40';

export function BranchedNav({ currentPage, onOpenPage }: {
  currentPage?: NavChildItem;
  onOpenPage: (section: NavSectionId, subpage: SubPageId) => void;
}) {
  const { route } = useErp();
  // Only one section is open at a time. A section opened or shut by hand stays that way until the page
  // moves to another section; then that section opens on its own.
  const [choice, setChoice] = useState<{ from: NavSectionId; open: NavSectionId | null } | null>(null);
  const navRef = useRef<HTMLElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);

  const openSection = choice && choice.from === route.section ? choice.open : route.section;
  const isOpen = (id: NavSectionId) => openSection === id;
  const childSelected = (child: NavChildItem) =>
    route.subpage === child.id || currentPage?.parent === child.id || currentPage?.tabOf === child.id;

  // The row the highlight sits on: the open page, or its section while that section is shut.
  const activeGroup = ERP_NAVIGATION.find(group => group.id === route.section);
  const activeChild = activeGroup?.children.find(child => !child.hidden && childSelected(child));
  const selectedKey = activeGroup ? (activeChild && isOpen(activeGroup.id) ? activeGroup.id + '/' + activeChild.id : activeGroup.id) : '';

  useLayoutEffect(() => {
    const nav = navRef.current;
    const pill = pillRef.current;
    if (!nav || !pill) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const place = (glide: boolean) => {
      const row = nav.querySelector<HTMLElement>('[data-nav-selected]');
      if (!row) { pill.style.opacity = '0'; return; }
      const box = nav.getBoundingClientRect();
      const rect = row.getBoundingClientRect();
      if (!glide || reduce) pill.style.transition = 'none';
      pill.style.transform = `translate(${rect.left - box.left}px, ${rect.top - box.top}px)`;
      pill.style.width = rect.width + 'px';
      pill.style.height = rect.height + 'px';
      pill.style.opacity = '1';
      if (!glide || reduce) { void pill.offsetHeight; pill.style.transition = ''; }
    };
    place(placed.current);
    placed.current = true;
    // Folding sections move the rows below them; the highlight follows every frame.
    let first = true;
    const observer = new ResizeObserver(() => { if (first) { first = false; return; } place(true); });
    observer.observe(nav);
    return () => observer.disconnect();
  }, [selectedKey]);

  return (
    <nav ref={navRef} aria-label="Primary navigation" className="relative">
      <span ref={pillRef} aria-hidden="true"
        className="pointer-events-none absolute left-0 top-0 z-0 rounded-lg bg-surface/60 opacity-0 shadow-[0_1px_2px_rgb(0_0_0/4%)] ring-1 ring-line/60 dark:bg-surface-3/70 [transition:transform_600ms_var(--ease-out-quint),width_600ms_var(--ease-out-quint),height_600ms_var(--ease-out-quint),opacity_200ms_ease]" />
      {ERP_NAVIGATION.map(group => {
        const Icon = group.icon;
        const kids = group.children.filter(child => !child.hidden);
        const expandable = kids.length > 0;
        const open = expandable && isOpen(group.id);
        const active = route.section === group.id;
        const headSelected = selectedKey === group.id;
        const height = PAD * 2 + kids.length * ROW;
        return (
          <div key={group.id}>
            {NAV_HEADINGS[group.id] && <p className="mb-1 mt-5 truncate px-2 text-[11px] font-medium text-fg-4">{NAV_HEADINGS[group.id]}</p>}
            <button type="button" aria-label={group.label}
              aria-current={headSelected && !expandable ? 'page' : undefined}
              aria-expanded={expandable ? open : undefined}
              aria-controls={expandable ? `branch-${group.id}` : undefined}
              data-nav-selected={headSelected ? '' : undefined}
              onClick={() => expandable ? setChoice({ from: route.section, open: open ? null : group.id }) : onOpenPage(group.id, group.defaultSubpage)}
              className={cn(rowClass, 'group/nav mt-px h-8 gap-2.5 px-[9px]',
                active ? 'font-medium text-fg' : 'text-fg-2 hover:text-fg', !headSelected && 'hover:bg-surface-3')}>
              <Icon className={cn('size-[18px] shrink-0 transition-colors', active ? 'text-accent' : 'text-fg-3 group-hover/nav:text-fg-2')}
                weight={active ? 'duotone' : 'regular'} aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{group.label}</span>
              {expandable && <ChevronDown className={cn('size-3 shrink-0 text-fg-4 transition-transform duration-300 ease-(--ease-out-quint)', !open && '-rotate-90')} aria-hidden="true" />}
            </button>
            {expandable && (
              <div id={`branch-${group.id}`} inert={!open} aria-hidden={!open || undefined}
                className={cn('grid transition-[grid-template-rows] duration-300 ease-(--ease-out-quint) motion-reduce:transition-none',
                  open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]')}>
                <div className="min-h-0 overflow-hidden">
                  <div className="relative" style={{ height, paddingTop: PAD }}>
                    <svg width={END} height={height} aria-hidden="true"
                      className={cn('pointer-events-none absolute left-0 top-0 overflow-visible transition-opacity', open ? 'opacity-100 delay-100 duration-300' : 'opacity-0 duration-200')}>
                      <g fill="none" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round">
                        <path className="stroke-line-strong" d={`M ${TRUNK} 0 V ${rowY(kids.length - 1) - RADIUS}`} />
                        {kids.map((child, k) => <path key={child.id} className="stroke-line-strong" d={branch(k)} />)}
                        {kids.map((child, k) => {
                          const on = active && childSelected(child);
                          return <path key={child.id} d={reach(k)}
                            className="stroke-accent transition-[stroke-dashoffset] duration-[900ms] ease-(--ease-in-out-quart) motion-reduce:transition-none"
                            style={{ strokeDasharray: reachLength(k), strokeDashoffset: on ? 0 : reachLength(k) }} />;
                        })}
                      </g>
                    </svg>
                    {kids.map(child => {
                      const selected = selectedKey === group.id + '/' + child.id;
                      return (
                        <button key={child.id} type="button" aria-current={selected ? 'page' : undefined}
                          data-nav-selected={selected ? '' : undefined}
                          onClick={() => onOpenPage(group.id, child.id)}
                          style={{ height: ROW, marginLeft: END + 2, width: `calc(100% - ${END + 2}px)` }}
                          className={cn(rowClass, 'px-2.5',
                            selected ? 'font-medium text-fg' : 'text-fg-3 hover:bg-surface-3 hover:text-fg')}>
                          <span className="truncate">{child.navLabel ?? child.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}
