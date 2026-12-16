import { sanitizeRequestPath } from './logging.interceptor';

describe('sanitizeRequestPath', () => {
  it('strips OAuth callback query parameters', () => {
    expect(
      sanitizeRequestPath(
        '/api/v1/storage/google/callback?code=secret-code&state=secret-state',
      ),
    ).toBe('/api/v1/storage/google/callback');
  });

  it('strips search query parameters', () => {
    expect(
      sanitizeRequestPath('/api/v1/documents?search=confidential%20letter&page=2'),
    ).toBe('/api/v1/documents');
  });

  it('strips fragments', () => {
    expect(sanitizeRequestPath('/api/v1/health#debug')).toBe('/api/v1/health');
  });

  it('keeps plain paths unchanged', () => {
    expect(sanitizeRequestPath('/api/v1/settings/storage')).toBe(
      '/api/v1/settings/storage',
    );
  });
});
