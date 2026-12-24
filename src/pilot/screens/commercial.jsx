import React, { useEffect, useState } from 'react';
import { Ban, BadgeCheck, HandCoins, MessageCircle, Plus, Printer, X } from 'lucide-react';
import { api } from '../api.js';
import { ct } from '../commercial-i18n.js';
import { t } from '../i18n.js';
import { navigate } from '../router.js';
import { dt } from '../studio-i18n.js';
import { ColorInput, ConfirmDialog, Field, FormError, Notice, PageHeader, StateView, Tabs, useResource, useToast } from '../ui.jsx';
import { CURRENCIES, CustomerSelect } from './common.jsx';
import { DocumentPreview } from './document-preview.jsx';
import { DocumentActions } from './document-tools.jsx';
import { InvoiceForm, InvoiceList, MessageDialog, canIssue } from './invoices.jsx';
import { has, post, put } from './launch-ui.jsx';
import { PaymentDialog, PaymentList, isOwed } from './payments.jsx';

const TABS = {
  invoices: ['invoices.view'],
  payments: ['payments.view'],
  statement: ['customers.view_financials', 'invoices.view', 'payments.view', 'balances.view'],
  stationery: ['documents.view'],
  settings: ['settings.manage'],
};
const invoiceDocument = async (id) => ({
  ...(await api(`/commercial/invoices/${id}/document`)),
  shareKind: 'invoice',
  shareResourceId: id,
});

export default function Commercial({ session, query = {} }) {
  const toast = useToast();
  const tabs = Object.keys(TABS).filter((key) => TABS[key].every((p) => has(session, p)));
  const [tab, setTab] = useState(tabs.includes(query.tab) ? query.tab : tabs[0]);
  const [doc, setDoc] = useState(null);
  const [writing, setWriting] = useState(query.new === '1');
  const [stamp, setStamp] = useState(0);
  const config = useResource(() => api('/commercial/configuration'), []);
  const opened = useResource(() => (query.open ? invoiceDocument(query.open) : Promise.resolve(null)), [query.open]);
  const pending = useResource(
    () => (tabs.includes('payments') ? api('/finance/payments?status=PENDING_VERIFICATION&page=1&limit=1') : Promise.resolve(null)),
    [stamp],
    { keep: true },
  );
  useEffect(() => {
    if (opened.data) setDoc(opened.data);
  }, [opened.data]);
  const changed = () => setStamp((n) => n + 1);
  const close = () => {
    setDoc(null);
    setWriting(false);
    if (query.open || query.new) navigate('/commercial', { replace: true });
  };
  const open = (key) => {
    close();
    setTab(key);
  };
  const issuing = writing && tab === 'invoices' && config.data && canIssue(session, config.data);
  return (
    <>
      <PageHeader
        title={ct('title')}
        description={ct('subtitle')}
        actions={
          !doc &&
          !issuing &&
          config.data &&
          canIssue(session, config.data) && (
            <button
              type="button"
              className="px-btn px-btn-primary"
              onClick={() => {
                setTab('invoices');
                setWriting(true);
              }}
            >
              <Plus aria-hidden="true" /> {t('invoices.new')}
            </button>
          )
        }
      />
      <Tabs
        label={ct('title')}
        value={tab}
        onChange={open}
        items={tabs.map((key) => ({ key, label: ct(key), count: key === 'payments' ? pending.data?.meta.total : 0 }))}
      />
      <StateView resource={query.open && !doc && (opened.loading || opened.error) ? opened : config}>
        {() => {
          const c = config.data;
          if (!c) return null;
          return (
            <>
              {c.readOnly && <Notice tone="warning">{ct('readonly')}</Notice>}
              {doc ? (
                <OpenDocument document={doc} session={session} config={c} onClose={close} onDocument={setDoc} onChanged={changed} />
              ) : issuing ? (
                <InvoiceForm
                  session={session}
                  customerId={query.customerId}
                  onClose={close}
                  onIssued={async ({ id, number }) => {
                    toast(t('invoices.issued', { number }));
                    setWriting(false);
                    try {
                      setDoc(await invoiceDocument(id));
                    } catch (error) {
                      toast(error.message, 'error');
                    }
                  }}
                />
              ) : tab === 'invoices' ? (
                <InvoiceList session={session} config={c} query={query} onNew={() => setWriting(true)} onDocument={setDoc} onChanged={changed} />
              ) : tab === 'payments' ? (
                <PaymentList session={session} config={c} query={query} onDocument={setDoc} onChanged={changed} />
              ) : tab === 'statement' ? (
                <CustomerStatement session={session} customerId={query.customerId} onDocument={setDoc} />
              ) : tab === 'stationery' ? (
                <Stationery config={c} onDocument={setDoc} />
              ) : tab === 'settings' ? (
                <Settings config={c} onSaved={config.reload} />
              ) : null}
            </>
          );
        }}
      </StateView>
    </>
  );
}

