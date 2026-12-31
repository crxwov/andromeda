import net from 'node:net';
import tls from 'node:tls';
import crypto from 'node:crypto';

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  starttls: boolean;
  requireTls: boolean;
  user: string;
  pass: string;
  from: string;
  timeoutMs: number;
  rejectUnauthorized: boolean;
}

export interface SmtpSendInput {
  to: string;
  subject: string;
  text: string;
}

export interface SmtpSendResult {
  delivered: boolean;
  messageId?: string;
  errorCode?: string;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1']);

function hasHeaderInjection(value: string): boolean {
  return /[\r\n\0]/.test(value);
}

function isLoopbackHost(host: string): boolean {
  return LOOPBACK_HOSTS.has(host.trim().toLowerCase());
}

function sanitizeEmailAddress(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || hasHeaderInjection(trimmed)) {
    throw new Error('INVALID_EMAIL_HEADER');
  }
  const match = trimmed.match(/<([^<>]+)>/);
  const addr = (match ? match[1] : trimmed).trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(addr)) {
    throw new Error('INVALID_EMAIL_ADDRESS');
  }
  return addr;
}

export function resolveSmtpConfigFromEnv(env: NodeJS.ProcessEnv = process.env): SmtpConfig | null {
  const host = env.SMTP_HOST?.trim();
  const user = env.SMTP_USER?.trim() || '';
  const pass = env.SMTP_PASS?.trim() || '';
  const loopback = host ? isLoopbackHost(host) : false;
  const allowInsecureLocal = loopback && env.SMTP_ALLOW_INSECURE_LOCALHOST === 'true';

  if (!host) return null;
  if ((!user || !pass) && !allowInsecureLocal) return null;

  const portNum = Number(env.SMTP_PORT || '');
  const secure =
    env.SMTP_SECURE === 'true'
      ? true
      : env.SMTP_SECURE === 'false'
        ? false
        : portNum === 465;
  const port = Number.isFinite(portNum) && portNum > 0 && portNum <= 65535 ? Math.floor(portNum) : secure ? 465 : 587;
  const requireTls = env.SMTP_REQUIRE_TLS === 'false' ? false : !allowInsecureLocal;
  const starttls = !secure && (env.SMTP_STARTTLS === 'false' ? false : requireTls || port === 587);
  const rawFrom =
    env.SMTP_FROM?.trim() || (user.includes('@') ? user : 'no-reply@andromeda.local');
  const timeoutRaw = Number(env.SMTP_TIMEOUT_MS || '10000');
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw >= 500 && timeoutRaw <= 60_000 ? Math.floor(timeoutRaw) : 10_000;
  const rejectUnauthorized = env.SMTP_TLS_REJECT_UNAUTHORIZED === 'false' && allowInsecureLocal ? false : true;

  return {
    host,
    port,
    secure,
    starttls,
    requireTls,
    user,
    pass,
    from: rawFrom,
    timeoutMs,
    rejectUnauthorized,
  };
}

class SmtpLineReader {
  private buffer = '';
  private waiters: Array<{ resolve: (res: { code: number; lines: string[] }) => void; reject: (err: Error) => void }> = [];
  private currentLines: string[] = [];
  private closedError: Error | null = null;

  constructor(private socket: net.Socket | tls.TLSSocket) {
    this.attach(socket);
  }

  public attach(socket: net.Socket | tls.TLSSocket): void {
    this.socket = socket;
    this.buffer = '';
    this.currentLines = [];
    socket.on('data', this.onData);
    socket.on('error', this.onError);
    socket.on('close', this.onClose);
  }

  public detach(): void {
    this.socket.off('data', this.onData);
    this.socket.off('error', this.onError);
    this.socket.off('close', this.onClose);
  }

  private onData = (chunk: Buffer | string): void => {
    this.buffer += typeof chunk === 'string' ? chunk : chunk.toString('utf8');
    let idx = this.buffer.indexOf('\n');
    while (idx !== -1) {
      const line = this.buffer.slice(0, idx).replace(/\r$/, '');
      this.buffer = this.buffer.slice(idx + 1);
      idx = this.buffer.indexOf('\n');
      const m = line.match(/^(\d{3})([ -])(.*)$/);
      if (!m) continue;
      this.currentLines.push(line);
      if (m[2] === ' ') {
        const res = { code: Number(m[1]), lines: this.currentLines };
        this.currentLines = [];
        const waiter = this.waiters.shift();
        if (waiter) waiter.resolve(res);
      }
    }
  };

