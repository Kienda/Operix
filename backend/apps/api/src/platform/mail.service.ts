import { Global, Injectable, Module, ServiceUnavailableException } from '@nestjs/common';
import { createTransport, type Transporter } from 'nodemailer';
import { config } from './config';
import { logEvent } from './logger';

export interface OutgoingMail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Logged instead of the body, which may contain a bearer link. */
  category: string;
}

const escape = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

interface MailText {
  heading: string;
  intro: string;
  action: string;
  footer: string;
}

const plain = (part: MailText, url: string) =>
  `${part.heading}\n\n${part.intro}\n\n${part.action}: ${url}\n\n${part.footer}`;

const block = (
  part: MailText,
  url: string,
) => `<h1 style="font-size:20px;margin:0 0 12px">${escape(part.heading)}</h1>
<p style="font-size:15px;line-height:1.6;margin:0 0 24px">${escape(part.intro)}</p>
<p style="margin:0 0 24px"><a href="${escape(url)}" style="display:inline-block;background:#0f766e;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">${escape(part.action)}</a></p>
<p style="font-size:13px;line-height:1.5;color:#475569;margin:0">${escape(part.footer)}</p>`;

/**
 * Minimal, accessible transactional layout; every interpolated value is escaped.
 * With `en`, the main text is French and the English version follows: the reader's
 * language is not known before their first sign-in.
 */
export function actionMail(
  input: MailText & { url: string; en?: MailText },
): Pick<OutgoingMail, 'text' | 'html'> {
  const { url, en } = input;
  return {
    text: [input, ...(en ? [en] : [])].map((part) => plain(part, url)).join('\n\n---\n\n'),
    html: `<!doctype html><html lang="${en ? 'fr' : 'en'}"><body style="margin:0;background:#f4f6fb;font-family:Arial,sans-serif;color:#0f172a">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#ffffff;border-radius:10px;padding:32px">
<tr><td><p style="margin:0 0 24px;font-weight:bold;font-size:18px">Operix</p>
${block(input, url)}
${en ? `<div lang="en" style="margin-top:32px;border-top:1px solid #e2e8f0;padding-top:32px">${block(en, url)}</div>` : ''}
</td></tr></table></td></tr></table></body></html>`,
  };
}

@Injectable()
export class MailService {
  private transport?: Transporter;

  private transporter() {
    const mail = config().mail;
    this.transport ??= createTransport({
      host: mail.host,
      port: mail.port,
      secure: mail.secure,
      requireTLS: !(
        process.env.NODE_ENV === 'test' &&
        ['localhost', '127.0.0.1', '::1'].includes(mail.host ?? '')
      ),
      tls: { rejectUnauthorized: true, minVersion: 'TLSv1.2' },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 30000,
      logger: false,
      debug: false,
      auth: mail.user ? { user: mail.user, pass: mail.password } : undefined,
    });
    return this.transport;
  }

  /** Checks authentication and TLS without sending a message. */
  async verify(): Promise<void> {
    if (config().mail.driver !== 'smtp')
      throw new ServiceUnavailableException('SMTP is not configured');
    try {
      await this.transporter().verify();
    } catch {
      logEvent('error', 'mail_connectivity_failed');
      throw new ServiceUnavailableException('SMTP connectivity check failed');
    }
  }

  /** Resolves only after the provider accepted the message. */
  async send(message: OutgoingMail): Promise<void> {
    const mail = config().mail;
    if (mail.driver === 'disabled')
      throw new ServiceUnavailableException('Email delivery is not configured');
    if (mail.driver === 'log') {
      // Development only: never log the body, which carries a one-time link.
      logEvent('info', 'mail_not_sent_log_driver', { to: message.to, category: message.category });
      return;
    }
    try {
      const result = await this.transporter().sendMail({
        from: mail.from,
        to: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      });
      if (!result.accepted?.length || result.rejected?.length)
        throw new Error('Recipient not accepted');
      logEvent('info', 'mail_sent', { to: message.to, category: message.category });
    } catch {
      logEvent('error', 'mail_failed', {
        to: message.to,
        category: message.category,
        reason: 'smtp_delivery_failed',
      });
      throw new ServiceUnavailableException('Email could not be delivered; try again later');
    }
  }
}

@Global()
@Module({ providers: [MailService], exports: [MailService] })
export class MailModule {}
