import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrintOnly, ScreenOnly } from './PrintVisibility';

describe('print visibility helpers', () => {
  it('excludes screen-only content from print', () => {
    const html = renderToStaticMarkup(
      <ScreenOnly>
        <p>Layar</p>
      </ScreenOnly>,
    );
    expect(html).toContain('print:hidden');
    expect(html).toContain('Layar');
  });

  it('renders print-only content only in print media', () => {
    const html = renderToStaticMarkup(
      <PrintOnly>
        <p>Cetak</p>
      </PrintOnly>,
    );
    expect(html).toContain('hidden print:block');
    expect(html).toContain('Cetak');
  });
});
