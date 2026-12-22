import type {
  DocumentDetailDto,
  DocumentSummaryDto,
  FieldDto,
  OutboxEmailDto,
  SampleTemplateKey,
  UserDto,
  VerificationResultDto,
} from '../../shared/types';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'include',
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
      ...(init?.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(data.error || `Request failed (${res.status})`, res.status);
  }
  return data as T;
}

export type AuthMeResponse = {
  user: UserDto | null;
  config: {
    demoLoginEnabled: boolean;
    signupEnabled: boolean;
    smtpEnabled: boolean;
  };
};

export type SigningContextResponse = {
  signing: {
    documentId: string;
    title: string;
    status: DocumentSummaryDto['status'];
    senderName: string;
    senderEmail: string;
    message: string;
    pageCount: number;
    completedAt: string | null;
    sealedHash: string | null;
    waitingOnPreviousSigner: boolean;
    recipient: {
      id: string;
      name: string;
      email: string;
      role: 'SIGNER' | 'CC';
      color: string;
      status: 'PENDING' | 'VIEWED' | 'SIGNED' | 'DECLINED';
      signedAt: string | null;
    };
    fields: Array<FieldDto & { isMine: boolean }>;
  };
};

export const api = {
  auth: {
    me: () => request<AuthMeResponse>('/api/auth/me'),
    login: (email: string, password: string) =>
      request<{ user: UserDto }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      }),
    register: (name: string, email: string, password: string) =>
      request<{ user: UserDto }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      }),
    demo: () => request<{ user: UserDto }>('/api/auth/demo', { method: 'POST' }),
    logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
    updateProfile: (name: string) =>
      request<{ user: UserDto }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({ name }),
      }),
  },

  documents: {
    list: (template = false) =>
      request<{ documents: DocumentSummaryDto[] }>(
        `/api/documents${template ? '?template=true' : ''}`
      ),
    get: (id: string) => request<{ document: DocumentDetailDto }>(`/api/documents/${id}`),
    upload: (file: File, title?: string, isTemplate = false) => {
      const form = new FormData();
      form.append('file', file);
      if (title) form.append('title', title);
      if (isTemplate) form.append('isTemplate', 'true');
      return request<{ document: DocumentDetailDto }>('/api/documents/upload', {
        method: 'POST',
        body: form,
      });
    },
    createSample: (sampleKey: SampleTemplateKey, isTemplate = false) =>
      request<{ document: DocumentDetailDto }>('/api/documents/sample', {
        method: 'POST',
        body: JSON.stringify({ sampleKey, isTemplate }),
      }),
    update: (id: string, data: { title?: string; subject?: string; message?: string }) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(data),
      }),
    delete: (id: string) =>
      request<{ ok: boolean }>(`/api/documents/${id}`, { method: 'DELETE' }),
    addRecipient: (
      id: string,
      data: { name: string; email: string; role: 'SIGNER' | 'CC'; signingOrder: number }
    ) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/recipients`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    removeRecipient: (id: string, recipientId: string) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/recipients/${recipientId}`, {
        method: 'DELETE',
      }),
    saveFields: (
      id: string,
      fields: Array<{
        id?: string;
        recipientId: string;
        type: FieldDto['type'];
        page: number;
        x: number;
        y: number;
        width: number;
        height: number;
        required: boolean;
        label: string;
      }>
    ) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/fields`, {
        method: 'PUT',
        body: JSON.stringify({ fields }),
      }),
    send: (id: string, data: { subject?: string; message?: string }) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/send`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    remind: (id: string) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/remind`, {
        method: 'POST',
      }),
    void: (id: string) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/void`, {
        method: 'POST',
      }),
    saveAsTemplate: (id: string) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/save-as-template`, {
        method: 'POST',
      }),
    useTemplate: (
      id: string,
      data: {
        title?: string;
        recipients: Array<{ templateRecipientId: string; name: string; email: string }>;
        sendImmediately?: boolean;
      }
    ) =>
      request<{ document: DocumentDetailDto }>(`/api/documents/${id}/use-template`, {
        method: 'POST',
        body: JSON.stringify(data),
      }),
  },

  signing: {
    get: (token: string) => request<SigningContextResponse>(`/api/sign/${token}`),
    complete: (
      token: string,
      fields: Array<{ id: string; value?: string | null; signatureDataUrl?: string | null }>
    ) =>
      request<{
        ok: boolean;
        documentStatus: string;
        sealedHash: string | null;
        completedAt: string | null;
      }>(`/api/sign/${token}/complete`, {
        method: 'POST',
        body: JSON.stringify({ fields }),
      }),
    decline: (token: string, reason: string) =>
      request<{ ok: boolean }>(`/api/sign/${token}/decline`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      }),
    getDirectTemplate: (directToken: string) =>
      request<{
        template: {
          id: string;
          title: string;
          message: string;
          pageCount: number;
          ownerName: string;
        };
      }>(`/api/sign/direct/${directToken}`),
    startDirectTemplate: (directToken: string, name: string, email: string) =>
      request<{ signingToken: string }>(`/api/sign/direct/${directToken}/start`, {
        method: 'POST',
        body: JSON.stringify({ name, email }),
      }),
  },

  outbox: {
    list: () => request<{ emails: OutboxEmailDto[] }>('/api/outbox'),
    clear: () => request<{ ok: boolean }>('/api/outbox', { method: 'DELETE' }),
  },

  verify: {
    pdf: (file: File) => {
      const form = new FormData();
      form.append('file', file);
      return request<{ computedHash: string; result: VerificationResultDto }>('/api/verify/pdf', {
        method: 'POST',
        body: form,
      });
    },
    lookup: (q: string) =>
      request<{ result: VerificationResultDto }>(`/api/verify/lookup?q=${encodeURIComponent(q)}`),
    publicKey: () =>
      request<{
        fingerprint: string;
        publicKeyPem: string;
        smtpEnabled: boolean;
        storageMode: string;
      }>('/api/verify/public-key'),
  },
};
