import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { Prisma } from '@operix/database';
import { DatabaseService } from './database.module';
import { serializable } from './transaction';
import { nextNumber } from './numbering';
import { priceAgreement, type AgreementInput } from './commercial-policy';
import { FEATURE_READINESS } from './entitlements';
import { subscriptionNotice } from './subscription-notice';
import { money } from '../workflows/decimal';
import { documentBrand, template } from '../workflows/document-templates';
import type { AuthContext } from '../security/request-context';
import { jsonObject } from '../security/authorization';

export type QuoteInput = AgreementInput & {
  organizationId: string;
  planId: string;
  requestId: string;
  periodMonths: number;
  discountAmount?: string;
  reason: string;
  graceDays: number;
};
export type PaymentInput = {
  requestId: string;
  method: 'ORANGE_MONEY' | 'BANK' | 'CASH';
  reference: string;
  amount: string;
};
export const digest = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
class RetryBillingDecision extends Error {}
export function extendCalendarMonths(date: Date, months: number) {
  const next = new Date(date);
  const day = next.getUTCDate();
  next.setUTCDate(1);
  next.setUTCMonth(next.getUTCMonth() + months);
  const last = new Date(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0)).getUTCDate();
  next.setUTCDate(Math.min(day, last));
  return next;
}

@Injectable()
export class SubscriptionBillingService {
  constructor(private readonly db: DatabaseService) {}

