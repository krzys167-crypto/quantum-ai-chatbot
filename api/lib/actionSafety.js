const BLOCKED_TOOLS = new Set([
  'send_email',
  'reply_email',
  'forward_email',
  'bulk_archive_gmail',
]);

/**
 * Fail closed until the product has a separate, server-verified,
 * single-use confirmation UI. Model-supplied booleans are not proof
 * that a human approved a specific external action.
 */
export function blockedExternalActionReason(name, input = {}) {
  if (BLOCKED_TOOLS.has(name)) {
    return 'Action blocked: this external operation is disabled until a server-verified, single-use user approval flow is available. You may create a draft instead of sending.';
  }

  if (name === 'modify_gmail' && String(input.action || '').toLowerCase() === 'trash') {
    return 'Action blocked: moving mail to Trash is disabled until a server-verified, single-use user approval flow is available.';
  }

  if (
    name === 'create_calendar_event' &&
    Array.isArray(input.attendees) &&
    input.attendees.some((attendee) => String(attendee || '').trim())
  ) {
    return 'Action blocked: calendar invitations are disabled until a server-verified, single-use user approval flow is available. Creating an event without attendees remains available.';
  }

  return null;
}
