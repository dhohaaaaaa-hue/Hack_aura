'use client'

/**
 * État applicatif branché sur l'API R6.
 * - La session est un cookie httpOnly : le navigateur ne connaît ni jeton ni mot de passe.
 * - Le rôle affiché est celui renvoyé par le serveur (/auth/me) ; changer d'espace passe par /auth/switch-role.
 * - Les listes (manifestations, communications, inscriptions, notifications) sont rechargées depuis l'API
 *   après chaque action, de sorte que l'interface reflète toujours l'état réel de la base.
 */
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { apiFetch, type Paged } from './api'
import type {
  DemoUser,
  EventStatus,
  Notification,
  Paper,
  ParticipantCategory,
  Recommendation,
  Registration,
  Role,
  ScientificEvent,
} from './types'

export type EventDecision = 'valider' | 'refuser' | 'corriger'

export interface ScanResult {
  ok: boolean
  result: 'OK' | 'ALREADY_CHECKED_IN' | 'UNPAID' | 'CANCELLED' | 'UNKNOWN' | 'WRONG_EVENT' | 'VALID'
  message: string
  participant?: {
    registrationId: string
    name: string
    institution: string
    category: string
    badgeNumber: string
    eventId: string
    eventTitle: string
    paid: boolean
    status: string
  }
  checkedInAt?: string
  warning?: string
}

export interface PaymentInput {
  provider: 'CIB' | 'EDAHABIA' | 'SATIM'
  cardNumber?: string
  cardHolder?: string
  idempotencyKey: string
}

export interface PaymentResult {
  replayed: boolean
  transaction: { reference: string; status: string; failureReason?: string; amount: number; method: string }
  registration: Registration
}

export interface RegisterInput {
  eventId: string
  category: ParticipantCategory
  institution: string
  firstName?: string
  lastName?: string
  email?: string
  phone?: string
  /** Tarif proposé (multiple de 10 DA, dans les bornes) — revalidé par le serveur */
  negotiatedPrice?: number
}

export interface ReviewInput {
  scores: Record<string, number>
  generalAssessment?: string
  commentsAuthors: string
  commentsCommittee: string
  recommendation: Recommendation
}

interface AppState {
  user: DemoUser | null
  ready: boolean
  loading: boolean
  events: ScientificEvent[]
  papers: Paper[]
  /** Inscriptions gérées (personnel) ou personnelles (participant). */
  registrations: Registration[]
  /** Inscriptions de l'utilisateur lui-même (compte + inscriptions sans compte de ce navigateur). */
  myRegistrations: Registration[]
  notifications: Notification[]
  login: (identifier: string, password: string) => Promise<DemoUser>
  logout: () => Promise<void>
  switchRole: (role: Role) => Promise<void>
  refresh: () => Promise<void>
  refreshEvents: () => Promise<void>
  refreshPapers: () => Promise<void>
  refreshRegistrations: () => Promise<void>
  refreshNotifications: () => Promise<void>
  setUser: (user: DemoUser | null) => void
  saveEvent: (event: ScientificEvent, submit: boolean) => Promise<ScientificEvent>
  decideEvent: (
    id: string,
    decision: EventDecision,
    comment: string,
    extra?: { budgetAllocated?: number; budgetCode?: string; relevance?: string; resourcesNote?: string },
  ) => Promise<EventStatus>
  submitPaper: (eventId: string, form: FormData) => Promise<Paper>
  submitReview: (paperId: string, review: ReviewInput) => Promise<void>
  assignReviewer: (paperId: string, evaluatorId: string) => Promise<void>
  autoAssign: (eventId: string) => Promise<{ created: number; warnings: Array<{ message: string }> }>
  setFinalDecision: (paperId: string, decision: Recommendation, comment: string) => Promise<void>
  register: (input: RegisterInput) => Promise<Registration & { accessToken?: string; accessLink?: string; resumed?: boolean }>
  pay: (reference: string, input: PaymentInput, token?: string) => Promise<PaymentResult>
  cancelRegistration: (reference: string, token?: string) => Promise<void>
  markAttendance: (code: string, eventId?: string) => Promise<ScanResult>
  markAllRead: () => Promise<void>
  markRead: (id: string) => Promise<void>
}

const AppContext = createContext<AppState | null>(null)

/** Inscriptions faites sans compte depuis ce navigateur : référence + jeton d'accès (révocable, propre à l'inscription). */
const GUEST_KEY = 'r6-guest-registrations'

