import type { Metadata } from 'next'
import { Suspense } from 'react'
import { AuthShell } from '@/components/auth/auth-shell'
import { LoginForm } from '@/components/auth/login-form'

export const metadata: Metadata = { title: 'Connexion' }

export default function LoginPage() {
  return (
    <AuthShell title="Connectez-vous à votre espace" description="Accédez à votre espace selon votre rôle dans la vie scientifique de l’université.">
      <Suspense>
        <LoginForm />
      </Suspense>
    </AuthShell>
  )
}
