import nodemailer from 'nodemailer';
import { run } from '../db.js';
import { config } from '../config.js';

const transport = config.smtp ? nodemailer.createTransport({ ...config.smtp, secure: false, ignoreTLS: true }) : null;

/**
 * Notification in-app + e-mail (SMTP de test type MailHog si SMTP_HOST est défini).
 * `to` = utilisateur ({id,email}) ou simple adresse e-mail (participant externe sans compte).
 */
export function notify(to, subject, body, link = null) {
  const userId = typeof to === 'object' ? to.id : null;
  const email = typeof to === 'object' ? to.email || to.login : to;
  const info = run(
    'INSERT INTO notifications (user_id, email, subject, body, link) VALUES (?,?,?,?,?)',
    userId, email, subject, body, link,
  );
  if (transport && email) {
    const url = link ? (link.startsWith('http') ? link : config.baseUrl + link) : null;
    transport
      .sendMail({ from: config.mailFrom, to: email, subject, text: body + (url ? `\n\n${url}` : '') })
      .then(() => run('UPDATE notifications SET emailed = 1 WHERE id = ?', info.lastInsertRowid))
      .catch((e) => console.warn('[mail] envoi impossible :', e.message));
  }
}
