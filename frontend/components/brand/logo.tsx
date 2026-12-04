'use client'

import Image from 'next/image'
import Link from 'next/link'
import { useLocale } from '@/components/i18n/locale-provider'
import { cn } from '@/lib/utils'

const RATIO = 800 / 650

export function UniversityLogo({ height = 44, className, priority }: { height?: number; className?: string; priority?: boolean }) {
  return (
    <Image
      src="/images/logo-ubma.png"
      alt="Logo de l’Université Badji Mokhtar – Annaba"
      width={Math.round(height * RATIO)}
      height={height}
      priority={priority}
      className={cn('shrink-0 object-contain', className)}
    />
  )
}

export function BrandLockup({ compact, href = '/', className }: { compact?: boolean; href?: string; className?: string }) {
  const { t } = useLocale()
  return (
    <Link href={href} className={cn('flex min-w-0 items-center gap-3', className)} aria-label={t.common.homeAria}>
      <UniversityLogo height={compact ? 36 : 44} priority />
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="font-heading text-sm font-bold text-foreground">{t.common.platform}</span>
        {/* Sous-titre masqué sur très petits écrans pour éviter le débordement de l'en-tête */}
        <span className="hidden text-xs text-muted-foreground min-[420px]:block">{t.common.university}</span>
      </span>
    </Link>
  )
}
