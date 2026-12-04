import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/auth-shell'
import { ForgotPasswordForm } from '@/components/auth/password-forms'

export const metadata: Metadata = { title: 'Mot de passe oublié' }

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="Mot de passe oublié" description="Saisissez votre adresse e-mail pour recevoir un lien de réinitialisation.">
      <ForgotPasswordForm />
    </AuthShell>
  )
}
