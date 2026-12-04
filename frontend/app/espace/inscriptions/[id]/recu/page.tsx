import { ReceiptView } from '@/components/registration/participant-views'

export default async function ReceiptPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ReceiptView id={id} />
}
