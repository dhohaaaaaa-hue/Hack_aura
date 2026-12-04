# Schéma de la base de données

PostgreSQL 16, géré par Prisma 7. La source de vérité est [`backend/prisma/schema.prisma`](../backend/prisma/schema.prisma) ; les migrations sont dans [`backend/prisma/migrations`](../backend/prisma/migrations).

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
  User ||--o{ DashboardTarget : "objectifs fixés"
```

## Points de conception

| Sujet | Choix |
|---|---|
| Comptes | `User.role` (`AccountRole` : STUDENT, TEACHER, LAB_DIRECTOR, ATS, DEAN_N2, RECTORAT_N3, DEPARTMENT_N1, EXTERNAL, ADMIN) est lu à la connexion. `matricule` (unique, 12 chiffres) et `email` (unique) sont facultatifs, mais une contrainte CHECK impose un matricule aux étudiants et un e-mail aux autres comptes. `affiliation` libre, rattachement faculté / département / laboratoire. |
| Rôles | `UserRole` porte une portée (faculté, département, laboratoire) : un doyen ne voit et ne valide que sa faculté, un chef de département que son département. Le rôle de comité est propre à chaque manifestation (`CommitteeMember`). |
| Circuit de validation | `Event.status` (`DRAFT → PENDING_N2 → PENDING_N3 → APPROVED`, ou `CHANGES_REQUESTED` / `REJECTED`) ; chaque action est une ligne `EventValidation` (niveau, action, statut avant/après, commentaire, budget alloué). Les avis N1/N4 (`OPINION`) ne changent pas le statut. |
| Double aveugle | Les identités sont dans `SubmissionAuthor` et ne sont jamais sérialisées pour un évaluateur ; `SubmissionFile` conserve l’original et la version anonymisée (métadonnées PDF supprimées). Les évaluateurs sont présentés aux auteurs sous `anonLabel` (Évaluateur A, B…). |
| Conflits d’intérêts | Calculés à l’affectation (même établissement qu’un auteur, auteur lui-même) et enregistrés dans `ConflictOfInterest`. |
| Numérotation | `Submission.number` unique (préfixe de la manifestation + compteur), `Registration.reference`, `Registration.badgeNumber`. |
| Tarifs | `EventFee.amount` (tarif de base) et bornes `minAmount` / `maxAmount` (multiples de 10, nulles = tarif fixe). `Registration.basePrice`, `negotiatedPrice`, `priceDelta` ; une contrainte impose `amount = negotiatedPrice` et `priceDelta = negotiatedPrice − basePrice`. |
| Fin de manifestation | `Event.endDate` + `endTime` (HH:MM) dans `Event.timezone` (`Africa/Algiers` par défaut) : l’attestation n’est servie qu’après cet instant. |
| Structure organisatrice | `Event.laboratoryId` ou, pour « Autre », `Event.laboratoryOther` (texte libre). |
| Paiement | `PaymentTransaction` (une ligne par tentative, `idempotencyKey` unique, `cardLast4` seulement) ; `Payment` unique par inscription : un second débit est impossible. |
| Accès sans compte | `Registration.accessTokenHash` (SHA-256 du jeton envoyé par e-mail). |
| Documents | `GeneratedDocument` (reçu, badge, attestation) avec `verificationCode` public pour le QR code ; révocable. Index unique `(kind, registrationId)` et création idempotente : un seul badge, un seul reçu, une seule attestation par inscription. |
| Fichiers | `StoredFile` : stockage privé sur disque (volume Docker), servi uniquement après contrôle d’accès. |
| Tableau de bord | `DashboardTarget` (une ligne par année : manifestations, participants, soumissions, enveloppe budgétaire), modifiable par le Rectorat et l’administrateur uniquement. Les indicateurs ne sont pas stockés : ils sont recalculés à chaque requête depuis les tables métier, dans le périmètre du rôle. |
| Traçabilité | `AuditLog` pour les actions sensibles ; `Notification` journalise chaque e-mail (statut d’envoi). |
