'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import {
  demoUsers,
  events as seedEvents,
  initialNotifications,
  papers as seedPapers,
  registrations as seedRegistrations,
} from './mock-data'
import type {
  Decision,
  DemoUser,
  EventStatus,
  Notification,
  Paper,
  ParticipantCategory,
  Recommendation,
  Registration,
  Review,
  Role,
  ScientificEvent,
} from './types'

export type EventDecision = 'valider' | 'refuser' | 'corriger'

interface AppState {
  user: DemoUser | null
  ready: boolean
  events: ScientificEvent[]
  papers: Paper[]
  registrations: Registration[]
  notifications: Notification[]
  login: (role: Role) => void
  logout: () => void
  saveEvent: (event: ScientificEvent, submit: boolean) => ScientificEvent
  decideEvent: (id: string, decision: EventDecision, comment: string) => EventStatus | null
  submitPaper: (paper: Omit<Paper, 'id' | 'code' | 'submittedAt' | 'status' | 'assignedReviewers' | 'reviews'>) => Paper
  submitReview: (paperId: string, review: Omit<Review, 'id' | 'submittedAt' | 'reviewerCode'>) => void
  assignReviewer: (paperId: string, reviewerCode: string) => void
  setFinalDecision: (paperId: string, decision: Recommendation) => void
  register: (input: { eventId: string; category: ParticipantCategory; institution: string }) => Registration
  pay: (registrationId: string) => Registration | null
  cancelRegistration: (registrationId: string) => void
  markAttendance: (qrCode: string) => { ok: boolean; registration?: Registration; reason?: string }
  markAllRead: () => void
}

const AppContext = createContext<AppState | null>(null)
const SESSION_KEY = 'ubma-demo-role'

function today() {
  return new Date().toISOString().slice(0, 10)
}

function randomCode(len = 4) {
  return Math.random().toString(16).slice(2, 2 + len).toUpperCase()
}