/** One document on screen with everything that can be done with it. */
function OpenDocument({ document: d, session, config, onClose, onDocument, onChanged }) {
  const toast = useToast();
  const [dialog, setDialog] = useState('');
  const invoice = d.shareKind === 'invoice' && { ...d, id: d.shareResourceId, customerName: d.customer?.name };
  const writable = !config.readOnly;
  const refresh = async () => {
    onChanged();
    try {
      onDocument(await invoiceDocument(invoice.id));
    } catch (error) {
      toast(error.message, 'error');
    }
  };
  return (
    <>
      <div className="cx-tabs">
        <button type="button" className="px-btn px-btn-secondary" onClick={onClose}>
          <X aria-hidden="true" /> {ct('close')}
        </button>
        <button type="button" className="px-btn px-btn-secondary" onClick={() => window.print()}>
          <Printer aria-hidden="true" /> {ct('print')}
        </button>
        {invoice && writable && isOwed(invoice) && has(session, 'payments.record') && (
          <button type="button" className="px-btn px-btn-primary" onClick={() => setDialog('payment')}>
            <HandCoins aria-hidden="true" /> {ct('payment')}
          </button>
        )}
        {invoice && invoice.status !== 'CANCELLED' && (
          <button type="button" className="px-btn px-btn-secondary" onClick={() => setDialog('message')}>
            <MessageCircle aria-hidden="true" /> {t('message.title')}
          </button>
        )}
        {['invoice', 'payment_receipt'].includes(d.shareKind) && d.status !== 'CANCELLED' && has(session, 'documents.issue') && (
          <a className="px-btn px-btn-secondary" href={`/documents/issue?kind=${d.shareKind}&source=${d.shareResourceId}`}>
            <BadgeCheck aria-hidden="true" /> {dt('officialDocument')}
          </a>
        )}
        {invoice && writable && invoice.status === 'ISSUED' && !Number(invoice.paid) && has(session, 'invoices.cancel') && (
          <button type="button" className="px-btn px-btn-ghost-danger" onClick={() => setDialog('cancel')}>
            <Ban aria-hidden="true" /> {t('invoices.cancel')}
          </button>
        )}
      </div>
      <DocumentPreview document={d} />
      {d.shareResourceId && d.status !== 'CANCELLED' && <DocumentActions document={d} session={session} />}
      {dialog === 'payment' && (
        <PaymentDialog invoice={invoice} session={session} onClose={() => setDialog('')} onChanged={refresh} onReceipt={onDocument} />
      )}
      {dialog === 'message' && <MessageDialog document={d} invoiceId={invoice.id} session={session} onClose={() => setDialog('')} />}
      {dialog === 'cancel' && (
        <ConfirmDialog
          title={t('invoices.cancelTitle', { number: d.number })}
          body={t('invoices.cancelBody')}
          confirmLabel={t('invoices.cancel')}
          danger
          reason={{ label: t('invoices.cancelReason'), required: true }}
          onClose={() => setDialog('')}
          onConfirm={async (reason) => {
            await post(`/commercial/invoices/${invoice.id}/cancel`, { reason });
            toast(t('invoices.cancelled', { number: d.number }));
            await refresh();
          }}
        />
      )}
    </>
  );
}

function CustomerStatement({ session, customerId, onDocument }) {
  const [customer, setCustomer] = useState(customerId ?? '');
  const [currency, setCurrency] = useState(session.organization.defaultCurrency ?? 'GNF');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <form
      className="px-card px-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
          onDocument(await api(`/commercial/customers/${customer}/statement?currency=${currency}`));
        } catch (err) {
          setError(err.message);
          setBusy(false);
        }
      }}
    >
      <p className="px-muted">{t('statement.hint')}</p>
      <div className="px-grid-2">
        <CustomerSelect label={ct('customer')} value={customer} onChange={setCustomer} />
        <Field label={ct('currency')}>
          {(p) => (
            <select {...p} value={currency} onChange={(e) => setCurrency(e.target.value)}>
              {CURRENCIES.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          )}
        </Field>
      </div>
      {error && <FormError>{error}</FormError>}
      <div className="px-actions">
        <button className="px-btn px-btn-primary" disabled={busy || !customer}>
          {ct('statement')}
        </button>
      </div>
    </form>
  );
}

const FORMATS = ['A4', 'A5', 'receipt', 'thermal'];
const LanguageField = ({ value, onChange }) => (
  <Field label={ct('language')}>
    {(p) => (
      <select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="fr">Français</option>
        <option value="en">English</option>
      </select>
    )}
  </Field>
);
const FormatField = ({ value, onChange }) => (
  <Field label={ct('format')}>
    {(p) => (
      <select {...p} value={value} onChange={(e) => onChange(e.target.value)}>
        {FORMATS.map((key) => (
          <option key={key} value={key}>
            {ct(`format.${key}`)}
          </option>
        ))}
      </select>
    )}
  </Field>
);

