import crypto from 'node:crypto';
import fs from 'node:fs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type {
  AuditEventDto,
  FieldDto,
  RecipientDto,
  SampleTemplateKey,
} from '../shared/types.js';
import { getConfig } from './config.js';

export type SampleDefinition = {
  key: SampleTemplateKey;
  title: string;
  description: string;
  suggestedFields: Array<{
    recipientIndex: number;
    type: FieldDto['type'];
    page: number;
    x: number;
    y: number;
    width: number;
    height: number;
    label: string;
  }>;
};

export const SAMPLE_DEFINITIONS: Record<SampleTemplateKey, SampleDefinition> = {
  'mutual-nda': {
    key: 'mutual-nda',
    title: 'Mutual Non-Disclosure Agreement',
    description: 'Standard two-party confidentiality agreement with signature & date blocks.',
    suggestedFields: [
      { recipientIndex: 0, type: 'SIGNATURE', page: 1, x: 9, y: 76, width: 34, height: 7, label: 'Party A Signature' },
      { recipientIndex: 0, type: 'NAME', page: 1, x: 9, y: 84.5, width: 34, height: 3.8, label: 'Party A Name' },
      { recipientIndex: 0, type: 'DATE', page: 1, x: 9, y: 89.5, width: 22, height: 3.8, label: 'Date Signed' },
    ],
  },
  'consulting-agreement': {
    key: 'consulting-agreement',
    title: 'Consulting Services Agreement',
    description: 'Independent contractor scope, deliverables, payment terms, and sign-off.',
    suggestedFields: [
      { recipientIndex: 0, type: 'SIGNATURE', page: 1, x: 9, y: 76, width: 34, height: 7, label: 'Client Signature' },
      { recipientIndex: 0, type: 'NAME', page: 1, x: 9, y: 84.5, width: 34, height: 3.8, label: 'Authorized Signer' },
      { recipientIndex: 0, type: 'DATE', page: 1, x: 9, y: 89.5, width: 22, height: 3.8, label: 'Date Signed' },
    ],
  },
  'offer-letter': {
    key: 'offer-letter',
    title: 'Employment Offer Letter',
    description: 'Clean executive offer letter with candidate acceptance signature and start date.',
    suggestedFields: [
      { recipientIndex: 0, type: 'SIGNATURE', page: 1, x: 9, y: 75, width: 34, height: 7, label: 'Candidate Signature' },
      { recipientIndex: 0, type: 'NAME', page: 1, x: 9, y: 83.5, width: 34, height: 3.8, label: 'Printed Name' },
      { recipientIndex: 0, type: 'DATE', page: 1, x: 9, y: 88.5, width: 22, height: 3.8, label: 'Date Accepted' },
    ],
  },
};

export function sha256Buffer(buffer: Uint8Array | Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

export function signHash(hashHex: string): string {
  const { signingPrivateKeyPem } = getConfig();
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(hashHex);
  signer.end();
  return signer.sign(signingPrivateKeyPem, 'base64');
}

export function verifyHashSignature(hashHex: string, signatureBase64: string): boolean {
  try {
    const { signingPublicKeyPem } = getConfig();
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(hashHex);
    verifier.end();
    return verifier.verify(signingPublicKeyPem, signatureBase64, 'base64');
  } catch {
    return false;
  }
}

export async function getPdfPageCount(pdfBytes: Uint8Array): Promise<number> {
  const pdfDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true });
  return pdfDoc.getPageCount();
}

function wrapText(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) {
    lines.push(current);
  }
  return lines;
}

