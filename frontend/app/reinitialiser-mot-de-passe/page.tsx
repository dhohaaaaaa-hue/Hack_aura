import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthShell } from '@/components/auth/auth-shell'
import { ResetPasswordForm } from '@/components/auth/password-forms'

export const metadata: Metadata = { title: 'Réinitialiser le mot de passe' }

export default function ResetPasswordPage() {
  return (
    <AuthShell title="Nouveau mot de passe" description="Choisissez un mot de passe robuste pour sécuriser votre compte.">
      <Suspense>
        <ResetPasswordForm />
      </Suspense>
    </AuthShell>
  )
}