  private onError = (err: Error): void => {
    this.failAll(err);
  };

  private onClose = (): void => {
    if (!this.closedError) {
      this.failAll(new Error('SMTP_CONNECTION_CLOSED'));
    }
  };

  private failAll(err: Error): void {
    this.closedError = err;
    while (this.waiters.length > 0) {
      const w = this.waiters.shift()!;
      w.reject(err);
    }
  }

  public nextResponse(timeoutMs: number): Promise<{ code: number; lines: string[] }> {
    if (this.closedError) return Promise.reject(this.closedError);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waiters.indexOf(entry);
        if (idx >= 0) this.waiters.splice(idx, 1);
        reject(new Error('SMTP_TIMEOUT'));
      }, timeoutMs);
      timer.unref?.();
      const entry = {
        resolve: (res: { code: number; lines: string[] }) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err: Error) => {
          clearTimeout(timer);
          reject(err);
        },
      };
      this.waiters.push(entry);
    });
  }
}

function writeLine(socket: net.Socket | tls.TLSSocket, line: string): Promise<void> {
  return new Promise((resolve, reject) => {
    socket.write(`${line}\r\n`, 'utf8', (err) => {
      if (err) reject(err);
      else resolve();
    });
  });
}

function dotStuffBody(text: string): string {
  return text
    .replace(/\r?\n/g, '\r\n')
    .split('\r\n')
    .map((line) => (line.startsWith('.') ? `.${line}` : line))
    .join('\r\n');
}

const TRANSIENT_SMTP_CODES = /_(421|450|451|452)$/;

export async function sendSmtpMail(cfg: SmtpConfig, mail: SmtpSendInput): Promise<SmtpSendResult> {
  const attempt = await sendSmtpMailOnce(cfg, mail);
  if (
    !attempt.delivered &&
    attempt.errorCode &&
    (TRANSIENT_SMTP_CODES.test(attempt.errorCode) ||
      (!attempt.dataSent && attempt.errorCode === 'SMTP_CONNECTION_CLOSED'))
  ) {
    await new Promise((r) => setTimeout(r, 250));
    return sendSmtpMailOnce(cfg, mail);
  }
  return attempt;
}

