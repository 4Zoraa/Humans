import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentContent } from './DocumentContent';

describe('DocumentContent rendering boundary', () => {
  it('renders legitimate TipTap HTML (preview/history path)', () => {
    const html =
      '<h2>Judul</h2><p>Isi <strong>penting</strong>.</p><ul><li>Satu</li></ul>';
    const out = renderToStaticMarkup(<DocumentContent content={html} />);
    expect(out).toContain('<h2>Judul</h2>');
    expect(out).toContain('<strong>penting</strong>');
    expect(out).toContain('<li>Satu</li>');
  });

  it('neutralizes script and handler payloads at render time', () => {
    const html = '<p onclick="steal()">Aman</p><script>alert(1)</script>';
    const out = renderToStaticMarkup(<DocumentContent content={html} />);
    expect(out).not.toContain('<script');
    expect(out).not.toContain('alert(1)');
    expect(out).not.toContain('onclick');
    expect(out).toContain('Aman');
  });

  it('keeps plain-text legacy content as text', () => {
    const out = renderToStaticMarkup(<DocumentContent content={'baris satu\nbaris dua'} />);
    expect(out).toContain('baris satu');
    expect(out).toContain('baris dua');
  });

  it('renders the empty placeholder for blank content', () => {
    const out = renderToStaticMarkup(<DocumentContent content={null} />);
    expect(out).toContain('(kosong)');
  });
});
