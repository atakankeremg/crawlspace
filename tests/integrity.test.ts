import assert from 'node:assert/strict';
import { test } from 'node:test';
import { customerUsage, jobUsage, supplierUsage } from '../src/lib/integrity.ts';

test('a customer with jobs or invoices cannot be deleted', () => {
  assert.equal(customerUsage({ id: 'c1' }, [{ customerId: 'c2' }], []).blocker, '');
  assert.match(customerUsage({ id: 'c1' }, [{ customerId: 'c1' }], []).blocker, /1 job\b/);
  assert.match(customerUsage({ id: 'c1' }, [], [{ customerId: 'c1' }, { customerId: 'c1' }]).blocker, /2 invoices/);
});

test('a supplier with expenses cannot be deleted', () => {
  assert.equal(supplierUsage({ id: 's1' }, [{ supplierId: 's2' }]).blocker, '');
  assert.match(supplierUsage({ id: 's1' }, [{ supplierId: 's1' }]).blocker, /1 expense\b/);
});

test('an invoiced or costed job cannot be deleted; a draft invoice must go first', () => {
  const job = { id: 'j1' };
  assert.equal(jobUsage(job, [], []).blocker, '');
  assert.match(jobUsage(job, [{ jobId: 'j1', status: 'paid', number: 'INV-0001' }], []).blocker, /INV-0001/);
  assert.match(jobUsage(job, [{ jobId: 'j1', status: 'void', number: 'INV-0002' }], []).blocker, /invoiced/);
  assert.match(jobUsage(job, [{ jobId: 'j1', status: 'draft', number: 'INV-0003' }], []).blocker, /draft invoice INV-0003 first/);
  assert.match(jobUsage(job, [], [{ jobId: 'j1' }]).blocker, /1 expense booked/);
});
