export interface PublicEvent {
  id: string
  slug: string
  type: string
  typeLabel: string
  title: string
  titleEn: string | null
  description: string
  descriptionEn: string | null
  objectives: string
  location: string
  startDate: string
  endDate: string
  organizer: string
  laboratory: string | null
  laboratoryCode: string | null
  faculty: string
  themes: Array<{ id: string; name: string }>
  fees: { PRESENTER: number; ATTENDEE: number; STUDENT: number }
  importantDates: { submissionDeadline: string | null; notificationDate: string | null; registrationDeadline: string | null; startDate: string; endDate: string }
  cfp: { open: boolean; format: string }
  program: string | null
  committee: Array<{ name: string; institution: string; role: 'PRESIDENT' | 'EVALUATOR'; isExternal: boolean }>
  links: { submission: string | null; registration: string | null }
  stats: { registrations: number; submissions: number }
}

export type Lang = 'fr' | 'en' | 'ar'
export const langOf = (v: unknown): Lang => (v === 'en' || v === 'ar' ? v : 'fr')

/** Libellés de la page publique : français obligatoire, anglais conseillé, arabe (RTL) en bonus. */
export const T = {
  fr: {
    events: 'Événements',
    upcoming: 'Prochains événements',
    heroTitle: 'Manifestations scientifiques',
    heroText: 'Conférences, journées d’étude, workshops et séminaires de l’Université Badji Mokhtar – Annaba.',
    cfpOpen: 'Appel à communications ouvert',
    details: 'Voir l’événement',
    about: 'Présentation',
    objectives: 'Objectifs',
    themes: 'Thèmes',
    dates: 'Dates importantes',
    submissionDeadline: 'Date limite de soumission',
    notification: 'Notification aux auteurs',
    registrationDeadline: 'Clôture des inscriptions',
    event: 'Déroulement de l’événement',
    committee: 'Comité scientifique',
    president: 'Président(e)',
    member: 'Membre',
    external: 'externe',
    program: 'Programme',
    programSoon: 'Le programme détaillé sera publié après la sélection des communications.',
    fees: 'Droits d’inscription',
    PRESENTER: 'Présentateur',
    ATTENDEE: 'Auditeur',
    STUDENT: 'Étudiant',
    free: 'Gratuit',
    register: 'S’inscrire',
    submit: 'Soumettre une communication',
    format: 'Format des soumissions',
    registrationClosed: 'Inscriptions closes',
    organizedBy: 'Organisé par',
    where: 'Lieu',
    when: 'Dates',
    none: 'Aucun événement publié pour l’instant.',
    verify: 'Vérifier un document',
  },
  en: {
    events: 'Events',
    upcoming: 'Upcoming events',
    heroTitle: 'Scientific events',
    heroText: 'Conferences, study days, workshops and seminars at Badji Mokhtar University – Annaba.',
    cfpOpen: 'Call for papers open',
    details: 'View event',
    about: 'About',
    objectives: 'Objectives',
    themes: 'Topics',
    dates: 'Important dates',
    submissionDeadline: 'Submission deadline',
    notification: 'Author notification',
    registrationDeadline: 'Registration closes',
    event: 'Conference dates',
    committee: 'Scientific committee',
    president: 'Chair',
    member: 'Member',
    external: 'external',
    program: 'Programme',
    programSoon: 'The detailed programme will be published after paper selection.',
    fees: 'Registration fees',
    PRESENTER: 'Presenter',
    ATTENDEE: 'Attendee',
    STUDENT: 'Student',
    free: 'Free',
    register: 'Register',
    submit: 'Submit a paper',
    format: 'Submission format',
    registrationClosed: 'Registration closed',
    organizedBy: 'Organised by',
    where: 'Venue',
    when: 'Dates',
    none: 'No published events yet.',
    verify: 'Verify a document',
  },
  ar: {
    events: 'التظاهرات',
    upcoming: 'التظاهرات القادمة',
    heroTitle: 'التظاهرات العلمية',
    heroText: 'مؤتمرات وأيام دراسية وورشات وندوات جامعة باجي مختار – عنابة.',
    cfpOpen: 'دعوة للمشاركة مفتوحة',
    details: 'عرض التظاهرة',
    about: 'تقديم',
    objectives: 'الأهداف',
    themes: 'المحاور',
    dates: 'تواريخ مهمة',
    submissionDeadline: 'آخر أجل لإرسال المداخلات',
    notification: 'إشعار المؤلفين',
    registrationDeadline: 'غلق التسجيلات',
    event: 'تاريخ التظاهرة',
    committee: 'اللجنة العلمية',
    president: 'الرئيس(ة)',
    member: 'عضو',
    external: 'خارجي',
    program: 'البرنامج',
    programSoon: 'سيُنشر البرنامج المفصل بعد انتقاء المداخلات.',
    fees: 'رسوم التسجيل',
    PRESENTER: 'مقدّم مداخلة',
    ATTENDEE: 'مستمع',
    STUDENT: 'طالب',
    free: 'مجاني',
    register: 'التسجيل',
    submit: 'إرسال مداخلة',
    format: 'شكل المداخلات',
    registrationClosed: 'التسجيلات مغلقة',
    organizedBy: 'تنظيم',
    where: 'المكان',
    when: 'التاريخ',
    none: 'لا توجد تظاهرات منشورة حاليًا.',
    verify: 'التحقق من وثيقة',
  },
} satisfies Record<Lang, Record<string, string>>

export function fmtDate(d: string | null, lang: Lang, time = false) {
  if (!d) return '—'
  const locale = lang === 'en' ? 'en-GB' : lang === 'ar' ? 'ar-DZ' : 'fr-FR'
  return new Intl.DateTimeFormat(locale, time ? { dateStyle: 'long', timeStyle: 'short', timeZone: 'Africa/Algiers' } : { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(d))
}

export function fmtMoney(n: number, lang: Lang) {
  return `${new Intl.NumberFormat(lang === 'en' ? 'en-GB' : 'fr-FR', { maximumFractionDigits: 0 }).format(n)} ${lang === 'ar' ? 'دج' : 'DA'}`
}
