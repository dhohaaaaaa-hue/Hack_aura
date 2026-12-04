/**
 * Typed service layer prepared for a future PHP/MySQL (or other) REST backend.
 * While NEXT_PUBLIC_API_URL is unset, every function resolves against local mock data
 * (demo mode). Once a backend exists, set the variable and the same signatures are used.
 */
import { certificates, events, papers, registrations } from './mock-data'
import type { Paper, Registration, Review, ScientificEvent } from './types'

const API_URL = process.env.NEXT_PUBLIC_API_URL
export const isDemoMode = !API_URL

async function request<T>(path: string, init?: RequestInit, fallback?: () => T): Promise<T> {
  if (isDemoMode && fallback) {
    await new Promise((r) => setTimeout(r, 250))
    return fallback()
  }
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    credentials: 'include',
  })
  if (!res.ok) throw new Error(`API ${res.status}: ${await res.text()}`)
  return res.json() as Promise<T>
}

export const api = {
  events: {
    list: () => request<ScientificEvent[]>('/events', undefined, () => events),
    get: (id: string) => request<ScientificEvent | undefined>(`/events/${id}`, undefined, () => events.find((e) => e.id === id)),
    create: (body: Partial<ScientificEvent>) =>
      request<ScientificEvent>('/events', { method: 'POST', body: JSON.stringify(body) }, () => body as ScientificEvent),
    decide: (id: string, body: { decision: 'valider' | 'refuser' | 'corriger'; comment: string }) =>
      request<{ ok: true }>(`/events/${id}/decisions`, { method: 'POST', body: JSON.stringify(body) }, () => ({ ok: true })),
  },
  papers: {
    list: (eventId?: string) =>
      request<Paper[]>(`/papers${eventId ? `?event=${eventId}` : ''}`, undefined, () =>
        eventId ? papers.filter((p) => p.eventId === eventId) : papers,
      ),
    submit: (body: FormData) => request<Paper>('/papers', { method: 'POST', body, headers: {} }, () => papers[0]),
    review: (paperId: string, body: Omit<Review, 'id'>) =>
      request<{ ok: true }>(`/papers/${paperId}/reviews`, { method: 'POST', body: JSON.stringify(body) }, () => ({ ok: true })),
  },
  registrations: {
    list: () => request<Registration[]>('/registrations', undefined, () => registrations),
    pay: (id: string) => request<{ ok: true }>(`/registrations/${id}/payment`, { method: 'POST' }, () => ({ ok: true })),
    checkIn: (qrCode: string) =>
      request<{ ok: boolean }>('/attendance', { method: 'POST', body: JSON.stringify({ qrCode }) }, () => ({ ok: true })),
  },
  certificates: {
    verify: (code: string) =>
      request<(typeof certificates)[number] | null>(`/certificates/${encodeURIComponent(code)}`, undefined, () =>
        certificates.find((c) => c.code.toUpperCase() === code.trim().toUpperCase()) ?? null,
      ),
  },
}
