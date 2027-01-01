import type {
  CreateDocumentResponse,
  DocumentSummary,
  EmailLogItem,
  FieldType,
  ManageViewResponse,
  OverlayField,
  SignatureMethod,
  SignViewResponse,
  SignerSummary,
} from '../types';

async function readJson<T>(res: Response): Promise<T> {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = (data as { error?: string }).error || 'Pyynnön käsittely epäonnistui.';
    throw new Error(message);
  }
  return data as T;
}

export async function fetchHealth(): Promise<{
  ok: boolean;
  smtpConfigured: boolean;
  maxPdfMb: number;
  retentionDays: number;
}> {
  const res = await fetch('/api/health');
  return readJson(res);
}

export async function createDocumentEnvelope(params: {
  file: File;
  title: string;
  message: string;
  senderName: string;
  senderEmail: string;
  recipientName: string;
  recipientEmail: string;
  senderSignsNow: boolean;
  senderSignatureData?: string | null;
  senderSignatureMethod?: SignatureMethod | null;
  expiresInDays?: number;
  fields: OverlayField[];
}): Promise<CreateDocumentResponse> {
  const formData = new FormData();
  formData.append('pdf', params.file);
  formData.append(
    'metadata',
    JSON.stringify({
      title: params.title,
      message: params.message,
      senderName: params.senderName,
      senderEmail: params.senderEmail,
      recipientName: params.recipientName,
      recipientEmail: params.recipientEmail,
      senderSignsNow: params.senderSignsNow,
      senderSignatureData: params.senderSignatureData ?? null,
      senderSignatureMethod: params.senderSignatureMethod ?? null,
      expiresInDays: params.expiresInDays,
      fields: params.fields.map((f) => ({
        id: f.id,
        signerRole: f.signerRole,
        type: f.type,
        page: f.page,
        x: f.x,
        y: f.y,
        width: f.width,
        height: f.height,
        label: f.label ?? null,
        value: f.value ?? null,
        required: f.required !== false,
      })),
    })
  );

  const res = await fetch('/api/documents', {
    method: 'POST',
    body: formData,
  });
  return readJson<CreateDocumentResponse>(res);
}

export async function fetchSignView(token: string): Promise<SignViewResponse> {
  const res = await fetch(`/api/sign/${encodeURIComponent(token)}`);
  return readJson<SignViewResponse>(res);
}

export async function submitSignature(
  token: string,
  payload: {
    signatureData: string;
    signatureMethod: SignatureMethod;
    consentAccepted: true;
    fieldValues: Array<{ id: string; value: string }>;
    extraFields: Array<{
      type: FieldType;
      page: number;
      x: number;
      y: number;
      width: number;
      height: number;
      value: string;
      label?: string | null;
    }>;
  }
): Promise<{
  ok: boolean;
  completed: boolean;
  document: DocumentSummary;
  signers: SignerSummary[];
  signedPdfUrl: string | null;
  smtpConfigured: boolean;
  emailResults: EmailLogItem[];
}> {
  const res = await fetch(`/api/sign/${encodeURIComponent(token)}/submit`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return readJson(res);
}

export async function declineDocument(token: string, reason: string): Promise<void> {
  const res = await fetch(`/api/sign/${encodeURIComponent(token)}/decline`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ reason }),
  });
  await readJson(res);
}

export async function fetchManageView(manageToken: string): Promise<ManageViewResponse> {
  const res = await fetch(`/api/manage/${encodeURIComponent(manageToken)}`);
  return readJson<ManageViewResponse>(res);
}

export async function sendReminder(
  manageToken: string,
  email?: string
): Promise<{ ok: boolean; emailResult: EmailLogItem; signUrl: string }> {
  const res = await fetch(`/api/manage/${encodeURIComponent(manageToken)}/remind`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return readJson(res);
}

export async function deleteManagedDocument(manageToken: string): Promise<void> {
  const res = await fetch(`/api/manage/${encodeURIComponent(manageToken)}`, {
    method: 'DELETE',
  });
  await readJson(res);
}
