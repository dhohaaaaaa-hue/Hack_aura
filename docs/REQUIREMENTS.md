# R6 requirements checklist (CDC v6 PDF → code)

Last checked: 4 December 2026 (second audit, branch `tT`), against the official PDF "Cahier des charges Hackathon — R6 Manifestations scientifiques" (10 pages). Every ✅ below was re-run in this audit: `npm test` (97/97), `e2e/jury-scenario.mjs` (24/24) and `e2e/a11y-mobile.mjs` (23/23 pages), on a local install without Docker.

Legend: ✅ implemented and covered by an automated test · 🟡 implemented, partial or covered only manually · ❌ not implemented.
"Jury scenario" = the 22-step demo scenario of § 8, automated twice: through the API (`backend/test/scenario.test.ts`) and in Chromium through the UI (`e2e/jury-scenario.mjs`, 24/24 steps on 4 Dec 2026).

## M1 and M2: event, validation, public page (mandatory)

| ID | Requirement | Status | Where | Proof |
|---|---|---|---|---|
| EV-01 | Proposal form: type (national/international conference, study day, workshop, seminar), organizer, dates, place, objectives, estimated budget; real-time validation; saved draft | ✅ | `backend/src/modules/events.ts`, `frontend/app/espace/manifestations/nouvelle` | Jury scenario step 1 (UI, 4-step form, draft) |
| EV-02 | Validation N2 then N3, reasoned opinion, allocated resources and budget code; a refusal returns the file to the organizer with the reason | ✅ | `events.ts` `POST /events/{id}/validations` | Scenario steps 3–4; `requirements.test.ts` (N2 refusal: reason mandatory, status "refusée", organizer can resubmit, reason in timeline) |
| EV-03 | Scientific committee: internal and external members, president / evaluator roles; an external member receives an invitation and reaches their space | ✅ | `committees.ts` (account created + invitation e-mail with a 7-day link) | Scenario "préparation" (5–6 members, 2 external); UI steps 9–10 run as the two external evaluators |
| EV-04 | Public page generated from data (presentation, themes, key dates, committee, program, registration and submission links), without login, published only after N3 | ✅ | `events.ts` `/public/events`, `frontend/app/manifestations/[id]` | Scenario step 2 (404 while pending), step 5 (200 without login); `requirements.test.ts` (404 after a refusal) |
| W1 | Timeline with timestamps for every step | ✅ | `EventValidation` table, "Historique" on the event page | Scenario step 4 checks actor + timestamp on each history entry |
| EV-05 (bonus) | Room choice with availability check at R… (simulated API) | ❌ | — | — |
| EV-06 (bonus) | Detailed program built from accepted papers, updated on the public page | 🟡 | Program entered by the organizer and shown on the public page; not generated from accepted papers | — |

## M3: call for papers and double-blind evaluation (mandatory)

| ID | Requirement | Status | Where | Proof |
|---|---|---|---|---|
| CO-01 | Call published with themes, key dates, format; submissions refused after the deadline | ✅ | `submissions.ts` | `requirements.test.ts` (422 after deadline, nothing created) |
| CO-02 | Online submission: title, abstract, keywords, authors + affiliations, full PDF; acknowledgment with a submission number | ✅ | `submissions.ts`, `frontend/app/espace/soumissions` | Scenario step 6 (number `XXX-0001` + notification) |
| CO-03 | Automatic assignment of N evaluators (configurable, 2 by default), balanced load, no evaluator from the authors' institution | ✅ | `assignment.ts`. Anyone who can see the authors (committee president, organizer, director of the organizing lab, administrator) is never assigned | `unit.test.ts` (default 2, configurable N, balance, conflicts, people who see authors), `double-blind.test.ts` (no same-institution or self assignment anywhere in the data), scenario 7–8 |
| CO-04 | Double blind enforced by the server, including API metadata; authors never see evaluators | ✅ | `serializers.ts` (role-filtered views), `pdf.ts` (PDF metadata stripped), signed URL points evaluators to the anonymized copy | Scenario 9 and 12; `requirements.test.ts` (signed URL → anonymized PDF without author metadata); `double-blind.test.ts`: every evaluator and every author of the demo data, every route open to them, raw JSON and served PDF searched for the hidden identities |
| CO-05 | Weighted criteria form, comment to authors, confidential comment to committee; global score computed | ✅ | `submissions.ts`, `EvaluationCriterion` | `unit.test.ts` (weighted /20), scenario 10 |
| CO-06 | President dashboard: progress, scores, decision (accepted / rejected / minor revision); reminder of late evaluators | ✅ | `/espace/comite`, `dashboard.ts` `/committee/{id}/remind`, automatic reminders in `scheduler.ts` | `dashboard.test.ts` (progress without identities, reminder once per 24 h) |
| CO-07 | Decision notification with anonymized report (no evaluator name) | ✅ | `evaluationReportPdf` | Scenario 12 (report says "Évaluateur A/B") |
| CO-08 (bonus) | Revised version linked to the original submission | ✅ | `SubmissionFile.version` | Manual |

