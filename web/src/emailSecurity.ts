const EMAIL_TAGS = new Set([
  'A', 'ABBR', 'B', 'BLOCKQUOTE', 'BR', 'CAPTION', 'CODE', 'DD', 'DEL', 'DIV', 'DL', 'DT', 'EM',
  'FONT', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'I', 'IMG', 'INS', 'LI', 'OL', 'P', 'PRE',
  'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD',
  'TR', 'U', 'UL'
]);

const DROP_TAGS = new Set([
  'APPLET', 'AUDIO', 'BASE', 'BUTTON', 'CANVAS', 'EMBED', 'FORM', 'FRAME', 'FRAMESET', 'IFRAME',
  'INPUT', 'LINK', 'META', 'OBJECT', 'SCRIPT', 'SELECT', 'SOURCE', 'STYLE', 'SVG', 'TEXTAREA',
  'VIDEO'
]);

const SAFE_STYLE_PROPERTIES = new Set([
  'background-color', 'border', 'border-bottom', 'border-collapse', 'border-color', 'border-radius',
  'border-style', 'border-top', 'border-width', 'color', 'font-family', 'font-size', 'font-style',
  'font-weight', 'line-height', 'margin', 'margin-bottom', 'margin-left', 'margin-right', 'margin-top',
  'max-width', 'padding', 'padding-bottom', 'padding-left', 'padding-right', 'padding-top', 'text-align',
  'text-decoration', 'vertical-align', 'white-space', 'width'
]);

function safeUrl(value: string, image = false) {
  try {
    const url = new URL(value.trim(), window.location.origin);
    const allowed = image ? ['https:', 'http:'] : ['https:', 'http:', 'mailto:', 'tel:'];
    return allowed.includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

function safeInlineStyle(value: string) {
  return value.split(';').flatMap((declaration) => {
    const colon = declaration.indexOf(':');
    if (colon < 1) return [];
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const content = declaration.slice(colon + 1).trim();
    if (!SAFE_STYLE_PROPERTIES.has(property) || !content || /url\s*\(|expression|javascript|vbscript|@import|[<>]/i.test(content)) return [];
    return [`${property}:${content}`];
  }).join(';');
}

/** Render untrusted inbound email markup using a small, explicit HTML/CSS allowlist. */
export function sanitizeEmailHtml(input: unknown) {
  const source = String(input || '');
  if (!source || typeof DOMParser === 'undefined') return '';
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  const visit = (parent: ParentNode) => {
    Array.from(parent.childNodes).forEach((node) => {
      if (node.nodeType !== Node.ELEMENT_NODE) {
        if (node.nodeType !== Node.TEXT_NODE) node.remove();
        return;
      }
      const element = node as HTMLElement;
      if (DROP_TAGS.has(element.tagName)) {
        element.remove();
        return;
      }
      if (!EMAIL_TAGS.has(element.tagName)) {
        visit(element);
        element.replaceWith(...Array.from(element.childNodes));
        return;
      }

      Array.from(element.attributes).forEach(({ name, value }) => {
        const key = name.toLowerCase();
        if (key.startsWith('on') || ['srcdoc', 'formaction', 'action', 'srcset', 'xlink:href'].includes(key)) {
          element.removeAttribute(name);
        } else if (key === 'href' && element.tagName === 'A') {
          const href = safeUrl(value);
          if (href) {
            element.setAttribute('href', href);
            element.setAttribute('target', '_blank');
            element.setAttribute('rel', 'noopener noreferrer nofollow');
          } else element.removeAttribute(name);
        } else if (key === 'src' && element.tagName === 'IMG') {
          const src = safeUrl(value, true);
          if (src) {
            element.setAttribute('src', src);
            element.setAttribute('referrerpolicy', 'no-referrer');
            element.setAttribute('loading', 'lazy');
          } else element.removeAttribute(name);
        } else if (key === 'style') {
          const style = safeInlineStyle(value);
          if (style) element.setAttribute('style', style);
          else element.removeAttribute(name);
        } else if (!['alt', 'align', 'border', 'cellpadding', 'cellspacing', 'colspan', 'dir', 'height', 'lang', 'rowspan', 'title', 'width'].includes(key)) {
          element.removeAttribute(name);
        }
      });
      visit(element);
    });
  };
  visit(parsed.body);
  return parsed.body.innerHTML;
}

export function escapeEmailHtml(input: unknown) {
  return String(input || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
