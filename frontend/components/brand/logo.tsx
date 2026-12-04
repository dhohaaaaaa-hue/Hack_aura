import Image from 'next/image'
import Link from 'next/link'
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
  return (
    <Link href={href} className={cn('flex items-center gap-3', className)} aria-label="Accueil – Manifestations scientifiques UBMA">
      <UniversityLogo height={compact ? 36 : 44} priority />
      <span className="flex flex-col leading-tight">
        <span className="font-heading text-sm font-bold text-foreground">Manifestations Scientifiques</span>
        <span className="text-xs text-muted-foreground">Université Badji Mokhtar – Annaba</span>
      </span>
    </Link>
  )
}