function Stationery({ config, onDocument }) {
  const [kind, setKind] = useState('invoice');
  const [language, setLanguage] = useState(config.business.language ?? 'fr');
  const [format, setFormat] = useState(config.business.format ?? 'A4');
  const [error, setError] = useState('');
  return (
    <form
      className="px-card px-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setError('');
        try {
          onDocument(await api(`/commercial/stationery?${new URLSearchParams({ kind, language, format })}`));
        } catch (err) {
          setError(err.message);
        }
      }}
    >
      <p className="px-muted">{ct('blank')}</p>
      <div className="px-grid-2">
        <Field label={ct('kind')}>
          {(p) => (
            <select {...p} value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(config.templates).map(([key, names]) => (
                <option key={key} value={key}>
                  {names[language === 'fr' ? 1 : 0]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <LanguageField value={language} onChange={setLanguage} />
        <FormatField value={format} onChange={setFormat} />
      </div>
      {error && <FormError>{error}</FormError>}
      <div className="px-actions">
        <button className="px-btn px-btn-primary">{ct('preview')}</button>
      </div>
    </form>
  );
}

const BRAND_FIELDS = { address: 1000, phone: 100, email: 254, nif: 100, rccm: 100 };
const LOGO_BYTES = 150_000;
function Settings({ config, onSaved }) {
  const toast = useToast();
  const [body, setBody] = useState({
    industry: 'general',
    language: 'fr',
    format: 'A4',
    ...config.business,
    branding: config.business.branding ?? {},
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const brand = (key, value) => setBody((b) => ({ ...b, branding: { ...b.branding, [key]: value } }));
  const readLogo = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.type !== 'image/png' || file.size > LOGO_BYTES) {
      setError(ct('logoLimit'));
      event.target.value = '';
      return;
    }
    setError('');
    const reader = new FileReader();
    reader.onload = () => brand('logo', String(reader.result));
    reader.readAsDataURL(file);
  };
  return (
    <form
      className="px-card px-form"
      onSubmit={async (event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
          await put('/commercial/configuration', body);
          toast(ct('saved'));
          onSaved();
        } catch (err) {
          setError(err.message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <div className="px-grid-2">
        <Field label={ct('industry')}>
          {(p) => (
            <select {...p} value={body.industry} onChange={(e) => setBody({ ...body, industry: e.target.value })}>
              {Object.keys(config.profiles).map((key) => (
                <option key={key} value={key}>
                  {ct(`industry.${key}`)}
                </option>
              ))}
            </select>
          )}
        </Field>
        <LanguageField value={body.language} onChange={(language) => setBody({ ...body, language })} />
        <FormatField value={body.format} onChange={(format) => setBody({ ...body, format })} />
      </div>
      {config.brandManaged ? (
        <p>
          {dt('identityManaged')} <a href="/documents/identity">{dt('editIdentity')}</a>
        </p>
      ) : (
        <>
          <div className="px-grid-2">
            <Field label={ct('logo')} hint={ct('logoLimit')}>
              {(p) => <input {...p} type="file" accept="image/png" onChange={readLogo} />}
            </Field>
            <Field label={ct('color')}>
              {(p) => <ColorInput {...p} value={body.branding.color} onChange={(color) => brand('color', color)} />}
            </Field>
          </div>
          {body.branding.logo && (
            <div className="px-actions px-actions-start">
              <img className="cx-logo" src={body.branding.logo} alt={ct('logo')} />
              <button type="button" className="px-link" onClick={() => brand('logo', '')}>
                {ct('removeLogo')}
              </button>
            </div>
          )}
          <div className="px-grid-2">
            {Object.entries(BRAND_FIELDS).map(([key, maxLength]) => (
              <Field key={key} label={ct(key)}>
                {(p) => (
                  <input
                    {...p}
                    type={key === 'email' ? 'email' : 'text'}
                    maxLength={maxLength}
                    value={body.branding[key] ?? ''}
                    onChange={(e) => brand(key, e.target.value)}
                  />
                )}
              </Field>
            ))}
          </div>
          {['paymentInstructions', 'terms'].map((key) => (
            <Field key={key} label={ct(key)} hint={ct(`${key}Hint`)}>
              {(p) => (
                <textarea
                  {...p}
                  rows={3}
                  maxLength={key === 'terms' ? 4000 : 2000}
                  value={body.branding[key] ?? ''}
                  onChange={(e) => brand(key, e.target.value)}
                />
              )}
            </Field>
          ))}
        </>
      )}
      {error && <FormError>{error}</FormError>}
      <div className="px-actions">
        <button className="px-btn px-btn-primary" disabled={busy || config.readOnly}>
          {ct('save')}
        </button>
      </div>
    </form>
  );
}
