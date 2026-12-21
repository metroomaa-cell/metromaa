const EMAIL_TAGS = new Set([
  'A', 'ABBR', 'B', 'BLOCKQUOTE', 'BR', 'CAPTION', 'CENTER', 'CODE', 'DD', 'DEL', 'DIV', 'DL', 'DT', 'EM',
  'FONT', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HR', 'I', 'IMG', 'INS', 'LI', 'OL', 'P', 'PRE',
  'S', 'SMALL', 'SPAN', 'STRONG', 'SUB', 'SUP', 'TABLE', 'TBODY', 'TD', 'TFOOT', 'TH', 'THEAD',
  'TR', 'U', 'UL'
]);

const DROP_TAGS = new Set([
  'APPLET', 'AUDIO', 'BASE', 'BUTTON', 'CANVAS', 'EMBED', 'FORM', 'FRAME', 'FRAMESET', 'IFRAME',
  'INPUT', 'LINK', 'META', 'OBJECT', 'SCRIPT', 'SELECT', 'SOURCE', 'STYLE', 'SVG', 'TEXTAREA',
  'TITLE', 'VIDEO'
]);

const SAFE_STYLE_PROPERTIES = new Set([
  'background', 'background-color', 'border', 'border-bottom', 'border-collapse', 'border-color',
  'border-left', 'border-radius', 'border-right', 'border-spacing', 'border-style', 'border-top',
  'border-width', 'box-sizing', 'color', 'display', 'float', 'font-family', 'font-size', 'font-style',
  'font-weight', 'height', 'letter-spacing', 'line-height', 'margin', 'margin-bottom', 'margin-left',
  'margin-right', 'margin-top', 'max-height', 'max-width', 'min-height', 'min-width', 'overflow',
  'overflow-wrap', 'padding', 'padding-bottom', 'padding-left', 'padding-right', 'padding-top',
  'table-layout', 'text-align', 'text-decoration', 'text-transform', 'vertical-align', 'white-space',
  'width', 'word-break', 'word-wrap'
]);

function safeUrl(value: string, image = false) {
  try {
    const raw = value.trim();
    if (!raw) return '';
    const url = new URL(raw, window.location.origin);
    const allowed = image ? ['https:', 'http:'] : ['https:', 'http:', 'mailto:', 'tel:'];
    if (!allowed.includes(url.protocol)) return '';
    // Upgrade http:// external images to https:// on HTTPS pages to prevent Mixed Content blocking
    if (
      image &&
      url.protocol === 'http:' &&
      window.location.protocol === 'https:' &&
      !/^(localhost|127\.0\.0\.1|\d+\.\d+\.\d+\.\d+)$/i.test(url.hostname)
    ) {
      url.protocol = 'https:';
    }
    return url.href;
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
    if (!SAFE_STYLE_PROPERTIES.has(property) || !content || /url\s*\(|expression|javascript|vbscript|@import|behavior|[<>]/i.test(content)) return [];
    return [`${property}:${content}`];
  }).join(';');
}

function sanitizeEmailCss(css: string) {
  return String(css || '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/@import[^;]+;?/gi, '')
    .replace(/url\s*\([^)]*\)/gi, 'none')
    .replace(/expression\s*\([^)]*\)/gi, '')
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '')
    .replace(/behavior\s*:[^;]+;?/gi, '')
    .replace(/<\/style/gi, '');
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
            element.setAttribute('loading', 'eager');
          } else element.removeAttribute(name);
        } else if (key === 'style') {
          const style = safeInlineStyle(value);
          if (style) element.setAttribute('style', style);
          else element.removeAttribute(name);
        } else if (!['alt', 'align', 'bgcolor', 'border', 'cellpadding', 'cellspacing', 'class', 'colspan', 'dir', 'height', 'lang', 'role', 'rowspan', 'title', 'valign', 'width'].includes(key)) {
          element.removeAttribute(name);
        }
      });
      visit(element);
    });
  };
  visit(parsed.body);
  return parsed.body.innerHTML;
}

/** Build an isolated, Gmail-grade sandboxed iframe srcDoc with sanitized CSS + HTML. */
export function buildSafeEmailDocument(input: unknown, paperMode: 'light' | 'dark' = 'light') {
  const source = String(input || '');
  if (!source || typeof DOMParser === 'undefined') return '';
  const parsed = new DOMParser().parseFromString(source, 'text/html');
  const styleBlocks = Array.from(parsed.querySelectorAll('style'))
    .map((el) => sanitizeEmailCss(el.textContent || ''))
    .filter(Boolean)
    .join('\n');
  const safeBody = sanitizeEmailHtml(source);
  const darkOverride = paperMode === 'dark'
    ? `
      html, body { background: #171426 !important; color: #e2e8f0 !important; }
      body *, table, td, th, div, p, span, li, h1, h2, h3, h4 {
        background-color: transparent !important;
        color: #e2e8f0 !important;
        border-color: rgba(255,255,255,0.12) !important;
      }
      a { color: #a78bfa !important; }
    `
    : `
      html, body { background: #ffffff; color: #111827; }
      a { color: #4f46e5; }
    `;
  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<base target="_blank" />
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 100%;
    overflow-x: auto;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
    font-size: 14.5px;
    line-height: 1.65;
    -webkit-font-smoothing: antialiased;
  }
  body { padding: 18px 20px; }
  img { max-width: 100%; height: auto; }
  table { border-collapse: collapse; }
  ${styleBlocks}
  ${darkOverride}
</style>
</head>
<body>${safeBody}</body>
</html>`;
}

export function cleanEmailSnippet(snippet?: string, bodyText?: string) {
  const raw = String(snippet || bodyText || '');
  const cleaned = raw
    .replace(/\bImage\s*\[https?:\/\/[^\]]+\]/gi, ' ')
    .replace(/\[https?:\/\/[^\]]+\]/gi, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || raw.replace(/\s+/g, ' ').trim();
}

export function escapeEmailHtml(input: unknown) {
  return String(input || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
