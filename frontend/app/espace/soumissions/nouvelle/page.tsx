import { Suspense } from 'react'
import { PaperSubmitForm } from '@/components/papers/paper-submit-form'
import { PageHeader } from '@/components/shared/page-blocks'

export default function NewSubmissionPage() {
  return (
    <>
      <PageHeader title="Soumettre une communication" description="Déposez votre article pour évaluation par le comité scientifique." />
      <Suspense>
        <PaperSubmitForm />
      </Suspense>
    </>
  )
}
