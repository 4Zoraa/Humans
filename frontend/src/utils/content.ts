import DOMPurify, { type Config as DOMPurifyConfig } from 'dompurify';

/** True when content contains HTML tags (TipTap output) rather than plain text. */
export function looksLikeHtml(content: string): boolean {
  return /<[a-z][^>]*>/i.test(content);
}

/** Escapes plain text and wraps each line in a paragraph for the rich-text editor. */
export function textToHtml(text: string): string {
  const escaped = text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return escaped
    .split(/\r?\n/)
    .map((line) => `<p>${line.trim() ? line : '<br>'}</p>`)
    .join('');
}

/**
 * Render-time sanitization allowlist matching the editor actually shipped:
 * TipTap StarterKit (paragraphs, headings, bold/italic/strike/underline,
 * code/code-blocks, lists, blockquotes, hard breaks, horizontal rules, and
 * links) plus the Placeholder extension (no HTML). Tag/attribute lists are
 * exhaustive whitelists: anything else (scripts, styles, SVG/MathML,
 * embedded frames/images, event handlers, arbitrary CSS) is stripped.
 * Sanitization happens only when rendering (see DocumentContent); stored
 * document content is never rewritten.
 */
const ALLOWED_TAGS = [
  'a',
  'b',
  'blockquote',
  'br',
  'code',
  'em',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'hr',
  'i',
  'li',
  'ol',
  'p',
  'pre',
  's',
  'strong',
  'u',
  'ul',
];

/** Link attributes plus `class` (kept only as a code-block language marker, enforced below). */
const ALLOWED_ATTR = ['href', 'rel', 'target', 'title', 'class'];

/**
 * Only http(s)/mailto/tel, fragments, query strings, root-relative, and
 * scheme-less relative URLs survive. `javascript:`, `data:`, `vbscript:`,
 * and protocol-relative `//host` URLs are rejected by failing this match
 * (DOMPurify then drops the attribute).
 */
const SAFE_URI_REGEXP =
  /^(?!\s*\/\/)(?:https?:\/\/[^\s"'<>]*|mailto:[^\s"'<>]+|tel:[^\s"'<>]+|#[^\s"'<>]*|\/[^\s"'<>]*|\?[^\s"'<>]*|[^\s"'<>:]+(?:[?#][^\s"'<>]*)?)$/i;

export const contentSanitizeConfig: DOMPurifyConfig = {
  ALLOWED_TAGS,
  ALLOWED_ATTR,
  ALLOWED_URI_REGEXP: SAFE_URI_REGEXP,
  ALLOW_DATA_ATTR: false,
  FORBID_TAGS: [
    'applet',
    'base',
    'button',
    'embed',
    'form',
    'frame',
    'frameset',
    'iframe',
    'input',
    'link',
    'math',
    'meta',
    'noscript',
    'object',
    'script',
    'select',
    'style',
    'svg',
    'template',
    'textarea',
    'title',
  ],
  FORBID_ATTR: ['style', 'formaction', 'poster', 'xlink:href'],
};

let linkHookRegistered = false;

/**
 * Restricts link attributes to `<a>`, keeps `class` only as a code-block
 * `language-*` marker, allows only `_blank`/`_self` targets, and forces
 * `rel="noopener noreferrer"` hardening on new-tab links.
 */
function registerLinkHook(): void {
  if (linkHookRegistered) return;
  linkHookRegistered = true;
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    const element = node as Element;
    const tag = element.tagName?.toLowerCase();
    if (tag !== 'a') {
      for (const attr of ['href', 'rel', 'target', 'title']) {
        element.removeAttribute(attr);
      }
    }
    if (element.hasAttribute('class')) {
      if (tag === 'code') {
        const languages = (element.getAttribute('class') ?? '')
          .split(/\s+/)
          .filter((token) => /^language-[a-z0-9_-]+$/i.test(token));
        if (languages.length > 0) {
          element.setAttribute('class', languages.join(' '));
        } else {
          element.removeAttribute('class');
        }
      } else {
        element.removeAttribute('class');
      }
    }
    if (tag === 'a') {
      const target = element.getAttribute('target');
      if (target !== null && target !== '_blank' && target !== '_self') {
        element.removeAttribute('target');
      } else if (target === '_blank') {
        const relTokens = new Set(
          (element.getAttribute('rel') ?? '').split(/\s+/).filter(Boolean),
        );
        relTokens.add('noopener');
        relTokens.add('noreferrer');
        element.setAttribute('rel', [...relTokens].join(' '));
      }
    }
  });
}

/**
 * Strips unsafe markup so HTML content can be rendered with
 * dangerouslySetInnerHTML. Applied at the rendering boundary only;
 * persisted content is left untouched.
 */
export function sanitizeHtml(html: string): string {
  registerLinkHook();
  return DOMPurify.sanitize(html, contentSanitizeConfig);
}

/** Initial editor content: HTML passes through, legacy plain text is converted. */
export function toEditorContent(value: string): string {
  if (!value.trim()) return '';
  return looksLikeHtml(value) ? value : textToHtml(value);
}

/** True when content contains visible material (not just empty paragraphs). */
export function hasVisibleContent(content: string): boolean {
  if (!content) return false;
  const text = content
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .trim();
  if (text.length > 0) return true;
  return /<img|<hr|<br\s*\/?/i.test(content);
}
