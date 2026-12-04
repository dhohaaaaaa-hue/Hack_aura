-- R6 Manifestations scientifiques — schéma SQLite
PRAGMA foreign_keys = ON;

-- Établissements (affiliations) : sert à la détection des conflits d'intérêt
CREATE TABLE IF NOT EXISTS institutions (
  id INTEGER PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  city TEXT,
  internal INTEGER NOT NULL DEFAULT 0          -- 1 = notre université
);

-- Structures internes (faculté > département / laboratoire)
CREATE TABLE IF NOT EXISTS units (
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('faculty','department','lab')),
  name TEXT NOT NULL,
  parent_id INTEGER REFERENCES units(id)
);

-- Comptes. Identifiant de connexion :
--   étudiants  -> matricule = année d'inscription + 8 chiffres (ex. 202348291037)
--   enseignants, personnels, externes -> adresse e-mail
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  login TEXT UNIQUE NOT NULL,
  email TEXT,
  password_hash TEXT,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('student','teacher','ats','dept','dean','rector','lab_director','external','admin')),
  title TEXT,                                   -- Pr, Dr, MCA...
  institution_id INTEGER REFERENCES institutions(id),
  unit_id INTEGER REFERENCES units(id),
  enrollment_year INTEGER,                      -- étudiants
  level TEXT,                                   -- L1..M2, Doctorat
  invite_token TEXT,                            -- invitation membre externe
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('conf_nat','conf_int','journee','workshop','seminaire')),
  title TEXT NOT NULL,
  title_en TEXT,
  organizer_id INTEGER NOT NULL REFERENCES users(id),
  unit_id INTEGER REFERENCES units(id),
  start_date TEXT,
  end_date TEXT,
  venue TEXT,
  room_code TEXT,
  objectives TEXT,
  description TEXT,
  description_en TEXT,
  budget_requested REAL,
  budget_allocated REAL,
  resources_allocated TEXT,
  budget_code TEXT,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','submitted','n2_approved','returned','published','closed','archived')),
  cfp_open TEXT,                 -- ouverture de l'appel
  cfp_deadline TEXT,             -- date limite de soumission
  review_deadline TEXT,          -- date limite d'évaluation
  notification_date TEXT,
  submission_format TEXT,
  reviewers_per_submission INTEGER NOT NULL DEFAULT 2,
  assignment_done INTEGER NOT NULL DEFAULT 0,
  fee_presenter REAL NOT NULL DEFAULT 0,
  fee_listener REAL NOT NULL DEFAULT 0,
  fee_student REAL NOT NULL DEFAULT 0,
  housing_quota INTEGER NOT NULL DEFAULT 0,
  submitted_at TEXT,
  published_at TEXT,
  ended_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Circuit de validation N2 (faculté) puis N3 (rectorat)
CREATE TABLE IF NOT EXISTS validations (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  level TEXT NOT NULL CHECK (level IN ('N2','N3')),
  decision TEXT NOT NULL CHECK (decision IN ('approved','rejected')),
  opinion TEXT NOT NULL,
  resources TEXT,
  budget_allocated REAL,
  budget_code TEXT,
  author_id INTEGER NOT NULL REFERENCES users(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS themes (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  label_en TEXT
);

-- Comité scientifique : rôle attribué PAR ÉVÉNEMENT
CREATE TABLE IF NOT EXISTS committee_members (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK (role IN ('president','reviewer')),
  external INTEGER NOT NULL DEFAULT 0,
  invited_at TEXT,
  accepted_at TEXT,
  UNIQUE (event_id, user_id)
);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY,
  number TEXT UNIQUE NOT NULL,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  theme_id INTEGER REFERENCES themes(id),
  submitter_id INTEGER NOT NULL REFERENCES users(id),
  title TEXT NOT NULL,
  abstract TEXT NOT NULL,
  keywords TEXT NOT NULL,
  file_path TEXT,
  file_name TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  parent_id INTEGER REFERENCES submissions(id),
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted','under_review','reviewed','accepted','rejected','minor_revision','revised','superseded','final')),
  decision TEXT,
  decision_at TEXT,
  final_file_path TEXT,
  session_label TEXT,            -- programme (bonus)
  slot TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Auteurs et affiliations (jamais exposés aux évaluateurs)
CREATE TABLE IF NOT EXISTS submission_authors (
  id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  institution_id INTEGER REFERENCES institutions(id),
  affiliation TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  reviewer_id INTEGER NOT NULL REFERENCES users(id),
  anon_label TEXT NOT NULL,                -- « Évaluateur A »
  scores TEXT,                             -- JSON {critère: note}
  overall REAL,
  recommendation TEXT CHECK (recommendation IN ('accept','minor_revision','reject')),
  comment_authors TEXT,
  comment_confidential TEXT,
  assigned_at TEXT NOT NULL DEFAULT (datetime('now')),
  submitted_at TEXT,
  reminders INTEGER NOT NULL DEFAULT 0,
  last_reminder_at TEXT,
  UNIQUE (submission_id, reviewer_id)
);

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY,
  reference TEXT UNIQUE NOT NULL,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id),
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  affiliation TEXT,
  category TEXT NOT NULL CHECK (category IN ('presenter','listener','student')),
  fee REAL NOT NULL,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed')),
  transaction_ref TEXT,
  paid_at TEXT,
  present INTEGER NOT NULL DEFAULT 0,
  checked_in_at TEXT,
  checked_in_by INTEGER REFERENCES users(id),
  housing INTEGER NOT NULL DEFAULT 0,
  housing_nights INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (event_id, email)                  -- pas de doublon au nouvel essai
);

-- Tentatives de paiement (passerelle simulée)
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY,
  registration_id INTEGER NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  transaction_ref TEXT UNIQUE NOT NULL,
  provider TEXT NOT NULL,
  amount REAL NOT NULL,
  status TEXT NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','succeeded','failed','timeout')),
  webhook_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('receipt','badge','certificate','proceedings','report','ack')),
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  code TEXT UNIQUE NOT NULL,                -- code de vérification QR
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (type, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY,
  user_id INTEGER REFERENCES users(id),
  email TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT,
  read_at TEXT,
  emailed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Journal horodaté (timelines + traçabilité)
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY,
  entity TEXT NOT NULL,
  entity_id INTEGER NOT NULL,
  action TEXT NOT NULL,
  actor_id INTEGER REFERENCES users(id),
  actor_label TEXT,
  details TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Mock R13 (salles) et M7 (BIB / ASJP)
CREATE TABLE IF NOT EXISTS rooms (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  capacity INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS room_bookings (
  id INTEGER PRIMARY KEY,
  room_code TEXT NOT NULL REFERENCES rooms(code),
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  label TEXT NOT NULL,
  event_id INTEGER REFERENCES events(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS archives (
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  system TEXT NOT NULL CHECK (system IN ('BIB','ASJP')),
  external_ref TEXT NOT NULL,
  payload TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (event_id, system)
);

CREATE INDEX IF NOT EXISTS idx_sub_event ON submissions(event_id);
CREATE INDEX IF NOT EXISTS idx_rev_reviewer ON reviews(reviewer_id);
CREATE INDEX IF NOT EXISTS idx_reg_event ON registrations(event_id);
CREATE INDEX IF NOT EXISTS idx_audit ON audit_log(entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id);
