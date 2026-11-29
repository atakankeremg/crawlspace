import { rule } from './validate.ts';

/** Field rules per record type, used by forms and checked again before saving. */

export const CUSTOMER_RULES = {
  name: rule.name('the customer name'),
  email: rule.email(),
  phone: rule.phone(),
  taxId: rule.taxId(),
};

export const SUPPLIER_RULES = {
  name: rule.name('the supplier name'),
  contact: rule.name('the contact name', false),
  email: rule.email(),
  phone: rule.phone(),
  taxId: rule.taxId(),
};

export const BUSINESS_RULES = {
  company: rule.name('the company name'),
  email: rule.email(),
  phone: rule.phone(),
  taxId: rule.taxId(),
};

export const LINE_RULES = {
  description: rule.required('a description'),
};