  async settings(tx: Prisma.TransactionClient = this.db) {
    const row = await tx.platformBillingSettings.findUnique({ where: { id: 'ght' } });
    if (!row)
      throw new ServiceUnavailableException(
        'GHT billing and official payment instructions have not been configured',
      );
    return row;
  }
  async control(ctx: AuthContext, tx: Prisma.TransactionClient = this.db) {
    const settings = await this.settings(tx);
    if (ctx.organizationId !== settings.organizationId)
      throw new ForbiddenException('GHT control-plane membership required');
    return settings;
  }
  async audit(
    tx: Prisma.TransactionClient,
    ctx: AuthContext,
    action: string,
    resource: string,
    resourceId: string,
    metadata: Prisma.InputJsonValue = {},
  ) {
    await tx.auditLog.create({
      data: {
        organizationId: ctx.organizationId,
        userId: ctx.userId,
        action,
        resource,
        resourceId,
        metadata,
      },
    });
  }
  async retryUnique<T>(work: () => Promise<T>) {
    try {
      return await work();
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        return work();
      throw error;
    }
  }
  async invoiceTx(tx: Prisma.TransactionClient, ctx: AuthContext, input: QuoteInput) {
    const settings = await this.control(ctx, tx);
    const hash = digest({ ...input, discountAmount: input.discountAmount ?? '0' });
    const previous = await tx.subscriptionInvoice.findUnique({
      where: { requestId: input.requestId },
    });
    if (previous) {
      if (previous.requestHash !== hash)
        throw new ConflictException('Request ID already used for a different subscription invoice');
      return previous;
    }
    const company = await tx.organization.findUnique({ where: { id: input.organizationId } });
    if (!company || company.id === settings.organizationId)
      throw new BadRequestException('Customer company not found');
    if (['SUSPENDED', 'ARCHIVED'].includes(company.status))
      throw new BadRequestException('Customer company is suspended');
    const subscription = await tx.subscription.findFirst({
      where: { organizationId: company.id },
      orderBy: { createdAt: 'desc' },
    });
    if (!subscription || ['SUSPENDED', 'CANCELLED'].includes(subscription.status))
      throw new BadRequestException('Assign or resume a subscription first');
    const open = await tx.subscriptionInvoice.findFirst({
      where: { subscriptionId: subscription.id, status: 'OPEN' },
    });
    if (open) throw new ConflictException('An open subscription invoice already exists');
    const plan = await tx.subscriptionPlan.findUnique({ where: { id: input.planId } });
    if (!plan?.isActive || !plan.entitlements)
      throw new BadRequestException('An active, explicitly configured plan is required');
    if (
      input.additionalFeatures?.some(
        (key) => !FEATURE_READINESS[key as keyof typeof FEATURE_READINESS]?.implemented,
      )
    )
      throw new BadRequestException(
        'Additional modules must be implemented and globally available',
      );
    if (
      input.additionalFeatures?.length &&
      (await tx.platformFeatureRelease.count({
        where: { key: { in: input.additionalFeatures }, enabled: false },
      }))
    )
      throw new BadRequestException('Additional module is globally unavailable');
    const previousAgreement = jsonObject(subscription.agreement);
    const renewal =
      subscription.planId === input.planId &&
      (previousAgreement.monthlyPrice || previousAgreement.source === 'legacy-assignment');
    const terms = renewal
      ? {
          ...previousAgreement,
          ...Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
        }
      : input;
    if (renewal && input.fees === undefined && Array.isArray(previousAgreement.fees))
      terms.fees = previousAgreement.fees.filter((f) => jsonObject(f).recurring === true);
    if (renewal && input.monthlyPrice === undefined) delete terms.monthlyPrice;
    if (
      renewal &&
      previousAgreement.source === 'legacy-assignment' &&
      input.discountPercent === undefined
    )
      terms.discountPercent = '0';
    const pricingPlan = renewal
      ? {
          ...plan,
          sixMonthPrice: previousAgreement.monthlyPrice
            ? new Prisma.Decimal(String(previousAgreement.monthlyPrice)).mul(6)
            : new Prisma.Decimal(String(previousAgreement.amount))
                .div(Number(previousAgreement.periodMonths))
                .mul(6),
          entitlements: previousAgreement.baseEntitlements ?? previousAgreement.entitlements,
        }
      : plan;
    const priced = priceAgreement(
      pricingPlan,
      terms as AgreementInput,
      renewal
        ? { ...jsonObject(settings.commercial), ...jsonObject(previousAgreement.rates) }
        : settings.commercial,
    );
    const { amount, discount } = priced;
    const listPrice = priced.subtotal;
    const business = jsonObject(jsonObject(company.settings).business);
    const brand = documentBrand({
      name: String(jsonObject(settings.issuer).company),
      settings: { business: { branding: settings.issuer } },
    });
    const number = await nextNumber(tx, settings.organizationId, 'subscription-invoices');
    const snapshot = {
      ...template('invoice', String(business.language ?? 'fr'), 'A4'),
      blank: false,
      number,
      issuedAt: new Date().toISOString(),
      issuedDate: new Intl.DateTimeFormat('en-CA', { timeZone: company.timezone }).format(
        new Date(),
      ),
      brand,
      customer: { name: company.name },
      currency: plan.currency,
      subtotal: amount.toFixed(),
      tax: '0',
      total: amount.toFixed(),
      listPrice: listPrice.toFixed(),
      discount: discount.toFixed(),
      agreementReason: input.reason,
      agreement: { ...priced.agreement, planName: plan.name },
      plan: { id: plan.id, name: plan.name, entitlements: plan.entitlements },
      items: [
        {
          description: `Operix ${plan.name} — ${input.periodMonths} ${business.language === 'en' ? 'months' : 'mois'}`,
          quantity: '1',
          unit: 'subscription',
          unitPrice: listPrice.toFixed(),
          discount: discount.toFixed(),
          lineTotal: amount.toFixed(),
        },
      ],
    };
    const invoice = await tx.subscriptionInvoice.create({
      data: {
        organizationId: company.id,
        subscriptionId: subscription.id,
        planId: plan.id,
        requestId: input.requestId,
        requestHash: hash,
        number,
        periodMonths: input.periodMonths,
        graceDays: input.graceDays,
        amount,
        currency: plan.currency,
        snapshot,
      },
    });
    if (!subscription.startsAt && ['DRAFT', 'AWAITING_PAYMENT'].includes(subscription.status))
      await tx.subscription.update({
        where: { id: subscription.id },
        data: {
          status: 'AWAITING_PAYMENT',
          agreement: snapshot.agreement as unknown as Prisma.InputJsonObject,
          basePrice: amount,
          effectivePrice: amount,
        },
      });
    await this.audit(tx, ctx, 'SUBSCRIPTION_INVOICE_ISSUED', 'subscription-invoice', invoice.id, {
      companyId: company.id,
      amount: amount.toFixed(),
      currency: plan.currency,
      reason: input.reason,
    });
    return invoice;
  }
  invoice(ctx: AuthContext, input: QuoteInput) {
    return this.retryUnique(() => serializable(this.db, (tx) => this.invoiceTx(tx, ctx, input)));
  }

