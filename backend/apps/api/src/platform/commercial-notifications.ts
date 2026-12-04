import {
  Body,
  Controller,
  Get,
  Injectable,
  OnModuleDestroy,
  OnModuleInit,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { IsBoolean } from 'class-validator';

import { DatabaseService } from './database.module';
import { MailService, actionMail } from './mail.service';
import { commercialPolicy } from './commercial-policy';
import { jsonObject } from '../security/authorization';
import { RequirePermissions } from '../security/permissions.decorator';
import { BillingRecovery } from '../security/public.decorator';
import type { AuthenticatedRequest } from '../security/request-context';
import { SubscriptionBillingService } from './subscription-billing.service';
import { config } from './config';

import { subscriptionNotice, canReceiveBillingNotice } from './subscription-notice';
import { logEvent } from './logger';
@Injectable()
export class CommercialNotifications implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running = false;
  constructor(
    private readonly db: DatabaseService,
    private readonly mail: MailService,
  ) {}
  onModuleInit() {
    if (process.env.NODE_ENV !== 'test' && process.env.OPERIX_COMMERCIAL_REMINDERS !== 'false') {
      this.timer = setInterval(() => {
        void this.run().catch(() => logEvent('error', 'commercial_notification_job_failed'));
      }, 3600000);
      this.timer.unref();
    }
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  async run() {
    if (this.running) return { busy: true };
    this.running = true;
    try {
      const settings = await this.db.platformBillingSettings.findUnique({ where: { id: 'ght' } });
      if (!settings) return { generated: 0, sent: 0 };
      const policy = commercialPolicy(settings.commercial),
        now = new Date();
      let generated = 0,
        sent = 0,
        attempted = 0;
      const subs = await this.db.subscription.findMany({
        where: {
          status: { in: ['ACTIVE', 'EXPIRING_SOON', 'TRIAL'] },
          endsAt: {
            lte: new Date(now.getTime() + 90 * 86400000),
            gte: new Date(now.getTime() - 30 * 86400000),
          },
        },
        take: 1000,
        orderBy: { endsAt: 'asc' },
      });
      for (const sub of subs) {
        const days = Math.ceil((sub.endsAt!.getTime() - now.getTime()) / 86400000);
        const milestone =
          days <= 0 ? 0 : [...policy.reminderDays].sort((a, b) => a - b).find((d) => days <= d);
        if (milestone === undefined) continue;
        generated += await subscriptionNotice(
          this.db,
          sub.organizationId,
          days <= 0 ? 'SUBSCRIPTION_EXPIRED' : 'SUBSCRIPTION_EXPIRING',
          `${sub.id}-${sub.endsAt!.toISOString().slice(0, 10)}-${milestone}`,
          settings.updatedBy,
        );
      }
      if (policy.emailEnabled && config().mail.driver === 'smtp') {
        const pending = await this.db.businessRecord.findMany({
          where: {
            module: 'notifications',
            type: 'subscription-notice',
            data: { path: ['emailState'], equals: 'PENDING' },
          },
          take: 100,
          orderBy: { createdAt: 'asc' },
        });
        for (const record of pending) {
          if (attempted >= 10) break;
          const data = jsonObject(record.data),
            userId = String(data.recipientUserId),
            attempts = Number(data.attempts ?? 0);
          const member = await this.db.organizationUser.findFirst({
            where: {
              organizationId: record.organizationId,
              userId,
              status: 'ACTIVE',
              user: { status: 'ACTIVE' },
            },
            include: { user: true, role: true, assignedRoles: { include: { role: true } } },
          });
          if (!member || !canReceiveBillingNotice(member)) continue;
          const preference = await this.db.businessRecord.findUnique({
            where: {
              organizationId_module_number: {
                organizationId: record.organizationId,
                module: 'notifications',
                number: `PREF-${userId}`,
              },
            },
          });
          if (jsonObject(preference?.data).emailEnabled !== true) continue;
          const claim = await this.db.businessRecord.updateMany({
            where: {
              id: record.id,
              updatedAt: record.updatedAt,
              data: { path: ['emailState'], equals: 'PENDING' },
            },
            data: { data: { ...data, emailState: 'SENDING', attempts: attempts + 1 } },
          });
          if (!claim.count) continue;
          attempted++;
          try {
            const org = await this.db.organization.findUniqueOrThrow({
              where: { id: record.organizationId },
            });
            const language = String(jsonObject(jsonObject(org.settings).business).language ?? 'fr');
            const content = actionMail({
              heading: 'Operix',
              intro: notificationText(String(data.event), language),
              action: 'Operix',
              url: `${config().appUrl}/#/billing`,
              footer:
                'GHT · Préférences dans votre abonnement / Preferences in your subscription dashboard.',
            });
            await this.mail.send({
              to: member.user.email,
              subject: 'Operix · Subscription / Abonnement',
              ...content,
              category: 'subscription-notification',
            });
            await this.db.businessRecord.update({
              where: { id: record.id },
              data: {
                data: {
                  ...data,
                  attempts: attempts + 1,
                  emailState: 'SENT',
                  emailSentAt: new Date().toISOString(),
                },
              },
            });
            sent++;
          } catch {
            await this.db.businessRecord.update({
              where: { id: record.id },
              data: {
                data: {
                  ...data,
                  attempts: attempts + 1,
                  emailState: attempts >= 2 ? 'FAILED' : 'PENDING',
                },
              },
            });
          }
        }
      }
      return { generated, sent, hasMore: subs.length === 1000 };
    } finally {
      this.running = false;
    }
  }
}
function notificationText(event: string, language: string) {
  const messages: Record<string, [string, string]> = {
    SUBSCRIPTION_EXPIRING: [
      'Votre abonnement arrive à expiration. Contactez GHT pour le renouveler.',
      'Your subscription expires soon. Contact GHT to renew.',
    ],
    SUBSCRIPTION_EXPIRED: [
      'Votre abonnement est expiré. Vos données sont conservées.',
      'Your subscription has expired. Your data is retained.',
    ],
    PAYMENT_CONFIRMED: [
      'La finance GHT a confirmé votre paiement.',
      'GHT finance confirmed your payment.',
    ],
    SUBSCRIPTION_ACTIVATED: [
      'Votre abonnement est activé ou renouvelé.',
      'Your subscription is activated or renewed.',
    ],
    SUBSCRIPTION_CHANGED: [
      'Votre évolution d’abonnement est confirmée.',
      'Your subscription change is confirmed.',
    ],
  };
  return messages[event]?.[language === 'en' ? 1 : 0] ?? 'Operix';
}
class PreferenceDto {
  @IsBoolean() emailEnabled!: boolean;
}
@Controller('billing/notifications')
export class CustomerNotificationsController {
  constructor(private readonly db: DatabaseService) {}
  @RequirePermissions('billing.view')
  @Get()
  async list(@Req() req: AuthenticatedRequest) {
    const [notifications, preference] = await Promise.all([
      this.db.businessRecord.findMany({
        where: {
          organizationId: req.auth.organizationId,
          module: 'notifications',
          type: 'subscription-notice',
          data: { path: ['recipientUserId'], equals: req.auth.userId },
        },
        take: 100,
        orderBy: { createdAt: 'desc' },
        select: { id: true, name: true, createdAt: true },
      }),
      this.db.businessRecord.findUnique({
        where: {
          organizationId_module_number: {
            organizationId: req.auth.organizationId,
            module: 'notifications',
            number: `PREF-${req.auth.userId}`,
          },
        },
      }),
    ]);
    return { notifications, emailEnabled: jsonObject(preference?.data).emailEnabled === true };
  }
  @BillingRecovery()
  @RequirePermissions('billing.view')
  @Put('preferences')
  async preferences(@Body() body: PreferenceDto, @Req() req: AuthenticatedRequest) {
    await this.db.businessRecord.upsert({
      where: {
        organizationId_module_number: {
          organizationId: req.auth.organizationId,
          module: 'notifications',
          number: `PREF-${req.auth.userId}`,
        },
      },
      create: {
        organizationId: req.auth.organizationId,
        module: 'notifications',
        type: 'notification-preference',
        number: `PREF-${req.auth.userId}`,
        name: 'Notification preference',
        createdBy: req.auth.userId,
        updatedBy: req.auth.userId,
        data: { emailEnabled: body.emailEnabled },
      },
      update: { data: { emailEnabled: body.emailEnabled }, updatedBy: req.auth.userId },
    });
    return { saved: true };
  }
}
@Controller('platform/launch/commercial')
export class ReminderController {
  constructor(
    private readonly db: DatabaseService,
    private readonly billing: SubscriptionBillingService,
    private readonly notifications: CommercialNotifications,
  ) {}
  @RequirePermissions('platform.billing.configure')
  @Post('reminders/run')
  async run(@Req() req: AuthenticatedRequest) {
    await this.billing.control(req.auth);
    await this.billing.audit(
      this.db,
      req.auth,
      'COMMERCIAL_REMINDERS_REQUESTED',
      'notification-job',
      'commercial',
    );
    const result = await this.notifications.run();
    await this.billing.audit(
      this.db,
      req.auth,
      'COMMERCIAL_REMINDERS_COMPLETED',
      'notification-job',
      'commercial',
      result,
    );
    return result;
  }
}
