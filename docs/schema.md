# Schéma de la base de données

SQLite (module `node:sqlite` intégré à Node 22, aucune dépendance native). Le DDL complet est dans [`server/src/schema.sql`](../server/src/schema.sql).

```mermaid
erDiagram
  institutions ||--o{ users : "affiliation"
  units ||--o{ units : "faculté > département > labo"
  units ||--o{ users : "rattachement"
  units ||--o{ events : "structure porteuse"
  users ||--o{ events : "organise"
  events ||--o{ validations : "N2 puis N3"
  events ||--o{ themes : ""
  events ||--o{ committee_members : "comité (rôle par événement)"
  users ||--o{ committee_members : ""
  events ||--o{ submissions : "appel"
  submissions ||--o{ submissions : "versions révisées (parent_id)"
  submissions ||--o{ submission_authors : "auteurs + affiliations"
  institutions ||--o{ submission_authors : "conflits d'intérêt"
  submissions ||--o{ reviews : "évaluations"
  users ||--o{ reviews : "évaluateur"
  events ||--o{ registrations : "inscriptions"
  registrations ||--o{ payments : "tentatives (passerelle simulée)"
  events ||--o{ room_bookings : "R13"
  events ||--o{ archives : "BIB / ASJP"

  users { int id PK
    text login UK "matricule (année + 8 chiffres) ou e-mail"
    text role "student, teacher, ats, dept, dean, rector, lab_director, external"
    int enrollment_year "étudiants"
    text invite_token "membre externe invité" }
  events { int id PK
    text slug UK
    text type "conf_nat, conf_int, journee, workshop, seminaire"
    text status "draft, submitted, n2_approved, returned, published, closed, archived"
    real budget_requested
    real budget_allocated
    text budget_code
    text cfp_open
    text cfp_deadline
    int reviewers_per_submission "2 par défaut" }
  validations { int id PK
    text level "N2 / N3"
    text decision "approved / rejected"
    text opinion "avis motivé" }
  submissions { int id PK
    text number UK "R6-01-007"
    int version
    int parent_id FK
    text status
    text decision }
  reviews { int id PK
    text anon_label "Évaluateur A"
    text scores "JSON par critère"
    real overall "calculée côté serveur"
    text comment_authors
    text comment_confidential }
  registrations { int id PK
    text reference UK
    text email "UNIQUE(event_id, email) : pas de doublon"
    text category "presenter, listener, student"
    text payment_status "pending, paid"
    int present }
  payments { int id PK
    text transaction_ref UK
    text status "initiated, succeeded, failed, timeout"
    int webhook_count "rejeux idempotents" }
  documents { int id PK
    text type "receipt, badge, certificate, ack, proceedings, report"
    text code UK "code de vérification QR" }
```

Tables transverses : `notifications` (in-app + e-mail) et `audit_log` (journal horodaté des validations, décisions, paiements et pointages, qui alimente aussi les timelines).

## Choix de modélisation

| Règle métier | Implémentation |
|---|---|
| Rôles « évaluateur » et « auteur » par événement | `committee_members(event_id, user_id, role)` ; l'auteur est `submissions.submitter_id`, sans rôle global |
| Conflit d'intérêt | `submission_authors.institution_id` comparé à `users.institution_id` de l'évaluateur |
| Double aveugle | Les évaluateurs ne lisent qu'une vue en liste blanche (`blindSubmission`) ; les auteurs ne reçoivent que `anon_label` |
| Pas de doublon d'inscription | Contrainte `UNIQUE(event_id, email)` + reprise de l'inscription non payée |
| Webhook idempotent | Transition d'état unique sur `payments.status`, rejeux comptés dans `webhook_count` |
| Documents vérifiables | `documents.code` aléatoire (~50 bits), un par (type, cible), encodé dans le QR Code `/verify/{code}` |
