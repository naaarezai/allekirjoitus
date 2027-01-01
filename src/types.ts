export type DocumentStatus = 'PENDING' | 'COMPLETED' | 'DECLINED' | 'EXPIRED';
export type SignerRole = 'SENDER' | 'RECIPIENT';
export type SignerStatus = 'PENDING' | 'SIGNED' | 'DECLINED';
export type FieldType = 'signature' | 'initials' | 'date' | 'text';
export type SignatureMethod = 'draw' | 'type' | 'upload';

export interface OverlayField {
  id: string;
  signerRole: SignerRole;
  type: FieldType;
  page: number; // 1-indexed
  x: number; // 0..1 relative to page width
  y: number; // 0..1 relative to page height (top-left)
  width: number; // 0..1
  height: number; // 0..1
  label?: string | null;
  value?: string | null;
  required?: boolean;
  isNew?: boolean; // added locally by signer
}

export interface DocumentSummary {
  id: string;
  title: string;
  originalFilename: string;
  pageCount: number;
  fileSize: number;
  originalSha256: string;
  finalSha256: string | null;
  message: string;
  status: DocumentStatus;
  declineReason: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
  completedAt: string | null;
  emailsSentAt: string | null;
}

export interface SignerSummary {
  id: string;
  role: SignerRole;
  name: string;
  email: string;
  status: SignerStatus;
  signatureMethod: string | null;
  signedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  signUrl?: string;
  lastReminderAt?: string | null;
}

export interface EventSummary {
  id: number;
  actorName: string | null;
  actorEmail: string | null;
  eventType: string;
  details: string | null;
  createdAt: string;
}

export interface EmailLogItem {
  id: string;
  to: string;
  subject: string;
  kind: 'INVITE' | 'SENDER_ACTION' | 'REMINDER' | 'COMPLETED' | 'DECLINED';
  delivered: boolean;
  previewNote?: string;
  actionUrl?: string;
  sentAt: string;
}

export interface SignViewResponse {
  document: DocumentSummary;
  signer: SignerSummary;
  otherSigners: SignerSummary[];
  fields: Array<OverlayField & { signerId: string }>;
  pdfUrl: string;
  signedPdfUrl: string | null;
}

export interface ManageViewResponse {
  document: DocumentSummary;
  signers: SignerSummary[];
  events: EventSummary[];
  originalPdfUrl: string;
  signedPdfUrl: string | null;
  smtpConfigured: boolean;
}

export interface CreateDocumentResponse {
  document: DocumentSummary;
  manageToken: string;
  manageUrl: string;
  senderSignUrl: string;
  recipientSignUrl: string;
  smtpConfigured: boolean;
  emailResults: EmailLogItem[];
  signers: SignerSummary[];
}

export interface LocalRecentDoc {
  id: string;
  title: string;
  recipientName: string;
  recipientEmail: string;
  manageToken: string;
  manageUrl: string;
  createdAt: string;
}

export interface SignatureResult {
  dataUrl: string;
  method: SignatureMethod;
}
