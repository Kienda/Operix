/** Industry defaults describe workflows, never grant permissions or paid features. */
export const BUSINESS_PROFILES = {
  retail: {
    units: ['piece', 'kg', 'litre'],
    customer: ['Customer', 'Client'],
    modules: ['customers', 'invoices', 'inventory'],
    template: 'invoice',
  },
  wholesale: {
    units: ['carton', 'pallet', 'kg'],
    customer: ['Customer', 'Client'],
    modules: ['customers', 'invoices', 'inventory'],
    template: 'invoice',
  },
  construction: {
    units: ['tonne', 'm²', 'm³', 'bag', 'hour'],
    customer: ['Client', 'Client'],
    modules: ['customers', 'invoices', 'projects'],
    template: 'invoice',
  },
  logistics: {
    units: ['kg', 'package', 'm³'],
    customer: ['Shipper', 'Expéditeur'],
    modules: ['customers', 'invoices', 'shipments'],
    template: 'shipping_invoice',
  },
  real_estate: {
    units: ['month', 'm²'],
    customer: ['Tenant', 'Locataire'],
    modules: ['customers', 'invoices', 'leases'],
    template: 'rent_receipt',
  },
  education: {
    units: ['term', 'month', 'year'],
    customer: ['Student', 'Élève'],
    modules: ['customers', 'invoices', 'students'],
    template: 'school_receipt',
  },
  electronics: {
    units: ['piece', 'hour'],
    customer: ['Customer', 'Client'],
    modules: ['customers', 'invoices', 'inventory'],
    template: 'invoice',
  },
  printing: {
    units: ['piece', 'm²', 'sheet', 'hour'],
    customer: ['Client', 'Client'],
    modules: ['customers', 'invoices', 'production'],
    template: 'invoice',
  },
  digital_agency: {
    units: ['hour', 'day', 'project', 'month'],
    customer: ['Client', 'Client'],
    modules: ['customers', 'invoices', 'projects'],
    template: 'invoice',
  },
  general: {
    units: ['piece', 'hour', 'day'],
    customer: ['Customer', 'Client'],
    modules: ['customers', 'invoices'],
    template: 'invoice',
  },
} as const;
