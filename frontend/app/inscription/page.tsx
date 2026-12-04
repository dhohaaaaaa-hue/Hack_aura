import type { Metadata } from 'next'
import { AuthShell } from '@/components/auth/auth-shell'
import { RegisterForm } from '@/components/auth/password-forms'

export const metadata: Metadata = { title: 'Créer un compte' }

export default function RegisterPage() {
  return (
    <AuthShell title="Créer un compte" description="Inscrivez-vous pour soumettre des communications et participer aux manifestations.">
      <RegisterForm />
    </AuthShell>
  )
}
