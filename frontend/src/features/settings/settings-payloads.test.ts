import { describe, expect, it } from 'vitest';
import { buildBrandingUpdate, buildPreferenceUpdate } from './settings-payloads';

describe('buildPreferenceUpdate', () => {
  it('sends only the applied fields, never locale or density', () => {
    const payload = buildPreferenceUpdate({
      theme: 'dark',
      inAppNotifications: false,
      notifyDispositionReceived: true,
      notifyDispositionUpdated: false,
      notifyDocumentShared: true,
      notifySystemNotice: false,
    });
    expect(payload).toEqual({
      theme: 'dark',
      inAppNotifications: false,
      notifyDispositionReceived: true,
      notifyDispositionUpdated: false,
      notifyDocumentShared: true,
      notifySystemNotice: false,
    });
    expect(payload).not.toHaveProperty('locale');
    expect(payload).not.toHaveProperty('density');
  });
});

describe('buildBrandingUpdate', () => {
  it('sends only appName and logoUrl', () => {
    const payload = buildBrandingUpdate({ appName: '  Humans  ', logoUrl: ' https://x/logo.png ' });
    expect(payload).toEqual({ appName: 'Humans', logoUrl: 'https://x/logo.png' });
    expect(payload).not.toHaveProperty('tagline');
    expect(payload).not.toHaveProperty('primaryColor');
    expect(payload).not.toHaveProperty('supportEmail');
  });

  it('normalizes an empty logo to null', () => {
    expect(buildBrandingUpdate({ appName: 'Humans', logoUrl: '   ' })).toEqual({
      appName: 'Humans',
      logoUrl: null,
    });
    expect(buildBrandingUpdate({ appName: 'Humans', logoUrl: null })).toEqual({
      appName: 'Humans',
      logoUrl: null,
    });
  });
});