Note: W2 says assignment happens "at closure". The platform assigns as soon as a paper is submitted (and the president can re-run it), so the 7-minute demo can show it live. Same rules apply.

## M4 and M5: registration, payment, badges, certificates (mandatory)

| ID | Requirement | Status | Where | Proof |
|---|---|---|---|---|
| IN-01 | Registration by category (presenter, attendee, student) with a price per category | ✅ | `registrations.ts`, `pricing.ts` | `changes.test.ts` (server recomputes the price), scenario 13 |
| IN-02 | Simulated SATIM/CIB/Dahabia gateway, success or failure; a failure keeps "awaiting payment", no duplicate on retry; idempotent webhook | ✅ | `payments.ts` (idempotency key, row lock, HMAC webhook) | Scenario 14–16 (UI includes a double click); `requirements.test.ts` (webhook replay: 1 payment, 1 badge) |
| IN-03 | Automatic electronic receipt: PDF with amount, date, transaction reference | ✅ | `pdf.ts` | Scenario 17 |
| IN-04 | Personal PDF badge with QR; ATS scan confirms registration and payment | ✅ | `attendance.ts`, `/espace/presence` (camera or code) | Scenario 18–20 (second scan detected) |
| IN-05 | Certificate PDF with verification QR, after the event, only for attendees marked present; public verification page | ✅ | `/verification?code=…` | `changes.test.ts` (locked before end, refused to absentees), scenario 21–22 |
| IN-06 (bonus) | CSV export of registrants and check-in; present / registered statistics | ✅ | `registrations.ts` export, dashboard | `dashboard.test.ts` |
| IN-07 (bonus) | University residence accommodation with a quota | ✅ | `bonus.ts` (M6, row lock against overbooking) | `bonus.test.ts` (5 simultaneous requests for 2 rooms → 2 accepted, 3 refused; quota cannot drop below bookings; a cancellation frees a room) |

## M7: post-event (bonus)

| ID | Requirement | Status | Where | Proof |
|---|---|---|---|---|
| PO-01 | Final versions and proceedings PDF with table of contents | ✅ | `bonus.ts` | `bonus.test.ts` (PDF generated from accepted papers, BibTeX with simulated DOIs) |
| PO-02 | Archive proceedings in BIB (simulated API) | ✅ | `bonus.ts` | `bonus.test.ts` (refused before the PDF exists, then accepted, audited) |
| PO-03 | Send proceedings to ASJP for indexing (simulated API) | ✅ | `bonus.ts` | `bonus.test.ts` |
| PO-04 | Automatic final report (participation, financial, scientific) sent to N2 and N3 | ✅ | `dashboard.ts`, `bonus.ts` (`POST /events/{id}/final-report/send` notifies the dean of the faculty and the Rectorate, in-app + e-mail) | `dashboard.test.ts`; `bonus.test.ts` (organizer, N2, N3 allowed; evaluator, author, ATS refused; send notifies dean + Rectorate) |
| W4 | Closure timeline: steps done / in progress / to come, each timestamped (final versions, proceedings, BIB, ASJP, report sent); reminder to accepted authors without a final version | ✅ | `bonus.ts` `GET /events/{id}/closure`, `POST /events/{id}/final-versions/remind`; `/espace/archives` | `bonus.test.ts` (W4 test) |

## Roles and access (§ 3)