  async payment(ctx: AuthContext, invoiceId: string, input: PaymentInput, cash = false) {
    const reference = input.reference.trim().replace(/\s+/g, '').toUpperCase();
    if (!reference || reference.length > 120)
      throw new BadRequestException('A valid payment reference is required');
    return this.retryUnique(() =>
      serializable(this.db, async (tx) => {
        const settings = cash ? await this.control(ctx, tx) : await this.settings(tx);
        if (cash) {
          const agent = await tx.collectionAgent.findFirst({
            where: { userId: ctx.userId, organizationId: settings.organizationId, active: true },
          });
          if (!agent || input.method !== 'CASH')
            throw new ForbiddenException('An active GHT collection agent is required');
        } else if (!['ORANGE_MONEY', 'BANK'].includes(input.method))
          throw new BadRequestException('Customers may only submit Orange Money or bank payments');
        const invoice = await tx.subscriptionInvoice.findFirst({
          where: { id: invoiceId, ...(cash ? {} : { organizationId: ctx.organizationId }) },
        });
        if (!invoice) throw new NotFoundException('Subscription invoice not found');
        const amount = money(input.amount, invoice.currency, true);
        const hash = digest({
          invoiceId,
          method: input.method,
          reference,
          amount: amount.toFixed(),
        });
        const previous = await tx.subscriptionPayment.findUnique({
          where: { requestId: input.requestId },
        });
        if (previous) {
          if (previous.requestHash !== hash || previous.recordedBy !== ctx.userId)
            throw new ConflictException('Payment request ID already used');
          return this.publicPayment(previous);
        }
        if (invoice.status !== 'OPEN')
          throw new BadRequestException('Subscription invoice is not open');
        const instructionKey =
          input.method === 'ORANGE_MONEY'
            ? 'orangeMoney'
            : input.method === 'BANK'
              ? 'bank'
              : 'cash';
        if (
          typeof jsonObject(settings.instructions)[instructionKey] !== 'string' ||
          String(jsonObject(settings.instructions)[instructionKey]).trim().length < 10
        )
          throw new ServiceUnavailableException(
            'Official instructions for this payment method are not configured',
          );
        if (
          await tx.subscriptionPayment.findUnique({
            where: { method_reference: { method: input.method, reference } },
          })
        )
          throw new ConflictException('Payment reference already recorded');
        const reserved = await tx.subscriptionPayment.aggregate({
          where: { invoiceId, status: { in: ['PENDING', 'VERIFIED'] } },
          _sum: { amount: true },
        });
        if ((reserved._sum.amount ?? new Prisma.Decimal(0)).add(amount).gt(invoice.amount))
          throw new BadRequestException(
            'Payment exceeds the unreserved subscription invoice balance',
          );
        const receiptNumber = cash
          ? await nextNumber(tx, settings.organizationId, 'collection-receipts')
          : null;
        const source = jsonObject(invoice.snapshot);
        const collectionSnapshot = cash
          ? {
              ...template('payment_receipt', String(source.language), 'A4'),
              blank: false,
              number: receiptNumber,
              issuedDate: new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC' }).format(new Date()),
              brand: source.brand,
              customer: source.customer,
              currency: invoice.currency,
              total: amount.toFixed(),
              method:
                'Cash received by GHT agent — awaiting independent remittance reconciliation / Espèces reçues par agent GHT — rapprochement indépendant en attente',
              reference,
              collectorId: ctx.userId,
              invoiceNumber: invoice.number,
            }
          : undefined;
        const payment = await tx.subscriptionPayment.create({
          data: {
            organizationId: invoice.organizationId,
            invoiceId,
            requestId: input.requestId,
            requestHash: hash,
            method: input.method,
            reference,
            amount,
            currency: invoice.currency,
            recordedBy: ctx.userId,
            collectorId: cash ? ctx.userId : null,
            collectionReceiptNumber: receiptNumber,
            collectionSnapshot: collectionSnapshot as Prisma.InputJsonValue | undefined,
          },
        });
        await this.audit(
          tx,
          ctx,
          cash ? 'SUBSCRIPTION_CASH_COLLECTED' : 'SUBSCRIPTION_PAYMENT_SUBMITTED',
          'subscription-payment',
          payment.id,
          {
            companyId: invoice.organizationId,
            amount: amount.toFixed(),
            currency: invoice.currency,
            invoiceId,
          },
        );
        return this.publicPayment(payment);
      }),
    );
  }

