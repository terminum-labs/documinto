export type DocumentStatus = 'DRAFT' | 'PENDING' | 'COMPLETED' | 'DECLINED' | 'VOIDED';

export type RecipientRole = 'SIGNER' | 'CC';

export type RecipientStatus = 'PENDING' | 'VIEWED' | 'SIGNED' | 'DECLINED';

export type FieldType =
  | 'SIGNATURE'
  | 'INITIALS'
  | 'NAME'
  | 'EMAIL'
  | 'DATE'
  | 'TEXT'
  | 'CHECKBOX';

export type UserDto = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
};

export type RecipientDto = {
  id: string;
  documentId: string;
  name: string;
  email: string;
  role: RecipientRole;
  color: string;
  signingOrder: number;
  token: string;
  status: RecipientStatus;
  viewedAt: string | null;
  signedAt: string | null;
  declinedAt: string | null;
  declineReason: string | null;
};

export type FieldDto = {
  id: string;
  documentId: string;
  recipientId: string;
  type: FieldType;
  page: number;
  /** Percentage of page width (0-100) from left edge */
  x: number;
  /** Percentage of page height (0-100) from top edge */
  y: number;
  /** Percentage of page width (0-100) */
  width: number;
  /** Percentage of page height (0-100) */
  height: number;
  required: boolean;
  label: string;
  value: string | null;
  signatureDataUrl: string | null;
  filledAt: string | null;
};

export type AuditEventDto = {
  id: string;
  documentId: string;
  actorName: string;
  actorEmail: string;
  action: string;
  details: string | null;
  ipAddress: string | null;
  userAgent: string | null;
  createdAt: string;
};

export type DocumentSummaryDto = {
  id: string;
  title: string;
  status: DocumentStatus;
  isTemplate: boolean;
  directLinkToken: string | null;
  subject: string;
  message: string;
  pageCount: number;
  originalHash: string;
  sealedHash: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
  recipients: RecipientDto[];
};

export type DocumentDetailDto = DocumentSummaryDto & {
  fields: FieldDto[];
  auditEvents: AuditEventDto[];
};

export type OutboxEmailDto = {
  id: string;
  documentId: string | null;
  toEmail: string;
  toName: string;
  subject: string;
  bodyText: string;
  actionUrl: string | null;
  actionLabel: string | null;
  deliveryStatus: 'LOCAL_ONLY' | 'SENT_SMTP' | 'SMTP_FAILED';
  createdAt: string;
};

export type VerificationResultDto = {
  valid: boolean;
  reason?: string;
  document?: {
    id: string;
    title: string;
    status: DocumentStatus;
    completedAt: string | null;
    originalHash: string;
    sealedHash: string;
    keyFingerprint: string;
    signatureVerified: boolean;
    recipients: Array<{
      name: string;
      email: string;
      role: RecipientRole;
      status: RecipientStatus;
      signedAt: string | null;
    }>;
  };
};

export type SampleTemplateKey = 'mutual-nda' | 'consulting-agreement' | 'offer-letter';

export const RECIPIENT_COLORS = [
  '#059669', // Emerald
  '#2563eb', // Blue
  '#d97706', // Amber
  '#7c3aed', // Violet
  '#e11d48', // Rose
  '#0891b2', // Cyan
] as const;

export const FIELD_DEFAULTS: Record<
  FieldType,
  { label: string; width: number; height: number }
> = {
  SIGNATURE: { label: 'Signature', width: 24, height: 6.5 },
  INITIALS: { label: 'Initials', width: 11, height: 5.5 },
  NAME: { label: 'Full Name', width: 22, height: 4 },
  EMAIL: { label: 'Email', width: 25, height: 4 },
  DATE: { label: 'Date Signed', width: 16, height: 4 },
  TEXT: { label: 'Text', width: 22, height: 4 },
  CHECKBOX: { label: 'Checkbox', width: 3.4, height: 2.6 },
};
