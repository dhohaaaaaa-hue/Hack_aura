'use client'

import { GraduationCap, Mic, Users } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { Alert, Button, Field, cx, inputClass } from '@/components/ui'
import { api, ApiError } from '@/lib/api'
import { fmtMoney, type Lang } from '@/lib/public'
import type { Category, RegistrationDto } from '@/lib/registrations'
import { registrationKey } from '@/lib/registrations'

const L = {
  fr: {
    category: 'Catégorie', PRESENTER: 'Présentateur', ATTENDEE: 'Auditeur', STUDENT: 'Étudiant',
    PRESENTER_d: 'Vous présentez une communication acceptée.', ATTENDEE_d: 'Vous assistez aux sessions.', STUDENT_d: 'Carte d’étudiant demandée à l’accueil.',
    you: 'Vos coordonnées', firstName: 'Prénom', lastName: 'Nom', email: 'Adresse e-mail', institution: 'Établissement',
    consent: 'J’accepte que mes données soient utilisées pour gérer mon inscription (badge, attestation).',
    total: 'Montant à payer', submit: 'Valider l’inscription et payer', free: 'Gratuit', sending: 'Envoi…',
    logged: 'Vous êtes connecté : l’inscription sera rattachée à votre compte',
    next: 'Étape suivante : paiement sur la passerelle sécurisée (simulée). Votre inscription est conservée même si le paiement échoue.',
  },
  en: {
    category: 'Category', PRESENTER: 'Presenter', ATTENDEE: 'Attendee', STUDENT: 'Student',
    PRESENTER_d: 'You present an accepted paper.', ATTENDEE_d: 'You attend the sessions.', STUDENT_d: 'Student card checked at the desk.',
    you: 'Your details', firstName: 'First name', lastName: 'Last name', email: 'E-mail address', institution: 'Institution',
    consent: 'I agree that my data is used to manage my registration (badge, certificate).',
    total: 'Amount due', submit: 'Register and pay', free: 'Free', sending: 'Sending…',
    logged: 'You are signed in: the registration is linked to your account',
    next: 'Next step: payment on the secure (simulated) gateway. Your registration is kept even if the payment fails.',
  },
  ar: {
    category: 'الفئة', PRESENTER: 'مقدّم مداخلة', ATTENDEE: 'مستمع', STUDENT: 'طالب',
    PRESENTER_d: 'تقدّم مداخلة مقبولة.', ATTENDEE_d: 'تحضر الجلسات.', STUDENT_d: 'تُطلب بطاقة الطالب عند الاستقبال.',
    you: 'معلوماتك', firstName: 'الاسم', lastName: 'اللقب', email: 'البريد الإلكتروني', institution: 'المؤسسة',
    consent: 'أوافق على استعمال بياناتي لتسيير تسجيلي (الشارة، الشهادة).',
    total: 'المبلغ المستحق', submit: 'تأكيد التسجيل والدفع', free: 'مجاني', sending: 'جارٍ الإرسال…',
    logged: 'أنت متصل: سيُربط التسجيل بحسابك',
    next: 'الخطوة التالية: الدفع عبر البوابة الآمنة (محاكاة). يبقى تسجيلك محفوظًا حتى لو فشل الدفع.',
  },
}

const ICONS = { PRESENTER: Mic, ATTENDEE: Users, STUDENT: GraduationCap }

