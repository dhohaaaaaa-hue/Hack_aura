# Schéma de la base de données

PostgreSQL 16, géré par Prisma 7. La source de vérité est [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) (35 modèles) ; les migrations sont dans [`backend/prisma/migrations`](../backend/prisma/migrations).

## Vue d’ensemble

```mermaid
erDiagram
  Institution ||--o{ Faculty : ""
  Faculty ||--o{ Department : ""
  Faculty ||--o{ Laboratory : ""
  Department ||--o{ Laboratory : ""
  Institution ||--o{ User : "affiliation"
  User ||--o{ UserRole : "rôles (portée faculté / département / labo)"
  User ||--o{ Session : "sessions révocables"
  User ||--o{ PasswordResetToken : ""

  User ||--o{ Event : "organise"
  Laboratory ||--o{ Event : "structure porteuse"
  Event ||--o{ EventValidation : "avis N1/N4, décisions N2/N3"
  Event ||--o{ EventTheme : ""
  Event ||--o{ EventFee : "tarif par catégorie"
  Event ||--o{ EventDocument : "pièces justificatives"
  Event ||--o{ CommitteeMember : "comité scientifique"
  Event ||--o{ EvaluationCriterion : "grille pondérée"

  Event ||--o{ Submission : "appel à communications"
  EventTheme ||--o{ Submission : ""
  Submission ||--o{ SubmissionAuthor : "auteurs + établissements"
  Submission ||--o{ SubmissionFile : "versions (original / anonymisé)"
  Submission ||--o{ EvaluatorAssignment : "affectations"
  Submission ||--o{ ConflictOfInterest : ""
  EvaluatorAssignment ||--o| Evaluation : ""
  Evaluation ||--o{ EvaluationScore : "note par critère"
  Submission ||--o{ SubmissionDecision : ""

  Event ||--o{ Registration : "inscriptions (avec ou sans compte)"
  Registration ||--o{ PaymentTransaction : "tentatives"
  Registration ||--o| Payment : "paiement réussi (unique)"
  Registration ||--o{ Attendance : "présences"
  Registration ||--o{ GeneratedDocument : "reçu, badge, attestation"

  Event ||--o{ Accommodation : "M6"
  Accommodation ||--o{ AccommodationReservation : ""
  Event ||--o| Proceedings : "M7 actes"
  Event ||--o{ ArchiveDeposit : "M7 BIB / ASJP"

  StoredFile ||--o{ SubmissionFile : ""
  StoredFile ||--o{ GeneratedDocument : ""
  User ||--o{ Notification : "e-mail + in-app"
  User ||--o{ AuditLog : ""
```

## Points de conception

| Sujet | Choix |
|---|---|
| Rôles | `UserRole` porte une portée (faculté, département, laboratoire) : un doyen ne voit et ne valide que sa faculté, un chef de département que son département. Le rôle de comité est propre à chaque manifestation (`CommitteeMember`). |
| Circuit de validation | `Event.status` (`DRAFT → PENDING_N2 → PENDING_N3 → APPROVED`, ou `CHANGES_REQUESTED` / `REJECTED`) ; chaque action est une ligne `EventValidation` (niveau, action, statut avant/après, commentaire, budget alloué). Les avis N1/N4 (`OPINION`) ne changent pas le statut. |
| Double aveugle | Les identités sont dans `SubmissionAuthor` et ne sont jamais sérialisées pour un évaluateur ; `SubmissionFile` conserve l’original et la version anonymisée (métadonnées PDF supprimées). Les évaluateurs sont présentés aux auteurs sous `anonLabel` (Évaluateur A, B…). |
| Conflits d’intérêts | Calculés à l’affectation (même établissement qu’un auteur, auteur lui-même) et enregistrés dans `ConflictOfInterest`. |
| Numérotation | `Submission.number` unique (préfixe de la manifestation + compteur), `Registration.reference`, `Registration.badgeNumber`. |
| Paiement | `PaymentTransaction` (une ligne par tentative, `idempotencyKey` unique, `cardLast4` seulement) ; `Payment` unique par inscription : un second débit est impossible. |
| Accès sans compte | `Registration.accessTokenHash` (SHA-256 du jeton envoyé par e-mail). |
| Documents | `GeneratedDocument` (reçu, badge, attestation) avec `verificationCode` public pour le QR code ; révocable. |
| Fichiers | `StoredFile` : stockage privé sur disque (volume Docker), servi uniquement après contrôle d’accès. |
| Traçabilité | `AuditLog` pour les actions sensibles ; `Notification` journalise chaque e-mail (statut d’envoi). |