export async function generateSamplePdf(key: SampleTemplateKey): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const page = pdfDoc.addPage([612, 792]); // US Letter
  const { width, height } = page.getSize();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const slate900 = rgb(0.06, 0.09, 0.16);
  const slate600 = rgb(0.28, 0.34, 0.42);
  const slate400 = rgb(0.58, 0.64, 0.72);
  const emerald = rgb(0.02, 0.59, 0.41);
  const border = rgb(0.86, 0.89, 0.93);

  // Header accent bar
  page.drawRectangle({ x: 0, y: height - 8, width, height: 8, color: emerald });

  const contentMap: Record<
    SampleTemplateKey,
    {
      badge: string;
      title: string;
      subtitle: string;
      sections: Array<{ heading: string; body: string }>;
      partyALabel: string;
      partyBLabel: string;
    }
  > = {
    'mutual-nda': {
      badge: 'CONFIDENTIAL LEGAL AGREEMENT',
      title: 'Mutual Non-Disclosure Agreement',
      subtitle: 'Effective as of the final date of electronic execution below.',
      sections: [
        {
          heading: '1. Purpose & Confidential Information',
          body: 'Each party agrees to hold in strict confidence any proprietary, technical, financial, or business information disclosed by the other party in connection with evaluating a potential commercial collaboration ("Confidential Information").',
        },
        {
          heading: '2. Obligations of Receiving Party',
          body: 'The receiving party shall protect Confidential Information using at least the same degree of care it uses to protect its own confidential information, and shall not disclose such information to any third party without prior written consent.',
        },
        {
          heading: '3. Exclusions & Term',
          body: 'Confidentiality obligations do not apply to information that becomes publicly available without breach, was rightfully known prior to disclosure, or is independently developed. This Agreement remains in effect for three (3) years from execution.',
        },
        {
          heading: '4. Electronic Execution',
          body: 'This Agreement may be executed electronically via Documinto, and electronic signatures shall carry the same legal force and effect as original handwritten signatures.',
        },
      ],
      partyALabel: 'DISCLOSING / SIGNING PARTY',
      partyBLabel: 'COUNTERPARTY (OPTIONAL)',
    },
    'consulting-agreement': {
      badge: 'MASTER SERVICES CONTRACT',
      title: 'Consulting Services Agreement',
      subtitle: 'Agreement for independent advisory, design, and software engineering services.',
      sections: [
        {
          heading: '1. Scope of Services',
          body: 'Consultant agrees to deliver professional technical and strategic services as mutually defined in project milestones. All work will be performed in a diligent, workmanlike manner consistent with industry standards.',
        },
        {
          heading: '2. Compensation & Invoicing',
          body: 'Client shall remit agreed fees within fifteen (15) days of receiving an undisputed invoice. Reasonable pre-approved project expenses shall be reimbursed upon submission of itemized receipts.',
        },
        {
          heading: '3. Intellectual Property Ownership',
          body: 'Upon receipt of full payment, all custom deliverables created specifically for Client under this Agreement shall be assigned to Client, excluding Consultant pre-existing tools and generic libraries.',
        },
        {
          heading: '4. Independent Contractor Status',
          body: 'Consultant acts as an independent contractor and retains control over methods and schedules. Neither party is authorized to bind the other except as expressly stated herein.',
        },
      ],
      partyALabel: 'CLIENT AUTHORIZATION',
      partyBLabel: 'CONSULTANT AUTHORIZATION',
    },
    'offer-letter': {
      badge: 'EMPLOYMENT OFFER',
      title: 'Employment Offer Letter',
      subtitle: 'We are thrilled to extend this formal offer to join our engineering team.',
      sections: [
        {
          heading: '1. Position & Start Date',
          body: 'You are offered the full-time position of Senior Product Engineer, reporting to the Head of Engineering. Your employment will begin on a mutually agreed start date following execution of this letter.',
        },
        {
          heading: '2. Compensation & Benefits',
          body: 'You will receive a competitive base salary paid semi-monthly, performance equity grant subject to standard four-year vesting, comprehensive health coverage, and flexible paid time off.',
        },
        {
          heading: '3. Confidentiality & At-Will Employment',
          body: 'Employment is at-will and contingent upon adherence to standard company confidentiality and invention assignment policies. This letter supersedes prior verbal understandings.',
        },
        {
          heading: '4. Acceptance',
          body: 'Please indicate your acceptance of this offer by completing the electronic signature block below. We look forward to building together.',
        },
      ],
      partyALabel: 'CANDIDATE ACCEPTANCE',
      partyBLabel: 'COMPANY REPRESENTATIVE',
    },
  };

  const docData = contentMap[key];

  page.drawText(docData.badge, {
    x: 54,
    y: height - 56,
    size: 8.5,
    font: fontBold,
    color: emerald,
  });

  page.drawText(docData.title, {
    x: 54,
    y: height - 82,
    size: 21,
    font: fontBold,
    color: slate900,
  });

  page.drawText(docData.subtitle, {
    x: 54,
    y: height - 102,
    size: 10,
    font: fontRegular,
    color: slate600,
  });

  page.drawLine({
    start: { x: 54, y: height - 118 },
    end: { x: width - 54, y: height - 118 },
    thickness: 1,
    color: border,
  });

  let cursorY = height - 146;

  for (const section of docData.sections) {
    page.drawText(section.heading, {
      x: 54,
      y: cursorY,
      size: 11,
      font: fontBold,
      color: slate900,
    });
    cursorY -= 16;

    const lines = wrapText(section.body, 88);
    for (const line of lines) {
      page.drawText(line, {
        x: 54,
        y: cursorY,
        size: 9.8,
        font: fontRegular,
        color: slate600,
      });
      cursorY -= 14;
    }
    cursorY -= 14;
  }

  // Signature area frame
  const sigTop = 216;
  page.drawLine({
    start: { x: 54, y: sigTop + 18 },
    end: { x: width - 54, y: sigTop + 18 },
    thickness: 1,
    color: border,
  });

  page.drawText(docData.partyALabel, {
    x: 54,
    y: sigTop,
    size: 8.5,
    font: fontBold,
    color: slate400,
  });
  page.drawText(docData.partyBLabel, {
    x: 326,
    y: sigTop,
    size: 8.5,
    font: fontBold,
    color: slate400,
  });

  // Left signature lines
  const drawBlock = (startX: number) => {
    page.drawLine({ start: { x: startX, y: 132 }, end: { x: startX + 218, y: 132 }, thickness: 0.8, color: border });
    page.drawText('Signature', { x: startX, y: 121, size: 8, font: fontRegular, color: slate400 });

    page.drawLine({ start: { x: startX, y: 92 }, end: { x: startX + 218, y: 92 }, thickness: 0.8, color: border });
    page.drawText('Printed Name', { x: startX, y: 81, size: 8, font: fontRegular, color: slate400 });

    page.drawLine({ start: { x: startX, y: 54 }, end: { x: startX + 140, y: 54 }, thickness: 0.8, color: border });
    page.drawText('Date', { x: startX, y: 43, size: 8, font: fontRegular, color: slate400 });
  };

  drawBlock(54);
  drawBlock(326);

  page.drawText('Prepared with Documinto — Sample Template', {
    x: 54,
    y: 18,
    size: 7.5,
    font: fontRegular,
    color: slate400,
  });

  return pdfDoc.save();
}

