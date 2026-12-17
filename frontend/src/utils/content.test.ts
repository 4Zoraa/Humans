import { describe, expect, it } from 'vitest';
import {
  hasVisibleContent,
  looksLikeHtml,
  sanitizeHtml,
  textToHtml,
  toEditorContent,
} from './content';

describe('sanitizeHtml — legitimate TipTap output is preserved', () => {
  it('keeps paragraphs and hard breaks', () => {
    const out = sanitizeHtml('<p>Hello<br>world</p><p>Second</p>');
    expect(out).toContain('<p>Hello<br>world</p>');
    expect(out).toContain('<p>Second</p>');
  });

  it('keeps bold, italic, strike, underline, and inline code', () => {
    const out = sanitizeHtml(
      '<p><strong>bold</strong> <em>italic</em> <s>gone</s> <u>under</u> <code>fn()</code></p>',
    );
    expect(out).toContain('<strong>bold</strong>');
    expect(out).toContain('<em>italic</em>');
    expect(out).toContain('<s>gone</s>');
    expect(out).toContain('<u>under</u>');
    expect(out).toContain('<code>fn()</code>');
  });

  it('keeps headings levels 1-6', () => {
    const out = sanitizeHtml('<h1>One</h1><h2>Two</h2><h3>Three</h3><h6>Six</h6>');
    expect(out).toContain('<h1>One</h1>');
    expect(out).toContain('<h2>Two</h2>');
    expect(out).toContain('<h3>Three</h3>');
    expect(out).toContain('<h6>Six</h6>');
  });

  it('keeps bullet and ordered lists with items', () => {
    const out = sanitizeHtml(
      '<ul><li>first</li><li>second<ol><li>nested</li></ol></li></ul>',
    );
    expect(out).toContain('<ul>');
    expect(out).toContain('<li>first</li>');
    expect(out).toContain('<ol>');
    expect(out).toContain('<li>nested</li>');
  });

  it('keeps blockquotes and horizontal rules', () => {
    const out = sanitizeHtml('<blockquote><p>quoted</p></blockquote><hr><p>after</p>');
    expect(out).toContain('<blockquote>');
    expect(out).toContain('<p>quoted</p>');
    expect(out).toContain('<hr>');
    expect(out).toContain('<p>after</p>');
  });

  it('keeps code blocks and their language class only', () => {
    const out = sanitizeHtml(
      '<pre><code class="language-ts evil">const x = 1;</code></pre>',
    );
    expect(out).toContain('<pre>');
    expect(out).toContain('language-ts');
    expect(out).toContain('const x = 1;');
    expect(out).not.toContain('evil');
  });

  it('keeps a realistic TipTap document readable end to end', () => {
    const html =
      '<h2>Judul</h2><p>Paragraf <strong>penting</strong> dan <em>catatan</em>.</p>' +
      '<ul><li>Satu</li><li>Dua</li></ul><blockquote><p>Kutipan</p></blockquote>' +
      '<p>Lihat <a href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">tautan</a>.</p>';
    const out = sanitizeHtml(html);
    expect(out).toContain('<h2>Judul</h2>');
    expect(out).toContain('<strong>penting</strong>');
    expect(out).toContain('<em>catatan</em>');
    expect(out).toContain('<li>Satu</li>');
    expect(out).toContain('Kutipan');
    expect(out).toContain('https://example.com');
    expect(out).toContain('tautan');
  });
});

describe('sanitizeHtml — safe links survive, unsafe protocols are rejected', () => {
  it('preserves https, http, mailto, tel, fragment, and relative links', () => {
    expect(sanitizeHtml('<a href="https://example.com/a?b=1#c">x</a>')).toContain(
      'href="https://example.com/a?b=1#c"',
    );
    expect(sanitizeHtml('<a href="http://example.com">x</a>')).toContain(
      'href="http://example.com"',
    );
    expect(sanitizeHtml('<a href="mailto:me@example.com">x</a>')).toContain(
      'href="mailto:me@example.com"',
    );
    expect(sanitizeHtml('<a href="tel:+12345">x</a>')).toContain('href="tel:+12345"');
    expect(sanitizeHtml('<a href="#section">x</a>')).toContain('href="#section"');
    expect(sanitizeHtml('<a href="/documents/1">x</a>')).toContain('href="/documents/1"');
    expect(sanitizeHtml('<a href="page.html">x</a>')).toContain('href="page.html"');
  });

  it('hardens new-tab links with noopener/noreferrer rel', () => {
    const out = sanitizeHtml('<a href="https://example.com" target="_blank">x</a>');
    expect(out).toContain('target="_blank"');
    expect(out).toContain('noopener');
    expect(out).toContain('noreferrer');
  });

  it('drops javascript:, data:, vbscript:, and protocol-relative hrefs', () => {
    for (const href of [
      'javascript:alert(1)',
      'JaVaScRiPt:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      '//evil.example/phish',
    ]) {
      const out = sanitizeHtml(`<a href="${href}">click</a>`);
      expect(out).not.toContain('href=');
      expect(out).toContain('click');
    }
  });
});

