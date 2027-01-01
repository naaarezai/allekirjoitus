export type DocumentStatus = 'PENDING' | 'COMPLETED' | 'DECLINED' | 'EXPIRED';
export type SignerRole = 'SENDER' | 'RECIPIENT';
export type SignerStatus = 'PENDING' | 'SIGNED' | 'DECLINED';
export type FieldType = 'signature' | 'initials' | 'date' | 'text';

export interface DocumentRow {
  id: string;
  title: string;
  original_filename: string;
  stored_filename: string;
  signed_filename: string | null;
  page_count: number;
  file_size: number;
  original_sha256: string;
  final_sha256: string | null;
  message: string;
  status: DocumentStatus;
  manage_token: string;
  decline_reason: string | null;
  created_at: string;
  updated_at: string;
  expires_at: string;
  completed_at: string | null;
  emails_sent_at: string | null;
}

export interface SignerRow {
  id: string;
  document_id: string;
  role: SignerRole;
  name: string;
  email: string;
  sign_order: number;
  token: string;
  status: SignerStatus;
  signature_data: string | null;
  signature_method: string | null;
  signed_at: string | null;
  signed_ip: string | null;
  signed_user_agent: string | null;
  consent_accepted: number;
  invited_at: string | null;
  last_reminder_at: string | null;
  declined_at: string | null;
  decline_reason: string | null;
}

export interface FieldRow {
  id: string;
  document_id: string;
  signer_id: string;
  type: FieldType;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string | null;
  value: string | null;
  required: number;
  created_at: string;
}

export interface EventRow {
  id: number;
  document_id: string;
  actor_name: string | null;
  actor_email: string | null;
  event_type: string;
  details: string | null;
  ip_address: string | null;
  created_at: string;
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

export interface FieldInput {
  id?: string;
  signerRole: SignerRole;
  type: FieldType;
  page: number;
  x: number;
  y: number;
  width: number;
  height: number;
  label?: string | null;
  value?: string | null;
  required?: boolean;
}