function parseDataUrl(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const match = /^data:(image\/(?:png|jpeg|jpg));base64,(.+)$/i.exec(dataUrl);
  if (!match) {
    return null;
  }
  return {
    mime: match[1].toLowerCase(),
    bytes: new Uint8Array(Buffer.from(match[2], 'base64')),
  };
}

function sanitizePdfText(text: string): string {
  // Standard PDF WinAnsi fonts only support Latin-1 printable characters
  return text.replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');
}

export type SealPdfInput = {
  documentId: string;
  title: string;
  originalFilePath: string;
  originalHash: string;
  completedAt: string;
  recipients: RecipientDto[];
  fields: FieldDto[];
  auditEvents: AuditEventDto[];
};

export type SealPdfOutput = {
  sealedPdfBytes: Uint8Array;
  sealedHash: string;
  sealedSignature: string;
};

export async function sealDocumentPdf(input: SealPdfInput): Promise<SealPdfOutput> {
  const originalBytes = fs.readFileSync(input.originalFilePath);
  const pdfDoc = await PDFDocument.load(originalBytes, { ignoreEncryption: true });
  const pages = pdfDoc.getPages();

  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);
  const fontItalic = await pdfDoc.embedFont(StandardFonts.TimesRomanItalic);

  const inkDark = rgb(0.06, 0.09, 0.16);
  const emerald = rgb(0.02, 0.59, 0.41);

  // 1. Flatten all filled fields onto their corresponding pages
  for (const field of input.fields) {
    const pageIndex = Math.max(0, Math.min(pages.length - 1, field.page - 1));
    const page = pages[pageIndex];
    const { width: pageW, height: pageH } = page.getSize();

    const boxX = (field.x / 100) * pageW;
    const boxW = (field.width / 100) * pageW;
    const boxH = (field.height / 100) * pageH;
    // PDF origin is bottom-left; field.y is percentage from top edge
    const boxY = pageH - ((field.y + field.height) / 100) * pageH;

    if ((field.type === 'SIGNATURE' || field.type === 'INITIALS') && field.signatureDataUrl) {
      const parsed = parseDataUrl(field.signatureDataUrl);
      if (parsed) {
        try {
          const img =
            parsed.mime === 'image/png'
              ? await pdfDoc.embedPng(parsed.bytes)
              : await pdfDoc.embedJpg(parsed.bytes);
          const scale = Math.min((boxW - 4) / img.width, (boxH - 4) / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const drawX = boxX + (boxW - drawW) / 2;
          const drawY = boxY + (boxH - drawH) / 2;
          page.drawImage(img, { x: drawX, y: drawY, width: drawW, height: drawH });
          continue;
        } catch {
          // Fallback to text rendering below if image decoding fails
        }
      }
    }

    if (field.type === 'CHECKBOX') {
      const checked = field.value === 'true' || field.value === '1';
      const size = Math.min(boxW, boxH, 16);
      const cx = boxX + (boxW - size) / 2;
      const cy = boxY + (boxH - size) / 2;

      page.drawRectangle({
        x: cx,
        y: cy,
        width: size,
        height: size,
        borderColor: checked ? emerald : rgb(0.4, 0.45, 0.52),
        borderWidth: 1.2,
        color: checked ? emerald : rgb(1, 1, 1),
      });

      if (checked) {
        page.drawLine({
          start: { x: cx + size * 0.22, y: cy + size * 0.5 },
          end: { x: cx + size * 0.44, y: cy + size * 0.25 },
          thickness: 1.8,
          color: rgb(1, 1, 1),
        });
        page.drawLine({
          start: { x: cx + size * 0.44, y: cy + size * 0.25 },
          end: { x: cx + size * 0.8, y: cy + size * 0.76 },
          thickness: 1.8,
          color: rgb(1, 1, 1),
        });
      }
      continue;
    }

    const textVal = sanitizePdfText(field.value || '').trim();
    if (!textVal) {
      continue;
    }

    const isSigText = field.type === 'SIGNATURE' || field.type === 'INITIALS';
    const font = isSigText ? fontItalic : fontRegular;
    let fontSize = isSigText ? Math.min(boxH * 0.58, 22) : Math.min(boxH * 0.5, 11.5);
    fontSize = Math.max(7.5, fontSize);

    // Shrink font slightly if text overflows box width
    const textWidth = font.widthOfTextAtSize(textVal, fontSize);
    if (textWidth > boxW - 6 && textWidth > 0) {
      fontSize = Math.max(6.5, fontSize * ((boxW - 6) / textWidth));
    }

    const baselineY = boxY + (boxH - fontSize) / 2 + fontSize * 0.15;
    page.drawText(textVal, {
      x: boxX + 3,
      y: baselineY,
      size: fontSize,
      font,
      color: inkDark,
    });
  }

  // 2. Append official Certificate of Completion & Audit Trail page
  const certPage = pdfDoc.addPage([612, 792]);
  const { width: cw, height: ch } = certPage.getSize();
  const cfg = getConfig();

  const slate900 = rgb(0.06, 0.09, 0.16);
  const slate600 = rgb(0.28, 0.34, 0.42);
  const slate400 = rgb(0.55, 0.6, 0.68);
  const border = rgb(0.86, 0.89, 0.93);
  const bgLight = rgb(0.97, 0.98, 0.99);

  certPage.drawRectangle({ x: 0, y: ch - 10, width: cw, height: 10, color: emerald });

  certPage.drawText('DOCUMINTO  |  CERTIFICATE OF COMPLETION', {
    x: 48,
    y: ch - 46,
    size: 9,
    font: fontBold,
    color: emerald,
  });

  certPage.drawText(sanitizePdfText(input.title), {
    x: 48,
    y: ch - 72,
    size: 18,
    font: fontBold,
    color: slate900,
  });

  // Summary box
  certPage.drawRectangle({
    x: 48,
    y: ch - 178,
    width: cw - 96,
    height: 92,
    color: bgLight,
    borderColor: border,
    borderWidth: 1,
  });

  const metaRows: Array<[string, string]> = [
    ['Envelope ID', input.documentId],
    ['Status', 'COMPLETED & CRYPTOGRAPHICALLY SEALED'],
    ['Completed At (UTC)', input.completedAt],
    ['Original SHA-256', input.originalHash],
    ['Signing Key Fingerprint', cfg.signingKeyFingerprint],
  ];

  let metaY = ch - 102;
  for (const [label, val] of metaRows) {
    certPage.drawText(`${label}:`, { x: 60, y: metaY, size: 8, font: fontBold, color: slate600 });
    certPage.drawText(sanitizePdfText(val), { x: 182, y: metaY, size: 8, font: fontRegular, color: slate900 });
    metaY -= 15;
  }

  // Signers Section
  let cursorY = ch - 206;
  certPage.drawText('SIGNER SUMMARY', {
    x: 48,
    y: cursorY,
    size: 9,
    font: fontBold,
    color: slate900,
  });
  cursorY -= 14;

  for (const r of input.recipients) {
    if (cursorY < 260) {
      break;
    }
    certPage.drawRectangle({
      x: 48,
      y: cursorY - 40,
      width: cw - 96,
      height: 44,
      borderColor: border,
      borderWidth: 0.8,
      color: rgb(1, 1, 1),
    });

    certPage.drawText(sanitizePdfText(`${r.name}  <${r.email}>`), {
      x: 58,
      y: cursorY - 14,
      size: 9.5,
      font: fontBold,
      color: slate900,
    });
    certPage.drawText(
      sanitizePdfText(`Role: ${r.role}   |   Status: ${r.status}${r.signedAt ? `   |   Signed: ${r.signedAt}` : ''}`),
      {
        x: 58,
        y: cursorY - 29,
        size: 8,
        font: fontRegular,
        color: slate600,
      }
    );

    // Draw small signature preview on the right of the signer row if available
    const sigField = input.fields.find(
      (f) => f.recipientId === r.id && f.type === 'SIGNATURE' && f.signatureDataUrl
    );
    if (sigField?.signatureDataUrl) {
      const parsed = parseDataUrl(sigField.signatureDataUrl);
      if (parsed) {
        try {
          const img =
            parsed.mime === 'image/png'
              ? await pdfDoc.embedPng(parsed.bytes)
              : await pdfDoc.embedJpg(parsed.bytes);
          const scale = Math.min(96 / img.width, 30 / img.height);
          certPage.drawImage(img, {
            x: cw - 156,
            y: cursorY - 34,
            width: img.width * scale,
            height: img.height * scale,
          });
        } catch {
          // ignore preview failure
        }
      }
    }

    cursorY -= 52;
  }

  // Audit Log Section
  cursorY -= 10;
  certPage.drawText('CHRONOLOGICAL AUDIT TRAIL', {
    x: 48,
    y: cursorY,
    size: 9,
    font: fontBold,
    color: slate900,
  });
  cursorY -= 14;

  certPage.drawLine({
    start: { x: 48, y: cursorY + 4 },
    end: { x: cw - 48, y: cursorY + 4 },
    thickness: 0.8,
    color: border,
  });

  const maxEvents = Math.min(input.auditEvents.length, 16);
  for (let i = 0; i < maxEvents; i += 1) {
    if (cursorY < 64) {
      break;
    }
    const ev = input.auditEvents[i];
    const ts = ev.createdAt.replace('T', ' ').slice(0, 19) + 'Z';
    const lineText = sanitizePdfText(
      `[${ts}]  ${ev.action}  —  ${ev.actorName} (${ev.actorEmail})${ev.ipAddress ? `  IP: ${ev.ipAddress}` : ''}`
    );
    certPage.drawText(lineText.slice(0, 108), {
      x: 48,
      y: cursorY - 8,
      size: 7.5,
      font: fontRegular,
      color: slate600,
    });
    cursorY -= 13;
  }

  certPage.drawText(
    'Verify this document anytime at /verify using the sealed PDF file or Envelope ID.',
    {
      x: 48,
      y: 26,
      size: 8,
      font: fontRegular,
      color: slate400,
    }
  );

  // Set PDF metadata
  pdfDoc.setTitle(`${input.title} (Signed)`);
  pdfDoc.setProducer('Documinto Electronic Signature Engine');
  pdfDoc.setCreator('Documinto');
  pdfDoc.setSubject(`Envelope ${input.documentId} — Sealed ${input.completedAt}`);

  const sealedPdfBytes = await pdfDoc.save();
  const sealedHash = sha256Buffer(sealedPdfBytes);
  const sealedSignature = signHash(sealedHash);

  return { sealedPdfBytes, sealedHash, sealedSignature };
}
