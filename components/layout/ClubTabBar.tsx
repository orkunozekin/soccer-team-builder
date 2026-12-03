'use client'

import Link from 'next/link'
import { CLUB_SECTION_ICONS } from '@/components/layout/ClubNav'
import type { ClubWorkspaceSection } from '@/lib/hooks/useClubWorkspace'
import { cn } from '@/lib/utils'

/**
 * Phone-only club section tabs pinned to the bottom of the viewport. The page
 * column reserves `CLUB_TAB_BAR_PADDING` so content and the footer clear it.
 * It also sets `--club-tab-bar-offset` (the bar's height, 0 from md up) so
 * bottom-sticky UI inside the page can sit above the bar instead of under it.
 */
export const CLUB_TAB_BAR_PADDING =
  '[--club-tab-bar-offset:calc(3.5rem+env(safe-area-inset-bottom))] md:[--club-tab-bar-offset:0px] pb-[var(--club-tab-bar-offset)]'

export function ClubTabBar({
  sections,
  activeHref,
}: {
  sections: ClubWorkspaceSection[]
  activeHref?: string
}) {
  return (
    <nav
      aria-label="Club tabs"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line/60 bg-rail/95 pb-[env(safe-area-inset-bottom)] text-chalk backdrop-blur md:hidden"
    >
      <ul className="flex">
        {sections.map(section => {
          const Icon = CLUB_SECTION_ICONS[section.id]
          const active = section.href === activeHref
          return (
            <li key={section.id} className="min-w-0 flex-1">
              <Link
                href={section.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
                  active
                    ? 'font-semibold text-chalk before:absolute before:inset-x-4 before:top-0 before:h-0.5 before:rounded-full before:bg-primary'
                    : 'text-fog hover:text-chalk'
                )}
              >
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                <span className="max-w-full truncate px-1">
                  {section.label}
                </span>
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