export function rememberGuestRegistration(reference: string, token: string) {
  try {
    const list = readGuestRegistrations().filter((g) => g.reference !== reference)
    list.unshift({ reference, token })
    window.localStorage.setItem(GUEST_KEY, JSON.stringify(list.slice(0, 20)))
  } catch {
    /* stockage indisponible : le lien reçu par e-mail reste valable */
  }
}

export function readGuestRegistrations(): Array<{ reference: string; token: string }> {
  try {
    return JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? '[]')
  } catch {
    return []
  }
}

export function guestTokenFor(reference?: string) {
  if (!reference) return undefined
  return readGuestRegistrations().find((g) => g.reference === reference)?.token
}

const tokenHeader = (token?: string): Record<string, string> => (token ? { 'X-Registration-Token': token } : {})

function papersScope(role?: Role) {
  if (role === 'auteur') return 'mine'
  if (role === 'evaluateur') return 'review'
  if (role === 'president_comite' || role === 'organisateur' || role === 'admin' || role === 'directeur_labo') return 'committee'
  return null
}

const STAFF_REGISTRATION_ROLES: Role[] = ['organisateur', 'agent_ats', 'admin', 'directeur_labo', 'rectorat', 'doyen', 'service_manifestations']

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(null)
  const [ready, setReady] = useState(false)
  const [loading, setLoading] = useState(false)
  const [publicEvents, setPublicEvents] = useState<ScientificEvent[]>([])
  const [privateEvents, setPrivateEvents] = useState<ScientificEvent[]>([])
  const [papers, setPapers] = useState<Paper[]>([])
  const [registrations, setRegistrations] = useState<Registration[]>([])
  const [myRegistrations, setMyRegistrations] = useState<Registration[]>([])
  const [notifications, setNotifications] = useState<Notification[]>([])
  const userRef = useRef<DemoUser | null>(null)
  useLayoutEffect(() => {
    userRef.current = user
  }, [user])

  const refreshPublicEvents = useCallback(async () => {
    try {
      const res = await apiFetch<Paged<ScientificEvent>>('/public/events', { query: { pageSize: 200 } })
      setPublicEvents(res.items)
    } catch {
      setPublicEvents([])
    }
  }, [])

  const refreshEvents = useCallback(async () => {
    const u = userRef.current
    const tasks: Promise<unknown>[] = [refreshPublicEvents()]
    if (u) {
      tasks.push(
        apiFetch<Paged<ScientificEvent>>('/events', { query: { scope: 'all', pageSize: 200 } })
          .then((res) => setPrivateEvents(res.items))
          .catch(() => setPrivateEvents([])),
      )
    } else setPrivateEvents([])
    await Promise.all(tasks)
  }, [refreshPublicEvents])

  const refreshPapers = useCallback(async () => {
    const scope = papersScope(userRef.current?.role)
    if (!scope) return setPapers([])
    try {
      setPapers(await apiFetch<Paper[]>('/submissions', { query: { scope } }))
    } catch {
      setPapers([])
    }
  }, [])

  const refreshRegistrations = useCallback(async () => {
    const u = userRef.current
    const collect = () => {
      const out: Registration[] = []
      const seen = new Set<string>()
      const add = (r: Registration, token?: string) => {
        if (seen.has(r.id)) return
        seen.add(r.id)
        out.push(token ? { ...r, accessToken: token } : r)
      }
      return { out, add }
    }
    // Inscriptions de l'utilisateur lui-même : jamais celles des autres, même pour le personnel.
    const mine = collect()
    if (u) {
      try {
        ;(await apiFetch<Registration[]>('/registrations/mine')).forEach((r) => mine.add(r))
      } catch {
        /* liste vide */
      }
    }
    const guests = readGuestRegistrations()
    await Promise.all(
      guests.map((g) =>
        apiFetch<Registration>(`/registrations/${encodeURIComponent(g.reference)}`, { headers: tokenHeader(g.token) })
          .then((r) => mine.add(r, g.token))
          .catch(() => undefined),
      ),
    )
    let managed = mine.out
    if (u && STAFF_REGISTRATION_ROLES.includes(u.role)) {
      const staff = collect()
      try {
        const res = await apiFetch<Paged<Registration>>('/registrations', { query: { pageSize: 200 } })
        res.items.forEach((r) => staff.add(r))
      } catch {
        /* liste vide */
      }
      managed = staff.out
    }
    setMyRegistrations(mine.out)
    setRegistrations(managed)
  }, [])

  const refreshNotifications = useCallback(async () => {
    if (!userRef.current) return setNotifications([])
    try {
      const res = await apiFetch<{ items: Notification[] }>('/notifications?limit=100')
      setNotifications(res.items)
    } catch {
      setNotifications([])
    }
  }, [])

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      await Promise.all([refreshEvents(), refreshPapers(), refreshRegistrations(), refreshNotifications()])
    } finally {
      setLoading(false)
    }
  }, [refreshEvents, refreshPapers, refreshRegistrations, refreshNotifications])

  // Session initiale (cookie httpOnly) puis chargement des données
  useEffect(() => {
    let cancelled = false
    apiFetch<{ user: DemoUser | null }>('/auth/me')
      .then((res) => {
        if (!cancelled) setUser(res.user)
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!ready) return
    void Promise.resolve().then(refresh)
  }, [ready, user?.id, user?.role, refresh])

  // Rafraîchissement léger des notifications
  useEffect(() => {
    if (!user) return
    const t = window.setInterval(() => void refreshNotifications(), 60_000)
    return () => window.clearInterval(t)
  }, [user, refreshNotifications])

  const events = useMemo(() => {
    const byId = new Map<string, ScientificEvent>()
    for (const e of publicEvents) byId.set(e.id, e)
    for (const e of privateEvents) byId.set(e.id, e)
    return [...byId.values()]
  }, [publicEvents, privateEvents])

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await apiFetch<{ user: DemoUser }>('/auth/login', { body: { identifier, password } })
    userRef.current = res.user
    setUser(res.user)
    return res.user
  }, [])

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' })
    } finally {
      userRef.current = null
      setUser(null)
      setPrivateEvents([])
      setPapers([])
      setRegistrations([])
      setMyRegistrations([])
      setNotifications([])
    }
  }, [])

  const switchRole = useCallback(async (role: Role) => {
    const res = await apiFetch<{ user: DemoUser }>('/auth/switch-role', { body: { role } })
    userRef.current = res.user
    setUser(res.user)
  }, [])

  const saveEvent = useCallback(
    async (event: ScientificEvent, submit: boolean) => {
      const exists = privateEvents.some((e) => e.id === event.id)
      const body = {
        title: event.title,
        titleEn: event.titleEn || undefined,
        type: event.type,
        description: event.description,
        descriptionEn: event.descriptionEn || undefined,
        objectives: event.objectives.filter(Boolean),
        themes: event.themes.filter(Boolean),
        themesEn: event.themesEn,
        laboratoryId: event.laboratoryId,
        laboratory: event.laboratoryOther ? undefined : event.laboratory || undefined,
        laboratoryOther: event.laboratoryOther || undefined,
        facultyId: event.facultyId,
        responsible: event.responsible,
        startDate: event.startDate,
        endDate: event.endDate,
        location: event.location,
        submissionDeadline: event.submissionDeadline || '',
        notificationDate: event.notificationDate || '',
        registrationDeadline: event.registrationDeadline || '',
        budget: event.budget,
        budgetLines: event.budgetLines,
        contactEmail: event.contactEmail || undefined,
        isInternational: event.isInternational ?? event.type === 'Conférence internationale',
        cover: event.cover || undefined,
        organizingCommittee: event.organizingCommittee,
        program: event.program,
        speakers: event.speakers,
        fees: event.fees,
        feeBounds: event.feeBounds
          ? Object.fromEntries(Object.entries(event.feeBounds).map(([c, b]) => [c, b.negotiable ? { min: b.min, max: b.max } : { min: null, max: null }]))
          : undefined,
        endTime: event.endTime || undefined,
        submit,
      }
      const saved = exists
        ? await apiFetch<ScientificEvent>(`/events/${event.id}`, { method: 'PUT', body })
        : await apiFetch<ScientificEvent>('/events', { body })
      await Promise.all([refreshEvents(), refreshNotifications()])
      return saved
    },
    [privateEvents, refreshEvents, refreshNotifications],
  )

  const decideEvent = useCallback<AppState['decideEvent']>(
    async (id, decision, comment, extra) => {
      const res = await apiFetch<ScientificEvent>(`/events/${id}/validations`, { body: { decision, comment: comment || undefined, ...extra } })
      await Promise.all([refreshEvents(), refreshNotifications()])
      return res.status
    },
    [refreshEvents, refreshNotifications],
  )

  const submitPaper = useCallback<AppState['submitPaper']>(
    async (eventId, form) => {
      const paper = await apiFetch<Paper>(`/events/${eventId}/submissions`, { body: form })
      await Promise.all([refreshPapers(), refreshNotifications()])
      return paper
    },
    [refreshPapers, refreshNotifications],
  )

  const submitReview = useCallback<AppState['submitReview']>(
    async (paperId, review) => {
      await apiFetch(`/submissions/${paperId}/evaluation`, { method: 'PUT', body: review })
      await refreshPapers()
    },
    [refreshPapers],
  )

  const assignReviewer = useCallback<AppState['assignReviewer']>(
    async (paperId, evaluatorId) => {
      await apiFetch(`/submissions/${paperId}/assignments`, { body: { evaluatorId } })
      await refreshPapers()
    },
    [refreshPapers],
  )

  const autoAssign = useCallback<AppState['autoAssign']>(
    async (eventId) => {
      const res = await apiFetch<{ created: number; warnings: Array<{ message: string }> }>(`/events/${eventId}/assignments/auto`, { body: {} })
      await refreshPapers()
      return res
    },
    [refreshPapers],
  )

  const setFinalDecision = useCallback<AppState['setFinalDecision']>(
    async (paperId, decision, comment) => {
      await apiFetch(`/submissions/${paperId}/decision`, { body: { decision, comment } })
      await Promise.all([refreshPapers(), refreshNotifications()])
    },
    [refreshPapers, refreshNotifications],
  )

  const register = useCallback<AppState['register']>(
    async ({ eventId, ...body }) => {
      const reg = await apiFetch<Registration & { accessToken?: string; accessLink?: string; resumed?: boolean }>(`/events/${eventId}/registrations`, { body })
      if (reg.accessToken && reg.reference) rememberGuestRegistration(reg.reference, reg.accessToken)
      await Promise.all([refreshRegistrations(), refreshNotifications(), refreshPublicEvents()])
      return reg
    },
    [refreshRegistrations, refreshNotifications, refreshPublicEvents],
  )

  const pay = useCallback<AppState['pay']>(
    async (reference, input, token) => {
      const res = await apiFetch<PaymentResult>(`/registrations/${encodeURIComponent(reference)}/payments`, {
        body: input,
        headers: tokenHeader(token ?? guestTokenFor(reference)),
      })
      await Promise.all([refreshRegistrations(), refreshNotifications()])
      return res
    },
    [refreshRegistrations, refreshNotifications],
  )

  const cancelRegistration = useCallback<AppState['cancelRegistration']>(
    async (reference, token) => {
      await apiFetch(`/registrations/${encodeURIComponent(reference)}/cancel`, { body: {}, headers: tokenHeader(token ?? guestTokenFor(reference)) })
      await refreshRegistrations()
    },
    [refreshRegistrations],
  )

  const markAttendance = useCallback<AppState['markAttendance']>(
    async (code, eventId) => {
      const res = await apiFetch<ScanResult>('/attendance/scan', { body: { code, eventId: eventId || undefined } })
      if (res.ok) void refreshRegistrations()
      return res
    },
    [refreshRegistrations],
  )

  const markAllRead = useCallback(async () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    await apiFetch('/notifications/read-all', { method: 'POST' }).catch(() => undefined)
  }, [])

  const markRead = useCallback(async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    await apiFetch(`/notifications/${id}/read`, { method: 'POST' }).catch(() => undefined)
  }, [])

  const value = useMemo<AppState>(
    () => ({
      user,
      ready,
      loading,
      events,
      papers,
      registrations,
      myRegistrations,
      notifications,
      login,
      logout,
      switchRole,
      refresh,
      refreshEvents,
      refreshPapers,
      refreshRegistrations,
      refreshNotifications,
      setUser,
      saveEvent,
      decideEvent,
      submitPaper,
      submitReview,
      assignReviewer,
      autoAssign,
      setFinalDecision,
      register,
      pay,
      cancelRegistration,
      markAttendance,
      markAllRead,
      markRead,
    }),
    [user, ready, loading, events, papers, registrations, myRegistrations, notifications, login, logout, switchRole, refresh, refreshEvents, refreshPapers, refreshRegistrations, refreshNotifications, saveEvent, decideEvent, submitPaper, submitReview, assignReviewer, autoAssign, setFinalDecision, register, pay, cancelRegistration, markAttendance, markAllRead, markRead],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used within AppProvider')
  return ctx
}
