/**
 * Internal-only Gmail SMTPS client for Cloudflare Workers (`cloudflare:sockets` on port 465).
 * SECURITY:
 * - NEVER exposed as a public or general "send email" endpoint.
 * - Called ONLY internally by specific authenticated/rate-limited server actions.
 * - Prevents SMTP header injection (\r / \n rejection in addresses & subject).
 */

export interface GmailSmtpConfig {
  user: string;
  appPassword: string;
  fromName?: string;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

interface WorkerTcpSocket {
  readable: ReadableStream<Uint8Array>;
  writable: WritableStream<Uint8Array>;
  close(): Promise<void>;
}

type ConnectFn = (
  address: { hostname: string; port: number },
  options?: { secureTransport?: 'on' | 'off' | 'starttls'; allowHalfOpen?: boolean }
) => WorkerTcpSocket;

const SAFE_EMAIL_RE = /^[^\s<>@,;:"\\()\[\]]+@[^\s<>@,;:"\\()\[\]]+\.[^\s<>@,;:"\\()\[\]]+$/;

export function validateEmailFields(msg: EmailMessage): { ok: true } | { ok: false; error: string } {
  if (/[\r\n]/.test(msg.to) || !SAFE_EMAIL_RE.test(msg.to.trim())) {
    return { ok: false, error: 'Invalid recipient email address' };
  }
  if (/[\r\n]/.test(msg.subject) || !msg.subject.trim()) {
    return { ok: false, error: 'Invalid email subject' };
  }
  return { ok: true };
}

function toBase64Utf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function encodeMimeHeaderUtf8(value: string): string {
  return `=?UTF-8?B?${toBase64Utf8(value)}?=`;
}

function dotStuff(body: string): string {
  return body.replace(/\r?\n/g, '\r\n').replace(/^\./gm, '..');
}

export function buildMimePayload(config: GmailSmtpConfig, msg: EmailMessage): string {
  const fromName = encodeMimeHeaderUtf8(config.fromName ?? 'EELU EXAMS');
  const subject = encodeMimeHeaderUtf8(msg.subject.trim());
  const date = new Date().toUTCString();
  const boundary = `eelu_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;

  const headers = [
    `From: ${fromName} <${config.user.trim()}>`,
    `To: <${msg.to.trim()}>`,
    `Subject: ${subject}`,
    `Date: ${date}`,
    'MIME-Version: 1.0',
  ];

  if (!msg.html) {
    return [
      ...headers,
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: base64',
      '',
      toBase64Utf8(msg.text),
    ].join('\r\n');
  }

  return [
    ...headers,
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    toBase64Utf8(msg.text),
    '',
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    toBase64Utf8(msg.html),
    '',
    `--${boundary}--`,
  ].join('\r\n');
}

async function readSmtpResponse(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  decoder: TextDecoder,
  bufferRef: { value: string }
): Promise<{ code: number; raw: string }> {
  let collected = '';
  while (true) {
    const newlineIdx = bufferRef.value.indexOf('\r\n');
    if (newlineIdx !== -1) {
      const line = bufferRef.value.slice(0, newlineIdx);
      bufferRef.value = bufferRef.value.slice(newlineIdx + 2);
      collected += line + '\n';
      // Multi-line SMTP responses have a hyphen after the 3-digit code; final line has a space
      if (/^\d{3}\s/.test(line)) {
        return { code: Number(line.slice(0, 3)), raw: collected.trim() };
      }
      continue;
    }
    const { done, value } = await reader.read();
    if (done) {
      throw new Error('Unexpected EOF from SMTP server');
    }
    bufferRef.value += decoder.decode(value, { stream: true });
  }
}

export async function sendGmailSmtp(
  config: GmailSmtpConfig,
  msg: EmailMessage,
  connectOverride?: ConnectFn
): Promise<{ ok: true } | { ok: false; error: string }> {
  const valid = validateEmailFields(msg);
  if (!valid.ok) return valid;

  if (!config.user?.trim() || !config.appPassword?.trim()) {
    return { ok: false, error: 'Gmail SMTP credentials are not configured' };
  }

  let connectFn: ConnectFn;
  if (connectOverride) {
    connectFn = connectOverride;
  } else {
    // Dynamic specifier prevents Vite/frontend bundling while working natively in Cloudflare Workers
    const modName = 'cloudflare:sockets';
    const socketsMod = (await import(/* @vite-ignore */ modName)) as { connect: ConnectFn };
    connectFn = socketsMod.connect;
  }

  // Port 25 is blocked on Cloudflare Workers; port 465 uses implicit TLS (SMTPS)
  const socket = connectFn(
    { hostname: 'smtp.gmail.com', port: 465 },
    { secureTransport: 'on', allowHalfOpen: false }
  );

  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const writer = socket.writable.getWriter();
  const reader = socket.readable.getReader();
  const bufferRef = { value: '' };

  const sendCmd = async (line: string, expectedCodes: number[]) => {
    await writer.write(encoder.encode(`${line}\r\n`));
    const res = await readSmtpResponse(reader, decoder, bufferRef);
    if (!expectedCodes.includes(res.code)) {
      throw new Error(`SMTP rejected command with code ${res.code}`);
    }
    return res;
  };

  try {
    const greeting = await readSmtpResponse(reader, decoder, bufferRef);
    if (greeting.code !== 220) {
      throw new Error(`SMTP greeting failed with code ${greeting.code}`);
    }

    await sendCmd('EHLO eelu-exams.local', [250]);
    await sendCmd('AUTH LOGIN', [334]);
    await sendCmd(toBase64Utf8(config.user.trim()), [334]);
    await sendCmd(toBase64Utf8(config.appPassword.trim()), [235]);
    await sendCmd(`MAIL FROM:<${config.user.trim()}>`, [250]);
    await sendCmd(`RCPT TO:<${msg.to.trim()}>`, [250, 251]);
    await sendCmd('DATA', [354]);

    const payload = dotStuff(buildMimePayload(config, msg));
    await writer.write(encoder.encode(`${payload}\r\n.\r\n`));
    const dataRes = await readSmtpResponse(reader, decoder, bufferRef);
    if (dataRes.code !== 250) {
      throw new Error(`SMTP DATA failed with code ${dataRes.code}`);
    }

    await sendCmd('QUIT', [221, 250]);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'SMTP delivery failed',
    };
  } finally {
    try {
      writer.releaseLock();
      reader.releaseLock();
      await socket.close();
    } catch {
      // Ignore socket close errors
    }
  }
}