  publicPayment(row: {
    id: string;
    organizationId: string;
    invoiceId: string;
    method: string;
    reference: string;
    amount: Prisma.Decimal;
    currency: string;
    status: string;
    createdAt: Date;
    verifiedAt?: Date | null;
    collectorId: string | null;
    collectionReceiptNumber: string | null;
    receiptNumber: string | null;
  }) {
    return {
      id: row.id,
      organizationId: row.organizationId,
      invoiceId: row.invoiceId,
      method: row.method,
      reference: row.reference,
      amount: row.amount.toFixed(),
      currency: row.currency,
      status: row.status,
      createdAt: row.createdAt,
      verifiedAt: row.verifiedAt ?? null,
      collectorId: row.collectorId,
      collectionReceiptNumber: row.collectionReceiptNumber,
      receiptNumber: row.receiptNumber,
    };
  }

  async decide(
    ctx: AuthContext,
    id: string,
    action: 'VERIFY' | 'REJECT',
    reason: string,
    remittanceReference?: string,
  ) {
    const execute = () =>
      serializable(this.db, async (tx) => {
        const settings = await this.control(ctx, tx);
        const payment = await tx.subscriptionPayment.findUnique({ where: { id } });
        if (!payment) throw new NotFoundException('Subscription payment not found');
        if (payment.recordedBy === ctx.userId || payment.collectorId === ctx.userId)
          throw new ForbiddenException('Independent finance verification is required');
        if (payment.status === (action === 'VERIFY' ? 'VERIFIED' : 'REJECTED'))
          return this.publicPayment(payment);
        if (payment.status !== 'PENDING')
          throw new ConflictException('Payment has already been decided');
        const invoice = await tx.subscriptionInvoice.findUniqueOrThrow({
          where: { id: payment.invoiceId },
        });
        if (invoice.status !== 'OPEN')
          throw new ConflictException('Subscription invoice is no longer open');
        // Serialize every decision for this invoice, including competing partial payments.
        // Conditional writes avoid triggering immutability errors on a concurrent replay.
        const claim = await tx.subscriptionInvoice.updateMany({
          where: { id: invoice.id, status: 'OPEN' },
          data: { status: 'OPEN' },
        });
        if (claim.count !== 1) throw new RetryBillingDecision();
        if (action === 'REJECT') {
          if (payment.method === 'CASH')
            throw new BadRequestException(
              'Received agent cash cannot be erased by rejection; reconcile the collection or investigate it',
            );
          const decision = await tx.subscriptionPayment.updateMany({
            where: { id, status: 'PENDING' },
            data: {
              status: 'REJECTED',
              verifiedBy: ctx.userId,
              verifiedAt: new Date(),
              decisionReason: reason,
            },
          });
          if (decision.count !== 1) throw new RetryBillingDecision();
          const rejected = await tx.subscriptionPayment.findUniqueOrThrow({ where: { id } });
          await this.audit(tx, ctx, 'SUBSCRIPTION_PAYMENT_REJECTED', 'subscription-payment', id, {
            reason,
          });
          return this.publicPayment(rejected);
        }
        if (payment.method === 'CASH' && !remittanceReference?.trim())
          throw new BadRequestException('Cash remittance reference is required');
        if (
          payment.method !== 'CASH' &&
          !(await tx.subscriptionEvidence.count({ where: { paymentId: id } }))
        )
          throw new BadRequestException('Payment evidence is required before verification');
        const company = await tx.organization.findUniqueOrThrow({
          where: { id: payment.organizationId },
        });
        if (['SUSPENDED', 'ARCHIVED'].includes(company.status))
          throw new BadRequestException('Company access is suspended');
        const subscription = await tx.subscription.findFirst({
          where: { organizationId: company.id },
          orderBy: { createdAt: 'desc' },
        });
        if (
          !subscription ||
          subscription.id !== invoice.subscriptionId ||
          ['SUSPENDED', 'CANCELLED'].includes(subscription.status)
        )
          throw new ConflictException('Subscription is no longer eligible for this invoice');
        const ledger = await tx.subscriptionPayment.aggregate({
          where: { invoiceId: invoice.id, status: 'VERIFIED' },
          _sum: { amount: true },
        });
        const paid = (ledger._sum.amount ?? new Prisma.Decimal(0)).add(payment.amount);
        if (paid.gt(invoice.amount))
          throw new ConflictException('Verification would overpay the subscription invoice');
        const number = await nextNumber(tx, settings.organizationId, 'subscription-receipts');
        const source = jsonObject(invoice.snapshot);
        const receipt = {
          ...template('payment_receipt', String(source.language), 'A4'),
          blank: false,
          number,
          issuedDate: new Intl.DateTimeFormat('en-CA', { timeZone: company.timezone }).format(
            new Date(),
          ),
          brand: source.brand,
          customer: source.customer,
          currency: payment.currency,
          total: payment.amount.toFixed(),
          outstanding: invoice.amount.sub(paid).toFixed(),
          method: payment.method,
          reference: payment.reference,
          invoiceNumber: invoice.number,
        };
        const decision = await tx.subscriptionPayment.updateMany({
          where: { id, status: 'PENDING' },
          data: {
            status: 'VERIFIED',
            verifiedBy: ctx.userId,
            verifiedAt: new Date(),
            decisionReason: reason,
            remittanceReference,
            receiptNumber: number,
            receiptSnapshot: receipt as Prisma.InputJsonValue,
          },
        });
        if (decision.count !== 1) throw new RetryBillingDecision();
        const verified = await tx.subscriptionPayment.findUniqueOrThrow({ where: { id } });
        await subscriptionNotice(tx, company.id, 'PAYMENT_CONFIRMED', `payment-${id}`, ctx.userId);
        if (paid.equals(invoice.amount)) {
          const now = new Date(),
            base = subscription.endsAt && subscription.endsAt > now ? subscription.endsAt : now;
          const endsAt = extendCalendarMonths(base, invoice.periodMonths);
          await tx.subscription.update({
            where: { id: subscription.id },
            data: {
              planId: invoice.planId,
              agreement: (jsonObject(invoice.snapshot).agreement ?? {
                planName: jsonObject(jsonObject(invoice.snapshot).plan).name,
                entitlements: jsonObject(jsonObject(invoice.snapshot).plan).entitlements,
                amount: invoice.amount.toFixed(),
                currency: invoice.currency,
                periodMonths: invoice.periodMonths,
              }) as Prisma.InputJsonObject,
              status: 'ACTIVE',
              periodMonths: invoice.periodMonths,
              currency: invoice.currency,
              basePrice: invoice.amount,
              effectivePrice: invoice.amount,
              discountPercent: 0,
              amountReceived: paid,
              startsAt: subscription.startsAt ?? now,
              endsAt,
              graceEndsAt: new Date(endsAt.getTime() + invoice.graceDays * 86400000),
              approvedBy: ctx.userId,
              approvedAt: now,
              paymentMethod: payment.method,
              paymentReference: payment.reference,
            },
          });
          await tx.subscriptionInvoice.update({
            where: { id: invoice.id },
            data: { status: 'PAID', activatedAt: now },
          });
          await tx.organization.update({ where: { id: company.id }, data: { status: 'ACTIVE' } });
          await subscriptionNotice(
            tx,
            company.id,
            subscription.planId === invoice.planId
              ? 'SUBSCRIPTION_ACTIVATED'
              : 'SUBSCRIPTION_CHANGED',
            `activation-${invoice.id}`,
            ctx.userId,
          );
          await tx.subscriptionHistory.create({
            data: {
              organizationId: company.id,
              subscriptionId: subscription.id,
              actorId: ctx.userId,
              action: 'VERIFIED_PAYMENT_ACTIVATION',
              fromStatus: subscription.status,
              toStatus: 'ACTIVE',
              details: {
                invoiceId: invoice.id,
                paymentId: id,
                endsAt: endsAt.toISOString(),
                planId: invoice.planId,
                agreement: (jsonObject(invoice.snapshot).agreement ?? {
                  planName: jsonObject(jsonObject(invoice.snapshot).plan).name,
                  entitlements: jsonObject(jsonObject(invoice.snapshot).plan).entitlements,
                  amount: invoice.amount.toFixed(),
                  currency: invoice.currency,
                  periodMonths: invoice.periodMonths,
                }) as Prisma.InputJsonObject,
              },
            },
          });
        }
        await this.audit(
          tx,
          ctx,
          payment.method === 'CASH'
            ? 'SUBSCRIPTION_CASH_RECONCILED'
            : 'SUBSCRIPTION_PAYMENT_VERIFIED',
          'subscription-payment',
          id,
          { invoiceId: invoice.id, reason, remittanceReference: remittanceReference ?? null },
        );
        return this.publicPayment(verified);
      });
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        return await execute();
      } catch (error) {
        if (!(error instanceof RetryBillingDecision)) throw error;
      }
    }
    throw new ConflictException('Concurrent billing decision; retry the same payment');
  }

  evidenceKey() {
    const key = Buffer.from(process.env.OPERIX_PAYMENT_EVIDENCE_KEY ?? '', 'base64');
    if (key.length !== 32)
      throw new ServiceUnavailableException('Payment evidence encryption is not configured');
    return key;
  }
  async storeEvidence(ctx: AuthContext, paymentId: string, bytes: Buffer, mimeType: string) {
    if (!Buffer.isBuffer(bytes) || bytes.length < 8 || bytes.length > 512000)
      throw new BadRequestException('Evidence must be a file of at most 500 KB');
    const valid =
      (mimeType === 'application/pdf' && bytes.subarray(0, 5).toString() === '%PDF-') ||
      (mimeType === 'image/png' && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') ||
      (mimeType === 'image/jpeg' && bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255);
    if (!valid)
      throw new BadRequestException(
        'Only PDF, PNG and JPEG evidence with matching content is accepted',
      );
    const key = this.evidenceKey(),
      iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(`${ctx.organizationId}:${paymentId}:${mimeType}`));
    const encrypted = Buffer.concat([cipher.update(bytes), cipher.final()]);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    return this.retryUnique(() =>
      serializable(this.db, async (tx) => {
        const payment = await tx.subscriptionPayment.findFirst({
          where: { id: paymentId, organizationId: ctx.organizationId },
        });
        if (!payment) throw new NotFoundException('Subscription payment not found');
        if (payment.status !== 'PENDING')
          throw new BadRequestException('Payment evidence is locked after the finance decision');
        const claim = await tx.subscriptionPayment.updateMany({
          where: { id: paymentId, status: 'PENDING' },
          data: { status: 'PENDING' },
        });
        if (claim.count !== 1)
          throw new BadRequestException('Payment evidence is locked after the finance decision');
        const existing = await tx.subscriptionEvidence.findUnique({
          where: { paymentId_sha256: { paymentId, sha256 } },
          select: { id: true, mimeType: true, size: true },
        });
        if (existing) return existing;
        if ((await tx.subscriptionEvidence.count({ where: { paymentId } })) >= 3)
          throw new BadRequestException('Maximum three evidence files per payment');
        const row = await tx.subscriptionEvidence.create({
          data: {
            organizationId: ctx.organizationId,
            paymentId,
            mimeType,
            size: bytes.length,
            sha256,
            ciphertext: encrypted,
            iv,
            tag: cipher.getAuthTag(),
            uploadedBy: ctx.userId,
          },
          select: { id: true, mimeType: true, size: true },
        });
        await this.audit(
          tx,
          ctx,
          'SUBSCRIPTION_EVIDENCE_UPLOADED',
          'subscription-evidence',
          row.id,
          { paymentId, sha256 },
        );
        return row;
      }),
    );
  }
  async evidence(ctx: AuthContext, id: string, platform = false) {
    if (platform) await this.control(ctx);
    const row = await this.db.subscriptionEvidence.findFirst({
      where: { id, ...(platform ? {} : { organizationId: ctx.organizationId }) },
    });
    if (!row) throw new NotFoundException('Evidence not found');
    const decipher = createDecipheriv('aes-256-gcm', this.evidenceKey(), Buffer.from(row.iv));
    decipher.setAuthTag(Buffer.from(row.tag));
    decipher.setAAD(Buffer.from(`${row.organizationId}:${row.paymentId}:${row.mimeType}`));
    let bytes: Buffer;
    try {
      bytes = Buffer.concat([decipher.update(Buffer.from(row.ciphertext)), decipher.final()]);
    } catch {
      throw new ServiceUnavailableException('Evidence integrity check failed');
    }
    if (createHash('sha256').update(bytes).digest('hex') !== row.sha256)
      throw new ServiceUnavailableException('Evidence integrity check failed');
    return { bytes, mimeType: row.mimeType };
  }
}
