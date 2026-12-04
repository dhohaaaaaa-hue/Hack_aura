import { ReviewForm } from '@/components/papers/review-form'

export default async function EvaluationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  return <ReviewForm id={id} />
}
