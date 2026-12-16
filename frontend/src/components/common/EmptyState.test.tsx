import { afterEach, describe, expect, it, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { EmptyState } from './EmptyState';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mounted: Array<() => void> = [];

function renderDom(element: React.ReactElement): HTMLDivElement {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  mounted.push(() => {
    act(() => root.unmount());
    container.remove();
  });
  return container;
}

afterEach(() => {
  while (mounted.length > 0) mounted.pop()?.();
});

describe('EmptyState actions', () => {
  it('does not render an inert retry button when no callback is provided', () => {
    const html = renderToStaticMarkup(<EmptyState title="Kosong" />);
    expect(html).not.toContain('Try again');
    expect(html).not.toContain('<button');
  });

  it('renders the shortcut action when a callback is provided', () => {
    const html = renderToStaticMarkup(
      <EmptyState title="Kosong" actionLabel="Coba lagi" onAction={vi.fn()} />,
    );
    expect(html).toContain('Coba lagi');
    expect(html).toContain('<button');
  });

  it('invokes the supplied callback when clicked', () => {
    const onAction = vi.fn();
    const container = renderDom(<EmptyState title="Kosong" actionLabel="Coba lagi" onAction={onAction} />);
    const button = Array.from(container.querySelectorAll('button')).find(
      (candidate) => candidate.textContent === 'Coba lagi',
    );
    expect(button).toBeTruthy();
    act(() => {
      button?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('keeps custom action nodes working', () => {
    const html = renderToStaticMarkup(
      <EmptyState
        title="Kosong"
        action={<a href="/buat-surat">Buat surat</a>}
        suggestedActions={<span>Petunjuk</span>}
      />,
    );
    expect(html).toContain('href="/buat-surat"');
    expect(html).toContain('Petunjuk');
  });

  it('renders a string action as text, never as a dead button', () => {
    const html = renderToStaticMarkup(<EmptyState title="Kosong" action="Muat ulang" />);
    expect(html).toContain('Muat ulang');
    expect(html).not.toContain('<button');
  });
});
