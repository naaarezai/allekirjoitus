import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';
import type {
  DocumentRow,
  DocumentStatus,
  EventRow,
  FieldRow,
  FieldType,
  SignerRole,
  SignerRow,
  SignerStatus,
} from './types.js';

const db = new DatabaseSync(config.dbPath);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    original_filename TEXT NOT NULL,
    stored_filename TEXT NOT NULL,
    signed_filename TEXT,
    page_count INTEGER NOT NULL DEFAULT 1,
    file_size INTEGER NOT NULL,
    original_sha256 TEXT NOT NULL,
    final_sha256 TEXT,
    message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'PENDING',
    manage_token TEXT NOT NULL UNIQUE,
    decline_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    completed_at TEXT,
    emails_sent_at TEXT
  );

  CREATE TABLE IF NOT EXISTS signers (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    role TEXT NOT NULL,
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    sign_order INTEGER NOT NULL DEFAULT 1,
    token TEXT NOT NULL UNIQUE,
    status TEXT NOT NULL DEFAULT 'PENDING',
    signature_data TEXT,
    signature_method TEXT,
    signed_at TEXT,
    signed_ip TEXT,
    signed_user_agent TEXT,
    consent_accepted INTEGER NOT NULL DEFAULT 0,
    invited_at TEXT,
    last_reminder_at TEXT,
    declined_at TEXT,
    decline_reason TEXT,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS fields (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    signer_id TEXT NOT NULL,
    type TEXT NOT NULL,
    page INTEGER NOT NULL,
    x REAL NOT NULL,
    y REAL NOT NULL,
    width REAL NOT NULL,
    height REAL NOT NULL,
    label TEXT,
    value TEXT,
    required INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE,
    FOREIGN KEY (signer_id) REFERENCES signers(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    document_id TEXT NOT NULL,
    actor_name TEXT,
    actor_email TEXT,
    event_type TEXT NOT NULL,
    details TEXT,
    ip_address TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_signers_document ON signers(document_id);
  CREATE INDEX IF NOT EXISTS idx_signers_token ON signers(token);
  CREATE INDEX IF NOT EXISTS idx_fields_document ON fields(document_id);
  CREATE INDEX IF NOT EXISTS idx_events_document ON events(document_id);
`);

export function generateId(): string {
  return crypto.randomUUID();
}

export function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function createDocumentRecord(doc: {
  id: string;
  title: string;
  originalFilename: string;
  storedFilename: string;
  pageCount: number;
  fileSize: number;
  originalSha256: string;
  message: string;
  manageToken: string;
  expiresAt: string;
}): DocumentRow {
  const now = nowIso();
  db.prepare(
    `INSERT INTO documents (
      id, title, original_filename, stored_filename, page_count, file_size,
      original_sha256, message, status, manage_token, created_at, updated_at, expires_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)`
  ).run(
    doc.id,
    doc.title,
    doc.originalFilename,
    doc.storedFilename,
    doc.pageCount,
    doc.fileSize,
    doc.originalSha256,
    doc.message,
    doc.manageToken,
    now,
    now,
    doc.expiresAt
  );
  return getDocumentById(doc.id)!;
}

export function createSignerRecord(signer: {
  id: string;
  documentId: string;
  role: SignerRole;
  name: string;
  email: string;
  signOrder: number;
  token: string;
  status?: SignerStatus;
  signatureData?: string | null;
  signatureMethod?: string | null;
  signedAt?: string | null;
  signedIp?: string | null;
  signedUserAgent?: string | null;
  consentAccepted?: boolean;
  invitedAt?: string | null;
}): SignerRow {
  db.prepare(
    `INSERT INTO signers (
      id, document_id, role, name, email, sign_order, token, status,
      signature_data, signature_method, signed_at, signed_ip, signed_user_agent,
      consent_accepted, invited_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    signer.id,
    signer.documentId,
    signer.role,
    signer.name,
    signer.email,
    signer.signOrder,
    signer.token,
    signer.status ?? 'PENDING',
    signer.signatureData ?? null,
    signer.signatureMethod ?? null,
    signer.signedAt ?? null,
    signer.signedIp ?? null,
    signer.signedUserAgent ?? null,
    signer.consentAccepted ? 1 : 0,
    signer.invitedAt ?? null
  );
  return getSignerById(signer.id)!;
}

export function createFieldRecord(field: {
  id: string;
  documentId: string;
  signerId: string;
  type: FieldType;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string | null;
  value?: string | null;
  required?: boolean;
}): void {
  db.prepare(
    `INSERT INTO fields (
      id, document_id, signer_id, type, page, x, y, width, height, label, value, required, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    field.id,
    field.documentId,
    field.signerId,
    field.type,
    field.page,
    field.x,
    field.y,
    field.width,
    field.height,
    field.label ?? null,
    field.value ?? null,
    field.required === false ? 0 : 1,
    nowIso()
  );
}

export function updateFieldValue(id: string, value: string | null): void {
  db.prepare(`UPDATE fields SET value = ? WHERE id = ?`).run(value, id);
}

export function deleteFieldsForSigner(signerId: string): void {
  db.prepare(`DELETE FROM fields WHERE signer_id = ?`).run(signerId);
}

export function logEvent(event: {
  documentId: string;
  actorName?: string | null;
  actorEmail?: string | null;
  eventType: string;
  details?: string | null;
  ipAddress?: string | null;
}): void {
  db.prepare(
    `INSERT INTO events (document_id, actor_name, actor_email, event_type, details, ip_address, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(
    event.documentId,
    event.actorName ?? null,
    event.actorEmail ?? null,
    event.eventType,
    event.details ?? null,
    event.ipAddress ?? null,
    nowIso()
  );
}

export function getDocumentById(id: string): DocumentRow | undefined {
  return db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id) as DocumentRow | undefined;
}

export function getDocumentByManageToken(token: string): DocumentRow | undefined {
  return db.prepare(`SELECT * FROM documents WHERE manage_token = ?`).get(token) as DocumentRow | undefined;
}

export function getSignerById(id: string): SignerRow | undefined {
  return db.prepare(`SELECT * FROM signers WHERE id = ?`).get(id) as SignerRow | undefined;
}

export function getSignerByToken(token: string): SignerRow | undefined {
  return db.prepare(`SELECT * FROM signers WHERE token = ?`).get(token) as SignerRow | undefined;
}

export function getSignersForDocument(documentId: string): SignerRow[] {
  return db
    .prepare(`SELECT * FROM signers WHERE document_id = ? ORDER BY sign_order ASC, rowid ASC`)
    .all(documentId) as unknown as SignerRow[];
}

export function getFieldsForDocument(documentId: string): FieldRow[] {
  return db
    .prepare(`SELECT * FROM fields WHERE document_id = ? ORDER BY page ASC, y ASC, x ASC`)
    .all(documentId) as unknown as FieldRow[];
}

export function getEventsForDocument(documentId: string): EventRow[] {
  return db
    .prepare(`SELECT * FROM events WHERE document_id = ? ORDER BY created_at ASC, id ASC`)
    .all(documentId) as unknown as EventRow[];
}

export function markSignerSigned(params: {
  signerId: string;
  signatureData: string;
  signatureMethod: string;
  signedIp: string | null;
  signedUserAgent: string | null;
}): void {
  const now = nowIso();
  db.prepare(
    `UPDATE signers
     SET status = 'SIGNED',
         signature_data = ?,
         signature_method = ?,
         signed_at = ?,
         signed_ip = ?,
         signed_user_agent = ?,
         consent_accepted = 1
     WHERE id = ?`
  ).run(
    params.signatureData,
    params.signatureMethod,
    now,
    params.signedIp,
    params.signedUserAgent,
    params.signerId
  );
}

export function markSignerDeclined(signerId: string, reason: string | null): void {
  const now = nowIso();
  db.prepare(
    `UPDATE signers
     SET status = 'DECLINED',
         declined_at = ?,
         decline_reason = ?
     WHERE id = ?`
  ).run(now, reason, signerId);
}

export function markSignerReminderSent(signerId: string): void {
  db.prepare(`UPDATE signers SET last_reminder_at = ? WHERE id = ?`).run(nowIso(), signerId);
}

export function updateDocumentStatus(
  documentId: string,
  status: DocumentStatus,
  extra?: {
    signedFilename?: string;
    finalSha256?: string;
    completedAt?: string;
    emailsSentAt?: string;
    declineReason?: string | null;
  }
): void {
  const doc = getDocumentById(documentId);
  if (!doc) return;
  db.prepare(
    `UPDATE documents
     SET status = ?,
         signed_filename = ?,
         final_sha256 = ?,
         completed_at = ?,
         emails_sent_at = ?,
         decline_reason = ?,
         updated_at = ?
     WHERE id = ?`
  ).run(
    status,
    extra?.signedFilename ?? doc.signed_filename,
    extra?.finalSha256 ?? doc.final_sha256,
    extra?.completedAt ?? doc.completed_at,
    extra?.emailsSentAt ?? doc.emails_sent_at,
    extra?.declineReason !== undefined ? extra.declineReason : doc.decline_reason,
    nowIso(),
    documentId
  );
}

export function markDocumentExpiredIfNeeded(doc: DocumentRow): DocumentRow {
  if (doc.status === 'PENDING' && new Date(doc.expires_at).getTime() < Date.now()) {
    updateDocumentStatus(doc.id, 'EXPIRED');
    logEvent({
      documentId: doc.id,
      eventType: 'EXPIRED',
      details: 'Asiakirjan allekirjoitusaika umpeutui.',
    });
    return getDocumentById(doc.id)!;
  }
  return doc;
}

export function getExpiredDocumentsForCleanup(): DocumentRow[] {
  const cutoff = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  return db
    .prepare(`SELECT * FROM documents WHERE status = 'EXPIRED' AND updated_at < ?`)
    .all(cutoff) as unknown as DocumentRow[];
}

export function deleteDocumentRecord(documentId: string): void {
  db.prepare(`DELETE FROM documents WHERE id = ?`).run(documentId);
}

export function getStats(): { total: number; completed: number; pending: number } {
  const total = (db.prepare(`SELECT COUNT(*) AS c FROM documents`).get() as { c: number }).c;
  const completed = (
    db.prepare(`SELECT COUNT(*) AS c FROM documents WHERE status = 'COMPLETED'`).get() as { c: number }
  ).c;
  const pending = (
    db.prepare(`SELECT COUNT(*) AS c FROM documents WHERE status = 'PENDING'`).get() as { c: number }
  ).c;
  return { total, completed, pending };
}