describe('sanitizeHtml — dangerous markup is removed', () => {
  it('removes script elements and their payloads', () => {
    const out = sanitizeHtml('<p>safe</p><script>alert(1)</script><p>after</p>');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('alert(1)');
    expect(out).toContain('<p>safe</p>');
    expect(out).toContain('<p>after</p>');
  });

  it('removes event-handler attributes', () => {
    const out = sanitizeHtml(
      '<p onclick="steal()">hi</p><a href="https://example.com" onmouseover="x()">y</a>',
    );
    expect(out).not.toContain('onclick');
    expect(out).not.toContain('onmouseover');
    expect(out).toContain('<p>hi</p>');
    expect(out).toContain('https://example.com');
  });

  it('removes style, class (off code), and data-* attributes', () => {
    const out = sanitizeHtml(
      '<p style="color:red" class="x" data-secret="1">text</p>',
    );
    expect(out).not.toContain('style=');
    expect(out).not.toContain('class=');
    expect(out).not.toContain('data-secret');
    expect(out).toContain('<p>text</p>');
  });

  it('drops link attributes from non-anchor elements', () => {
    const out = sanitizeHtml('<p href="https://example.com" target="_blank">x</p>');
    expect(out).not.toContain('href=');
    expect(out).not.toContain('target=');
  });

  it('removes embedded/unsupported elements', () => {
    const out = sanitizeHtml(
      '<p>ok</p>' +
        '<iframe src="https://evil.example"></iframe>' +
        '<object data="x"></object><embed src="x">' +
        '<img src="x" onerror="alert(1)">' +
        '<svg><a href="javascript:alert(1)"><text>x</text></a></svg>' +
        '<form action="https://evil.example"><input></form>' +
        '<style>p{color:red}</style>',
    );
    expect(out).not.toContain('<iframe');
    expect(out).not.toContain('<object');
    expect(out).not.toContain('<embed');
    expect(out).not.toContain('<img');
    expect(out).not.toContain('<svg');
    expect(out).not.toContain('<form');
    expect(out).not.toContain('<input');
    expect(out).not.toContain('<style');
    expect(out).not.toContain('onerror');
    expect(out).toContain('<p>ok</p>');
  });

  it('unwraps unsupported containers but keeps their text', () => {
    const out = sanitizeHtml('<div><span>keep me</span></div><table><tr><td>cell</td></tr></table>');
    expect(out).not.toContain('<div');
    expect(out).not.toContain('<span');
    expect(out).not.toContain('<table');
    expect(out).toContain('keep me');
    expect(out).toContain('cell');
  });
});

describe('content helpers (unchanged behaviour)', () => {
  it('looksLikeHtml detects markup', () => {
    expect(looksLikeHtml('<p>x</p>')).toBe(true);
    expect(looksLikeHtml('plain text')).toBe(false);
  });

  it('textToHtml escapes markup and wraps lines', () => {
    expect(textToHtml('<script>')).toContain('&lt;script&gt;');
    expect(textToHtml('a\nb')).toBe('<p>a</p><p>b</p>');
  });

  it('toEditorContent passes HTML through and converts plain text', () => {
    expect(toEditorContent('<p>x</p>')).toBe('<p>x</p>');
    expect(toEditorContent('hello')).toBe('<p>hello</p>');
    expect(toEditorContent('')).toBe('');
  });

  it('hasVisibleContent ignores empty paragraphs', () => {
    expect(hasVisibleContent('<p>text</p>')).toBe(true);
    expect(hasVisibleContent('<p></p>')).toBe(false);
    expect(hasVisibleContent('')).toBe(false);
  });
});
