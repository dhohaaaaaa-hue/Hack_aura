import { Suspense } from 'react'
import { AttendanceCheckin } from '@/components/registration/attendance-checkin'

export default function AttendancePage() {
  return (
    <Suspense>
      <AttendanceCheckin />
    </Suspense>
  )
}
