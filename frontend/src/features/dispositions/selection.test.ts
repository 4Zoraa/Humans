import { describe, expect, it } from 'vitest';
import { DocumentSummary, UserDirectoryItem } from '@/types';
import {
  addRecipient,
  buildDispositionPayload,
  removeRecipient,
  selectableDocuments,
  validateDispositionSelection,
} from './selection';

const user = (id: string, username: string): UserDirectoryItem => ({ id, username });

const document = (id: string, ownerId: string): DocumentSummary => ({
  id,
  ownerId,
  documentType: 'INCOMING_LETTER',
  documentNumber: null,
  title: `Document ${id}`,
  subject: null,
  senderName: null,
  recipientName: null,
  documentDate: null,
  receivedDate: null,
  status: 'ACTIVE',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
});

describe('selectableDocuments', () => {
  it('keeps only documents owned by the current user', () => {
    const items = [document('d1', 'me'), document('d2', 'other'), document('d3', 'me')];
    expect(selectableDocuments(items, 'me').map((item) => item.id)).toEqual(['d1', 'd3']);
  });

  it('returns nothing without a session user', () => {
    expect(selectableDocuments([document('d1', 'me')], undefined)).toEqual([]);
  });
});

describe('recipient selection', () => {
  it('adds a recipient once (deduplication)', () => {
    const bob = user('b', 'bob');
    const once = addRecipient([], bob, 'me');
    const twice = addRecipient(once, bob, 'me');
    expect(twice).toHaveLength(1);
    expect(twice[0].id).toBe('b');
  });

  it('never adds the sender', () => {
    expect(addRecipient([], user('me', 'alice'), 'me')).toEqual([]);
  });

  it('removes the matching recipient only', () => {
    const selected = [user('b', 'bob'), user('c', 'carol')];
    expect(removeRecipient(selected, 'b').map((item) => item.id)).toEqual(['c']);
  });
});

describe('validation and payload', () => {
  const base = {
    documentId: 'doc-1',
    recipients: [user('b', 'bob')],
    dispositionType: 'FORWARD' as const,
    instruction: '  Please review  ',
  };

  it('requires a document and an instruction', () => {
    expect(validateDispositionSelection({ ...base, documentId: '' })).toMatch(/Pilih dokumen/);
    expect(validateDispositionSelection({ ...base, instruction: '   ' })).toMatch(/Instruksi/);
  });

  it('requires recipients for FORWARD but not for NOTE', () => {
    expect(validateDispositionSelection({ ...base, recipients: [] })).toMatch(/Penerima/);
    expect(
      validateDispositionSelection({ ...base, recipients: [], dispositionType: 'NOTE' }),
    ).toBeNull();
  });

  it('builds the existing API payload with recipient UUIDs', () => {
    const payload = buildDispositionPayload({
      ...base,
      recipients: [user('b', 'bob'), user('c', 'carol')],
    });
    expect(payload).toEqual({
      documentId: 'doc-1',
      dispositionType: 'FORWARD',
      instruction: 'Please review',
      recipientUserIds: ['b', 'c'],
    });
  });

  it('omits recipientUserIds for a NOTE without recipients', () => {
    const payload = buildDispositionPayload({
      ...base,
      dispositionType: 'NOTE',
      recipients: [],
    });
    expect(payload).not.toHaveProperty('recipientUserIds');
  });
});
