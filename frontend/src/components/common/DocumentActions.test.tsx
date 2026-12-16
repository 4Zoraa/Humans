import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { DocumentActions } from './DocumentActions';

function render(isOwner: boolean, editing = false): string {
  return renderToStaticMarkup(
    <DocumentActions
      isOwner={isOwner}
      editing={editing}
      onEdit={vi.fn()}
      onDelete={vi.fn()}
      onSaveTemplate={vi.fn()}
      onPrint={vi.fn()}
      onBack={vi.fn()}
    />,
  );
}

describe('DocumentActions', () => {
  it('shows owner-only actions to the owner', () => {
    const html = render(true);
    expect(html).toContain('Edit');
    expect(html).toContain('Hapus');
    expect(html).toContain('Simpan sebagai Template');
    expect(html).toContain('Cetak / PDF');
  });

  it('hides owner-only actions from non-owners', () => {
    const html = render(false);
    expect(html).not.toContain('>Edit<');
    expect(html).not.toContain('>Hapus<');
    expect(html).not.toContain('Simpan sebagai Template');
    expect(html).toContain('Cetak / PDF');
    expect(html).toContain('Kembali');
  });

  it('shows only the back action while editing', () => {
    const html = render(true, true);
    expect(html).not.toContain('>Edit<');
    expect(html).not.toContain('>Hapus<');
    expect(html).toContain('Kembali');
  });
});
