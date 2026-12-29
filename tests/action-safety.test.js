import test from 'node:test';
import assert from 'node:assert/strict';
import { blockedExternalActionReason } from '../api/lib/actionSafety.js';

test('blocks outbound email operations regardless of model-supplied confirmation flags', () => {
  for (const name of ['send_email', 'reply_email', 'forward_email']) {
    assert.match(blockedExternalActionReason(name, { user_confirmed: true }), /server-verified/i);
  }
});

test('blocks bulk archive until explicit approval is implemented', () => {
  assert.match(blockedExternalActionReason('bulk_archive_gmail', { message_ids: ['m1'] }), /approval flow/i);
});

test('blocks Gmail trash but permits reversible label changes', () => {
  assert.match(blockedExternalActionReason('modify_gmail', { action: 'trash' }), /Trash is disabled/i);
  assert.equal(blockedExternalActionReason('modify_gmail', { action: 'archive' }), null);
  assert.equal(blockedExternalActionReason('modify_gmail', { action: 'read' }), null);
});

test('blocks calendar invitations but permits an event without attendees', () => {
  assert.match(blockedExternalActionReason('create_calendar_event', { attendees: ['person@example.com'] }), /invitations are disabled/i);
  assert.equal(blockedExternalActionReason('create_calendar_event', { attendees: [] }), null);
  assert.equal(blockedExternalActionReason('create_calendar_event', {}), null);
});
