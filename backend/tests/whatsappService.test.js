import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReminderMessagePreview,
  formatWhatsappRecipient,
  getWhatsappConfigStatus,
  runDueRemindersJob
} from '../src/services/whatsappService.js';

describe('Phase 8: WhatsApp Cloud API Safety & Formatting', () => {
  it('formats 10-digit Indian mobile numbers with country code 91', () => {
    assert.equal(formatWhatsappRecipient('98765 43210'), '919876543210');
    assert.equal(formatWhatsappRecipient('+91 98765-43210'), '919876543210');
  });

  it('builds clear INR + DD-MM-YYYY reminder preview', () => {
    const msg = buildReminderMessagePreview({
      studentName: 'Ramesh',
      billingMonth: '2026-11',
      dueDate: '2026-11-05',
      outstandingBalance: 3000
    });
    assert.match(msg, /Ramesh/);
    assert.match(msg, /₹3,000/);
    assert.match(msg, /November 2026/);
    assert.match(msg, /05-11-2026/);
  });

  it('does not pretend messages were sent when credentials are missing', async () => {
    const status = getWhatsappConfigStatus();
    if (!status.configured) {
      const result = await runDueRemindersJob();
      assert.equal(result.configured, false);
      assert.equal(result.sentCount, 0);
      assert.match(result.message, /not configured/i);
    }
  });
});