| Profile | Status | Notes |
|---|---|---|
| A2 teacher / organizer, N4 lab director | ✅ | Both can propose (scenario starts with N4) |
| Committee member (internal/external), author | ✅ | Per event, not global (`auth.test.ts`) |
| A1/A2/A3/external participant | ✅ | Registration with or without an account |
| A3 ATS staff | ✅ | Registrant list, badge scan; no budget |
| N1 department | ✅ | Read only (◎) on its department |
| N2 faculty, N3 rectorate | ✅ | First and final validation |
| Five demo accounts (organizer, evaluator, external author, N2, N3) | ✅ | One account per profile (12 + events office), each with its own random password and unique matricule, listed in `backend/seed-accounts.local.json` (git-ignored); no demo account in the UI |

RBAC matrix: Events A1 ✗, A2 ✓, A3 ◎, N1 ◎, N2 ✓, N3 ✓, N4 ✓; Registrations A1–A3 ✓, N1–N4 ◎. Enforced server side on every route (`permissions.ts`), tested in `auth.test.ts` and `dashboard.test.ts`.

## Non-functional requirements (§ 7)

| Topic | Status | Notes |
|---|---|---|
| Confidentiality: server-side double blind; PDF served by signed, temporary URL | ✅ | HMAC token, 5 minutes, no storage path or identity in the token (`storage.ts`, `files.ts`); tested |
| Security: auth for private spaces, server-side rights, no card data, timestamped log | ✅ | httpOnly session, CSRF header, bcrypt, rate limits, `AuditLog`; only the simulated last 4 digits are kept |
| Authenticity: receipts, badges, certificates carry a verifiable QR | ✅ | Public verification page masks the holder's name |
| Responsive from 360 px, badge scan from a phone | ✅ | `e2e/a11y-mobile.mjs`: 8 public pages (FR/EN/AR) and 22 private pages of 9 profiles, including the ATS scan page, at 360 px: no horizontal overflow, no JS error |
| Performance: first display < 1.5 s, public page withstands a peak (cache) | 🟡 | Pages fully loaded (network idle) in 0.6–0.9 s on a local production build (`a11y-mobile.mjs` prints the times); anonymous public API responses cached 30 s (tested); no load test |
| French required, English advised, Arabic RTL bonus | ✅ | Public site in FR/EN/AR; private spaces in French |
| Accessibility: keyboard navigation and contrast (WCAG AA target) | ✅ | `e2e/a11y-mobile.mjs`: axe-core WCAG 2.0/2.1 A + AA rules report 0 violations on the 30 pages (contrast, labels, accessible names, keyboard-reachable scroll areas). Automated rules cover part of WCAG only; no manual screen-reader audit |
| Resilience: gateway timeout keeps the registration pending, retry possible | ✅ | Test card `4000 0000 0000 0119`; payments stuck too long are expired by the scheduler |

## Deliverables (§ 8)

| Deliverable | Status |
|---|---|
| Git repo with README (one-command install, demo accounts) | ✅ `docker compose up --build`, or without Docker: `./scripts/setup-local.sh` then `./scripts/dev.sh` |
| App deployable or runnable locally | ✅ |
| OpenAPI / Swagger, including the payment mock | ✅ `http://localhost:4000/api/docs` |
| Database schema | ✅ `docs/schema.md` |
| Demo data: 1 conference in open call, 4 themes, 6 committee members (2 external), 12 submissions from 3 institutions, 30 registrations over 3 categories | ✅ CIIA 2027 in the seed: 4 themes, 6 members (2 external), 12 submissions (UBMA, USTHB, Guelma), 30 registrations (8 presenters, 8 attendees, 14 students) |

## Additions not in the PDF (kept, do not contradict it)

- Two extra event types (Symposium, Competition) and a fourth fee category "Staff" (optional per event).
- Advisory N1/N4 opinion before N2, negotiated price in steps of 10 DA, student login by 12-digit matricule, annual targets on the dashboard (Rectorate only).

## Open items

1. EV-05 (bonus): simulated room booking API (R13). Not started.
2. EV-06 (bonus): generate the program from accepted papers instead of manual entry.
3. No CI pipeline: the test suites are run by hand (commands in the README).
4. No load test of the public page (only the 30 s cache is tested).
