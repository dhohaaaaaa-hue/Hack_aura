import type { Metadata } from 'next'
import { ProfileView } from '@/components/auth/profile-view'

export const metadata: Metadata = { title: 'Mon profil' }

export default function ProfilePage() {
  return <ProfileView />
}