export function RegisterForm({ slug, fees, lang }: { slug: string; fees: Record<Category, number>; lang: Lang }) {
  const t = L[lang]
  const router = useRouter()
  const [category, setCategory] = useState<Category>('ATTENDEE')
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', institution: '' })
  const [consent, setConsent] = useState(false)
  const [me, setMe] = useState<{ email: string; institution: string } | null>(null)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    api<{ email: string; firstName: string; lastName: string; institution: string }>('/auth/me').then(
      (u) => {
        setMe(u)
        setForm({ firstName: u.firstName, lastName: u.lastName, email: u.email, institution: u.institution })
      },
      () => {},
    )
  }, [])

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }))

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setErrors({})
    try {
      const out = await api<{ registration: RegistrationDto; accessKey?: string }>(`/public/events/${slug}/registrations`, { body: { category, ...form, consent } })
      if (out.accessKey) registrationKey(out.registration.id, out.accessKey)
      router.push(`/inscription/${out.registration.id}?nouvelle=1`)
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(Object.fromEntries(err.details.map((d) => [d.path, d.message])))
      setError(err instanceof ApiError ? err.message : 'Une erreur est survenue. Réessayez.')
      setBusy(false)
    }
  }

  const amount = fees[category]
  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-5" noValidate>
      <fieldset className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <legend className="px-1 text-lg font-bold">{t.category}</legend>
        <div className="mt-2 grid gap-3 sm:grid-cols-3">
          {(['PRESENTER', 'ATTENDEE', 'STUDENT'] as const).map((c) => {
            const Icon = ICONS[c]
            return (
              <label key={c} className={cx('flex cursor-pointer flex-col gap-1 rounded-xl border-2 p-4 focus-within:ring-2 focus-within:ring-brand-600', category === c ? 'border-brand-700 bg-brand-50' : 'border-line hover:border-brand-600')}>
                <input type="radio" name="category" value={c} checked={category === c} onChange={() => setCategory(c)} className="sr-only" />
                <span className="flex items-center gap-2 font-semibold">
                  <Icon className="size-4 text-brand-700" aria-hidden /> {t[c]}
                </span>
                <span className="text-xl font-bold text-brand-800">{fees[c] ? fmtMoney(fees[c], lang) : t.free}</span>
                <span className="text-xs text-muted">{t[`${c}_d`]}</span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <fieldset className="rounded-2xl border border-line bg-white p-5 shadow-sm">
        <legend className="px-1 text-lg font-bold">{t.you}</legend>
        {me && <p className="mb-3 text-sm text-muted">{t.logged} ({me.email}).</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t.firstName} htmlFor="firstName" error={errors.firstName}>
            <input id="firstName" className={inputClass} value={form.firstName} onChange={set('firstName')} autoComplete="given-name" required readOnly={!!me} aria-invalid={!!errors.firstName} />
          </Field>
          <Field label={t.lastName} htmlFor="lastName" error={errors.lastName}>
            <input id="lastName" className={inputClass} value={form.lastName} onChange={set('lastName')} autoComplete="family-name" required readOnly={!!me} aria-invalid={!!errors.lastName} />
          </Field>
          <Field label={t.email} htmlFor="email" error={errors.email}>
            <input id="email" type="email" dir="ltr" className={inputClass} value={form.email} onChange={set('email')} autoComplete="email" required readOnly={!!me} aria-invalid={!!errors.email} />
          </Field>
          <Field label={t.institution} htmlFor="institution" error={errors.institution}>
            <input id="institution" className={inputClass} value={form.institution} onChange={set('institution')} autoComplete="organization" required aria-invalid={!!errors.institution} />
          </Field>
        </div>
        <label className="mt-4 flex items-start gap-3 text-sm">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-4 accent-brand-700" aria-invalid={!!errors.consent} />
          <span>{t.consent}</span>
        </label>
        {errors.consent && <p className="mt-1 text-sm text-red-700">{errors.consent}</p>}
      </fieldset>

      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-col gap-3 rounded-2xl bg-brand-800 p-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-brand-100">{t.total}</p>
          <p className="text-2xl font-bold" aria-live="polite">{amount ? fmtMoney(amount, lang) : t.free}</p>
        </div>
        <Button type="submit" disabled={busy} className="bg-accent-500 text-ink hover:bg-accent-500 hover:brightness-95">
          {busy ? t.sending : t.submit}
        </Button>
      </div>
      <p className="text-xs text-muted">{t.next}</p>
    </form>
  )
}
