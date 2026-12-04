# Suivi — reconstruction R6 (v2)

L’ancienne version (Next.js + Express, PR #1) reste dans l’historique Git et sur la branche `r6-platform`.

| Phase | Contenu | État |
|---|---|---|
| 1 | Fondations : schéma complet de la base, authentification, RBAC, journal, validation, erreurs, OpenAPI, mises en page, comptes de démo, installation sans Docker | Terminé |
| 2 | M1 création et validation N2/N3, comité scientifique | Terminé |
| 3 | M2 page publique | Terminé |
| 4 | M3 appel à communications et évaluation en double aveugle | Terminé |
| 5 | M4 inscriptions et paiement simulé | Terminé |
| 6 | M5 badges QR et attestations | Terminé |
| 7 | Tableau de bord N1/N2/N3 et bonus M6, M7, BIB, ASJP, rapport final | Terminé |

## Phase 1 — vérifications

| Vérification | Résultat |
|---|---|
| `cd api && npm test` | 12/12 (connexion, validation, cookie httpOnly, CSRF, 401, déconnexion, compte externe, matrice RBAC, comptes de démo, journal, OpenAPI) |
| `cd web && npm run lint && npm run typecheck` | 0 erreur |
| `./scripts/setup.sh` | Réussi |
| Connexion du doyen dans Chromium (1280 px et 360 px) | Réussi, pas de débordement horizontal, aucune erreur JavaScript |

## Phase 2 — M1 : vérifications

| Exigence | Preuve |
|---|---|
| EV-01 formulaire validé en temps réel, brouillon | `api/test/m1-events.test.ts` (erreurs par champ, brouillon A2) ; Chromium : message affiché à la saisie, brouillon enregistré |
| Seuls A2 et N4 proposent | test : A1, A3, N2, externe → 403 |
| EV-02 N2 puis N3, avis motivé, budget alloué, code budgétaire généré | test complet du circuit (refus N2 motivé → correction → avis favorable → budget N3, code `R6-AAAA-FAC-XXXX`) ; Chromium : doyen puis rectorat (écran 360 px) |
| Un refus renvoie le dossier avec le motif | test : statut « refusé », motif visible, modification et nouvelle soumission possibles, organisateur notifié |
| Timeline horodatée + journal | test : 3 décisions horodatées avec leur auteur, actions dans `ActivityLog` |
| EV-03 comité interne/externe, président/évaluateur, invitation | test : un seul président, invitation d’une personne inconnue, activation du compte, rôle « évaluateur » par événement ; Chromium : l’invité active son accès et voit l’événement |
| N1 lecture seule de son département | test |

`cd api && npm test` : 24/24.

## Phase 3 — M2 : vérifications

| Exigence | Preuve |
|---|---|
| EV-04 page générée à partir des données : présentation, thèmes, dates clés, comité, programme, liens d’inscription et de soumission | `api/test/m2-public.test.ts` ; page `/evenements/{slug}` rendue côté serveur |
| Publiée seulement après N3, sans connexion | test : 404 en brouillon, en attente N2, en attente N3 ; 200 après N3 ; absente de la liste avant ; Chromium : 404 sur un dossier en attente |
| Aucune donnée interne exposée | test : ni budget, ni avis, ni e-mails, ni ressources |
| Responsive dès 360 px | Chromium : accueil et page de la conférence à 360 px, pas de débordement horizontal |
| Français, anglais (conseillé), arabe RTL (bonus) | `?lang=en` (titre et présentation en anglais quand ils existent), `?lang=ar` (libellés en arabe, mise en page de droite à gauche) |
| Performance (cache) | réponses anonymes de l’API en cache 15 s, jamais pour un utilisateur connecté (test) |

## Phase 4 — M3 : vérifications

| Exigence | Preuve |
|---|---|
| Configuration de l’appel : thèmes, format, dates, critères pondérés (somme = 100), nombre d’évaluateurs (2 par défaut) | `api/test/m3-review.test.ts` ; panneau « Appel à communications » sur la fiche de l’événement |
| Soumission : titre, résumé, mots-clés, auteurs, affiliations, PDF ; numéro unique et accusé de réception | test ; Chromium : auteur externe (Guelma) soumet depuis la page publique sur mobile 360 px |
| Refus après la date limite | test : 422 après échéance |
| Affectation automatique équilibrée, sans conflit d’établissement | `api/test/unit.test.ts` (algorithme) ; test sur les données de démo : aucun évaluateur du même établissement qu’un auteur |
| Double aveugle strict côté serveur (API et métadonnées PDF) | tests : l’évaluateur ne reçoit ni auteurs, ni déposant, ni nom de fichier ; PDF anonymisé sans auteur, titre ni XMP ; l’auteur ne voit ni le nom des évaluateurs ni les commentaires confidentiels ; Chromium : pages vérifiées sans « Mansouri » ni « Guelma » |
| Grille pondérée, commentaire aux auteurs, commentaire confidentiel | test : total pondéré sur 20 (16,8) ; une seule évaluation par affectation |
| Tableau de bord du président : avancement, notes, retards, décisions (acceptée, refusée, révision mineure) | page `/espace/comite/{id}` ; test des décisions ; relance des retardataires au plus une fois par 24 h ; rappel automatique 3 jours avant l’échéance |
| Rapport anonymisé à l’auteur | test du contenu du rapport ; téléchargement PDF depuis `/espace/soumissions/{id}` |
| Fichiers par URL signée temporaire (5 min) | tests unitaires : signature, expiration, falsification |
| Révisions (bonus) | non fait : la décision « révision mineure » est enregistrée, sans dépôt d’une nouvelle version |

`cd api && npm test` : 45/45.

## Phase 5 — M4 : vérifications

| Exigence | Preuve |
|---|---|
| IN-01 inscription en ligne par catégorie, tarif selon la catégorie | `api/test/m4-registration.test.ts` (3 000 / 2 000 / 500 DA) ; Chromium à 360 px : le montant affiché suit la catégorie choisie |
| Inscription sans compte, ou rattachée au compte connecté | clé personnelle (lien e-mail, seule l’empreinte est stockée) ; test : un compte retrouve son inscription, un autre utilisateur est refusé |
| IN-02 passerelle SATIM / CIB / Edahabia simulée avec succès ou échec | page `/paiement/{ref}` ; cartes de test uniquement (une vraie carte est refusée) ; webhook signé HMAC |
| Un échec laisse l’inscription « en attente de paiement », sans doublon au nouvel essai | test W3 : refus, banque sans réponse, puis succès → 1 inscription, 1 transaction réussie, 1 reçu ; Chromium : refus puis succès |
| Idempotence | même clé d’idempotence → même transaction ; webhook rejoué sans effet ; deux succès simultanés → un seul encaissé (verrou sur l’inscription) |
| Résilience : passerelle sans réponse | la transaction reste en attente, l’inscription aussi ; un nouvel essai abandonne l’ancien |
| IN-03 reçu PDF avec montant, date, référence de transaction | test du contenu ; QR Code vers `/verification/{code}` ; vérification publique testée (sans e-mail) |
| Aucune donnée de carte stockée | seuls les 4 derniers chiffres arrivent par le webhook |
| IN-06 (bonus) liste des inscrits exportable en CSV, statistiques | panneau « Inscriptions » de la fiche événement ; CSV protégé contre l’injection de formules ; accès organisateur, ATS, N1–N3 (lecture) ; étudiant et autre faculté refusés |
| Données de démo | 30 inscriptions CIIA : 8 présentateurs, 14 auditeurs, 8 étudiants ; 24 payées, 6 en attente (dont 3 après un échec) |

`cd api && npm test` : 52/52.

## Phase 6 — M5 : vérifications

| Exigence | Preuve |
|---|---|
| IN-04 badge nominatif PDF avec QR Code | `api/test/m5-attendance.test.ts` ; badge A6 (nom, établissement, catégorie, QR) téléchargeable une fois l’inscription payée, refusé avant |
| Le scan du QR Code par l’ATS confirme l’inscription et le paiement | page `/espace/accueil` : caméra du navigateur (lecture du QR), appareil photo du téléphone (le QR ouvre la page), lecteur ou saisie, recherche par nom ; résultat : entrée autorisée, déjà enregistré, paiement non confirmé, badge refusé |
| Pointage à l’entrée | test : présence enregistrée une seule fois, même pour deux scans simultanés ; refus d’un impayé, d’un badge d’un autre événement, hors des dates ; étudiant refusé ; Chromium : lien du QR, puis caméra simulée avec un vrai QR Code |
| IN-05 attestation PDF avec QR Code, après l’événement, aux présents | test : refusée avant la fin et aux absents ; l’organisateur délivre les attestations (e-mail) ; Chromium : téléchargement par l’étudiant |
| Page publique de vérification | `/verification/{code}` : document authentique ou introuvable, sans e-mail ; testée pour un reçu et une attestation |
| Données de démo | journée d’étude aujourd’hui (10 inscrits, 3 déjà pointés) et séminaire passé (6 présents, 4 attestations déjà délivrées) |

`cd api && npm test` : 57/57.

## Phase 7 — tableau de bord N1 / N2 / N3 : vérifications

| Exigence | Preuve |
|---|---|
| Tableau de bord réservé au département (N1), au doyen (N2), au rectorat (N3) | `api/test/dashboard.test.ts` : refusé à l’étudiant, l’enseignant, l’ATS, l’externe |
| Périmètre calculé côté serveur | test : N1 son département, N2 sa faculté (l’autre doyen ne voit pas la CIIA), N3 toute l’université avec filtre par faculté |
| Indicateurs : événements, participants, présence, recettes, budget, communications | page `/espace/tableau-de-bord` ; Chromium N3 (1280 px), N2 (390 px, sans débordement), N1 |
| Événements des enseignants, avis et décisions N2/N3 (échanges de validation), inscriptions d’étudiants, historique horodaté | sections du tableau de bord, testées par l’API |

`cd api && npm test` : 60/60.

## Phase 7 — bonus : vérifications

| Exigence | Preuve |
|---|---|
| IN-07 hébergement en résidence, quota respecté | `api/test/bonus.test.ts` : quota non réductible sous les réservations, dernière place disputée par deux demandes simultanées → une seule obtenue (verrou), inscription impayée refusée, libération ; Chromium : réservation par l’étudiant |
| PO-01 versions finales et livre d’actes (PDF avec sommaire) | dépôt par l’auteur d’une communication acceptée seulement (PDF vérifié) ; actes : couverture, sommaire avec numéros de page, articles, pagination ; Chromium : dépôt par l’autrice USTHB, génération et téléchargement (7 pages) |
| PO-02 archivage BIB (API simulée) | `POST /api/mock/bib/records` ; cote et notice bibliographique, empreinte SHA-256 du PDF |
| PO-03 transmission ASJP (API simulée) | `POST /api/mock/asjp/submissions` ; uniquement après BIB, DOI de test `10.5555/…`, idempotent |
| PO-04 rapport final automatique (participatif, financier, scientifique), envoyé à N2 et N3 | test des chiffres et des droits (doyen de la faculté oui, autre doyen non) ; envoi après l’événement seulement, notification au doyen et au rectorat |
| Révision mineure avec nouvelle version (bonus CO-08) | non fait |
| Réservation des salles R (bonus EV) | non fait |

`cd api && npm test` : 63/63. `cd web && npx next build` : OK.