const levelForRole: Partial<Record<Role, Decision['level']>> = {
  organisateur: 'Organisateur',
  directeur_labo: 'Directeur de laboratoire',
  doyen: 'Doyen (N2)',
  rectorat: 'Rectorat (N3)',
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null)
  const [ready, setReady] = useState(false)
  const [events, setEvents] = useState<ScientificEvent[]>(seedEvents)
  const [papers, setPapers] = useState<Paper[]>(seedPapers)
  const [registrations, setRegistrations] = useState<Registration[]>(seedRegistrations)
  const [notifications, setNotifications] = useState<Notification[]>(initialNotifications)

  useEffect(() => {
    const stored = window.sessionStorage.getItem(SESSION_KEY) as Role | null
    if (stored && demoUsers[stored]) setUser(demoUsers[stored])
    setReady(true)
  }, [])

  const notify = useCallback((title: string, body: string, href?: string) => {
    setNotifications((prev) => [
      { id: `n-${Date.now()}`, title, body, date: 'À l’instant', read: false, href },
      ...prev,
    ])
  }, [])

  const login = useCallback((role: Role) => {
    window.sessionStorage.setItem(SESSION_KEY, role)
    setUser(demoUsers[role])
  }, [])

  const logout = useCallback(() => {
    window.sessionStorage.removeItem(SESSION_KEY)
    setUser(null)
  }, [])

  const saveEvent = useCallback(
    (event: ScientificEvent, submit: boolean) => {
      const actor = user?.name ?? 'Organisateur'
      const isNew = !events.some((e) => e.id === event.id)
      const entry: Decision = {
        id: `h-${Date.now()}`,
        date: today(),
        actor,
        level: 'Organisateur',
        action: submit ? 'Soumission' : 'Modification',
        comment: submit ? 'Dossier transmis au Décanat pour validation N2.' : 'Enregistrement en brouillon.',
      }
      const next: ScientificEvent = {
        ...event,
        status: submit ? 'attente_n2' : isNew ? 'brouillon' : event.status,
        history: [...event.history, entry],
      }
      setEvents((prev) => (isNew ? [next, ...prev] : prev.map((e) => (e.id === next.id ? next : e))))
      if (submit) notify('Proposition transmise', `« ${next.title} » est en attente de validation N2.`, `/espace/manifestations/${next.id}`)
      return next
    },
    [events, notify, user],
  )

  const decideEvent = useCallback(
    (id: string, decision: EventDecision, comment: string) => {
      const role = user?.role
      const level = role ? levelForRole[role] : undefined
      const target = events.find((e) => e.id === id)
      if (!target || !level) return null

      let status: EventStatus = target.status
      if (decision === 'refuser') status = 'refusee'
      else if (decision === 'corriger') status = 'a_corriger'
      else if (role === 'doyen') status = 'attente_n3'
      else if (role === 'rectorat') status = 'validee'

      const entry: Decision = {
        id: `h-${Date.now()}`,
        date: today(),
        actor: user!.name,
        level,
        action: decision === 'valider' ? 'Validation' : decision === 'refuser' ? 'Refus' : 'Demande de correction',
        comment: comment || undefined,
      }
      setEvents((prev) => prev.map((e) => (e.id === id ? { ...e, status, history: [...e.history, entry] } : e)))
      notify('Décision enregistrée', `${target.title} — ${entry.action.toLowerCase()} (${level}).`, `/espace/manifestations/${id}`)
      return status
    },
    [events, notify, user],
  )

  const submitPaper: AppState['submitPaper'] = useCallback(
    (input) => {
      const evt = events.find((e) => e.id === input.eventId)
      const prefix = evt?.slug.split('-')[0].toUpperCase() ?? 'PAP'
      const paper: Paper = {
        ...input,
        id: `pap-${Date.now()}`,
        code: `${prefix}-${String(Math.floor(Math.random() * 900) + 100)}`,
        submittedAt: today(),
        status: 'soumis',
        assignedReviewers: [],
        reviews: [],
      }
      setPapers((prev) => [paper, ...prev])
      notify('Communication soumise', `Votre article ${paper.code} a bien été reçu.`, `/espace/soumissions/${paper.id}`)
      return paper
    },
    [events, notify],
  )

  const submitReview: AppState['submitReview'] = useCallback(
    (paperId, review) => {
      const code = user?.role === 'evaluateur' ? 'REV-07' : 'REV-00'
      setPapers((prev) =>
        prev.map((p) =>
          p.id === paperId
            ? {
                ...p,
                status: 'en_evaluation',
                reviews: [
                  ...p.reviews.filter((r) => r.reviewerCode !== code),
                  { ...review, id: `r-${Date.now()}`, reviewerCode: code, submittedAt: today() },
                ],
              }
            : p,
        ),
      )
      notify('Évaluation envoyée', 'Votre rapport a été transmis au comité scientifique.')
    },
    [notify, user],
  )

  const assignReviewer = useCallback((paperId: string, reviewerCode: string) => {
    setPapers((prev) =>
      prev.map((p) =>
        p.id === paperId && !p.assignedReviewers.includes(reviewerCode)
          ? { ...p, status: 'en_evaluation', assignedReviewers: [...p.assignedReviewers, reviewerCode] }
          : p,
      ),
    )
  }, [])

  const setFinalDecision = useCallback(
    (paperId: string, decision: Recommendation) => {
      setPapers((prev) => prev.map((p) => (p.id === paperId ? { ...p, finalDecision: decision, status: decision } : p)))
      notify('Décision finale publiée', 'L’auteur a été notifié de la décision du comité.')
    },
    [notify],
  )

  const register: AppState['register'] = useCallback(
    ({ eventId, category, institution }) => {
      const evt = events.find((e) => e.id === eventId)!
      const amount = evt.fees[category]
      const id = `ins-${Math.floor(Math.random() * 9000) + 2000}`
      const reg: Registration = {
        id,
        eventId,
        participantName: user?.name ?? 'Participant invité',
        email: user?.email ?? 'invite@exemple.dz',
        institution,
        category,
        status: amount > 0 ? 'paiement_attente' : 'confirmee',
        amount,
        createdAt: today(),
        qrCode: `UBMA-${evt.slug.split('-')[0].toUpperCase()}-${id.split('-')[1]}-${randomCode()}`,
      }
      setRegistrations((prev) => [reg, ...prev])
      return reg
    },
    [events, user],
  )

  const pay = useCallback(
    (registrationId: string) => {
      const current = registrations.find((r) => r.id === registrationId)
      if (!current) return null
      const updated: Registration = {
        ...current,
        status: 'payee',
        payment: {
          reference: `PAY-${new Date().getFullYear()}-${Math.floor(Math.random() * 90000) + 10000}`,
          method: 'Carte CIB / Edahabia (simulation)',
          paidAt: today(),
          amount: current.amount,
        },
      }
      setRegistrations((prev) => prev.map((r) => (r.id === registrationId ? updated : r)))
      notify('Paiement confirmé', 'Votre badge et votre reçu sont disponibles.', '/espace/inscriptions')
      return updated
    },
    [notify, registrations],
  )

  const cancelRegistration = useCallback((registrationId: string) => {
    setRegistrations((prev) => prev.map((r) => (r.id === registrationId ? { ...r, status: 'annulee' } : r)))
  }, [])

  const markAttendance = useCallback(
    (qrCode: string) => {
      const code = qrCode.trim().toUpperCase()
      const reg = registrations.find((r) => r.qrCode.toUpperCase() === code)
      if (!reg) return { ok: false, reason: 'Code inconnu : aucune inscription ne correspond.' }
      if (reg.status === 'annulee') return { ok: false, registration: reg, reason: 'Inscription annulée.' }
      if (reg.status !== 'payee' && reg.status !== 'confirmee')
        return { ok: false, registration: reg, reason: 'Paiement non finalisé.' }
      if (reg.attended) return { ok: false, registration: reg, reason: `Présence déjà enregistrée (${reg.attendedAt}).` }
      const stamp = new Date().toLocaleString('fr-DZ', { dateStyle: 'short', timeStyle: 'short' })
      const updated = { ...reg, attended: true, attendedAt: stamp }
      setRegistrations((prev) => prev.map((r) => (r.id === reg.id ? updated : r)))
      return { ok: true, registration: updated }
    },
    [registrations],
  )

  const markAllRead = useCallback(() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true }))), [])

  const value = useMemo<AppState>(
    () => ({
      user,
      ready,
      events,
      papers,
      registrations,
      notifications,
      login,
      logout,
      saveEvent,
      decideEvent,
      submitPaper,
      submitReview,
      assignReviewer,
      setFinalDecision,
      register,
      pay,
      cancelRegistration,
      markAttendance,
      markAllRead,
    }),
    [user, ready, events, papers, registrations, notifications, login, logout, saveEvent, decideEvent, submitPaper, submitReview, assignReviewer, setFinalDecision, register, pay, cancelRegistration, markAttendance, markAllRead],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