async function sendSmtpMailOnce(cfg: SmtpConfig, mail: SmtpSendInput): Promise<SmtpSendResult & { dataSent?: boolean }> {
  let socket: net.Socket | tls.TLSSocket | null = null;
  let reader: SmtpLineReader | null = null;
  let dataSent = false;

  try {
    const fromAddr = sanitizeEmailAddress(cfg.from);
    const toAddr = sanitizeEmailAddress(mail.to);
    if (hasHeaderInjection(mail.subject) || hasHeaderInjection(cfg.from)) {
      return { delivered: false, errorCode: 'INVALID_EMAIL_HEADER' };
    }
    if (cfg.requireTls && !cfg.secure && !cfg.starttls) {
      return { delivered: false, errorCode: 'SMTP_TLS_REQUIRED' };
    }
    socket = await new Promise<net.Socket | tls.TLSSocket>((resolve, reject) => {
      const timer = setTimeout(() => {
        s.destroy();
        reject(new Error('SMTP_CONNECT_TIMEOUT'));
      }, cfg.timeoutMs);
      timer.unref?.();

      const onErr = (err: Error) => {
        clearTimeout(timer);
        reject(err);
      };

      const s = cfg.secure
        ? tls.connect(
            {
              host: cfg.host,
              port: cfg.port,
              servername: cfg.host,
              rejectUnauthorized: cfg.rejectUnauthorized,
            },
            () => {
              clearTimeout(timer);
              s.off('error', onErr);
              resolve(s);
            }
          )
        : net.connect({ host: cfg.host, port: cfg.port }, () => {
            clearTimeout(timer);
            s.off('error', onErr);
            resolve(s);
          });

      s.once('error', onErr);
    });

    socket.setTimeout(cfg.timeoutMs, () => {
      socket?.destroy(new Error('SMTP_SOCKET_TIMEOUT'));
    });

    reader = new SmtpLineReader(socket);

    const expect = async (allowed: number[], codeTag: string) => {
      const res = await reader!.nextResponse(cfg.timeoutMs);
      if (!allowed.includes(res.code)) {
        throw new Error(`${codeTag}_${res.code}`);
      }
      return res;
    };

    const cmd = async (line: string, allowed: number[], codeTag: string) => {
      await writeLine(socket!, line);
      return expect(allowed, codeTag);
    };

    await expect([220], 'SMTP_GREETING');
    let ehlo = await cmd('EHLO andromeda.local', [250], 'SMTP_EHLO');

    if (!cfg.secure && cfg.starttls) {
      const supportsStartTls = ehlo.lines.some((l) => /STARTTLS/i.test(l));
      if (!supportsStartTls) {
        if (cfg.requireTls) throw new Error('SMTP_STARTTLS_UNSUPPORTED');
      } else {
        await cmd('STARTTLS', [220], 'SMTP_STARTTLS');
        reader.detach();
        const upgraded = await new Promise<tls.TLSSocket>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error('SMTP_TLS_TIMEOUT')), cfg.timeoutMs);
          timer.unref?.();
          const tlsSock = tls.connect(
            {
              socket: socket as net.Socket,
              servername: cfg.host,
              rejectUnauthorized: cfg.rejectUnauthorized,
            },
            () => {
              clearTimeout(timer);
              resolve(tlsSock);
            }
          );
          tlsSock.once('error', (err) => {
            clearTimeout(timer);
            reject(err);
          });
        });
        socket = upgraded;
        socket.setTimeout(cfg.timeoutMs, () => {
          socket?.destroy(new Error('SMTP_SOCKET_TIMEOUT'));
        });
        reader.attach(socket);
        ehlo = await cmd('EHLO andromeda.local', [250], 'SMTP_EHLO_TLS');
      }
    }

    if (cfg.user && cfg.pass) {
      const authLine = ehlo.lines.find((l) => /AUTH\b/i.test(l)) || '';
      if (/PLAIN/i.test(authLine)) {
        const token = Buffer.from(`\0${cfg.user}\0${cfg.pass}`, 'utf8').toString('base64');
        await cmd(`AUTH PLAIN ${token}`, [235], 'SMTP_AUTH_PLAIN');
      } else {
        await cmd('AUTH LOGIN', [334], 'SMTP_AUTH_LOGIN');
        await cmd(Buffer.from(cfg.user, 'utf8').toString('base64'), [334], 'SMTP_AUTH_USER');
        await cmd(Buffer.from(cfg.pass, 'utf8').toString('base64'), [235], 'SMTP_AUTH_PASS');
      }
    }

    await cmd(`MAIL FROM:<${fromAddr}>`, [250], 'SMTP_MAIL_FROM');
    await cmd(`RCPT TO:<${toAddr}>`, [250, 251], 'SMTP_RCPT_TO');
    await cmd('DATA', [354], 'SMTP_DATA');

    const msgId = `<${crypto.randomUUID()}@andromeda.local>`;
    const encodedSubject = `=?UTF-8?B?${Buffer.from(mail.subject, 'utf8').toString('base64')}?=`;
    const headers = [
      `From: ${cfg.from}`,
      `To: <${toAddr}>`,
      `Subject: ${encodedSubject}`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: ${msgId}`,
      'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=UTF-8',
      'Content-Transfer-Encoding: 8bit',
    ].join('\r\n');
    const body = `${headers}\r\n\r\n${dotStuffBody(mail.text)}\r\n.`;
    // Mark dataSent BEFORE transmitting payload bytes so dropped ack never triggers duplicate resend
    dataSent = true;
    await cmd(body, [250], 'SMTP_BODY');

    await writeLine(socket, 'QUIT').catch(() => {});
    return { delivered: true, messageId: msgId, dataSent: true };
  } catch (err) {
    // Never leak SMTP_PASS or OTP code in returned error codes or logs
    const raw = err instanceof Error ? err.message : 'SMTP_ERROR';
    const safeCode = /^[A-Z0-9_]+$/.test(raw) ? raw : 'SMTP_DELIVERY_FAILED';
    return { delivered: false, errorCode: safeCode, dataSent };
  } finally {
    try {
      reader?.detach();
      socket?.end();
      socket?.destroy();
    } catch {}
  }
}
