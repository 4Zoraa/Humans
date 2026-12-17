import { describe, expect, it } from 'vitest';
import { isResourceOwner, shouldLoadRevisionHistory } from './permissions';

describe('isResourceOwner', () => {
  it('accepts the owner', () => {
    expect(isResourceOwner({ ownerId: 'user-1' }, { id: 'user-1' })).toBe(true);
  });

  it('rejects a non-owner', () => {
    expect(isResourceOwner({ ownerId: 'user-1' }, { id: 'user-2' })).toBe(false);
  });

  it('does not let an ADMIN role bypass ownership', () => {
    const admin = { id: 'admin-1', role: 'ADMIN' };
    expect(isResourceOwner({ ownerId: 'user-1' }, admin)).toBe(false);
  });

  it('fails closed when the document or the session user is missing', () => {
    expect(isResourceOwner(null, { id: 'user-1' })).toBe(false);
    expect(isResourceOwner({ ownerId: 'user-1' }, null)).toBe(false);
    expect(isResourceOwner(undefined, undefined)).toBe(false);
  });
});

describe('shouldLoadRevisionHistory', () => {
  it('loads only for owners outside edit mode', () => {
    expect(shouldLoadRevisionHistory(true, false)).toBe(true);
    expect(shouldLoadRevisionHistory(true, true)).toBe(false);
    expect(shouldLoadRevisionHistory(false, false)).toBe(false);
    expect(shouldLoadRevisionHistory(false, true)).toBe(false);
  });
});
