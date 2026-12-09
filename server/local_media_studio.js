import sharp from 'sharp';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

const execFileAsync = promisify(execFile);

const THEMES = {
  luxury_marble: {
    id: 'luxury_marble',
    bg1: '#0c0a14',
    bg2: '#1b1528',
    glow1: 'rgba(245, 215, 142, 0.28)',
    glow2: 'rgba(168, 85, 247, 0.22)',
    accent: '#f5d78e',
    accentDark: '#b8862b',
    accentText: '#120e08',
    textPrimary: '#ffffff',
    textSecondary: '#cbd5e1',
    border: 'rgba(245, 215, 142, 0.42)',
    panelBg: 'rgba(15, 13, 24, 0.84)',
    cardBg: '#fdfbf7',
    tagLabel: 'SIGNATURE LUXURY COLLECTION',
    isLight: false,
  },
  korean_glow: {
    id: 'korean_glow',
    bg1: '#fff1f5',
    bg2: '#f3e8ff',
    glow1: 'rgba(244, 114, 182, 0.26)',
    glow2: 'rgba(192, 132, 252, 0.24)',
    accent: '#be185d',
    accentDark: '#9d174d',
    accentText: '#ffffff',
    textPrimary: '#1f1229',
    textSecondary: '#5b4668',
    border: 'rgba(190, 24, 93, 0.26)',
    panelBg: 'rgba(255, 255, 255, 0.86)',
    cardBg: '#ffffff',
    tagLabel: 'GLASS-SKIN GLOW ESSENTIALS',
    isLight: true,
  },
  flash_offer: {
    id: 'flash_offer',
    bg1: '#16070d',
    bg2: '#2d0c19',
    glow1: 'rgba(251, 146, 60, 0.34)',
    glow2: 'rgba(239, 68, 68, 0.26)',
    accent: '#fb923c',
    accentDark: '#ea580c',
    accentText: '#140702',
    textPrimary: '#ffffff',
    textSecondary: '#fed7aa',
    border: 'rgba(251, 146, 60, 0.48)',
    panelBg: 'rgba(24, 9, 15, 0.86)',
    cardBg: '#ffffff',
    tagLabel: 'HOT DEMAND · LIMITED STOCK',
    isLight: false,
  },
  minimal_editorial: {
    id: 'minimal_editorial',
    bg1: '#f7f3ec',
    bg2: '#e9e1d2',
    glow1: 'rgba(180, 140, 80, 0.16)',
    glow2: 'rgba(255, 255, 255, 0.5)',
    accent: '#18181b',
    accentDark: '#09090b',
    accentText: '#f7f3ec',
    textPrimary: '#18181b',
    textSecondary: '#52525b',
    border: 'rgba(24, 24, 27, 0.24)',
    panelBg: 'rgba(255, 253, 249, 0.90)',
    cardBg: '#ffffff',
    tagLabel: 'CURATED EDITORIAL EDITION',
    isLight: true,
  },
  festive_glam: {
    id: 'festive_glam',
    bg1: '#041d18',
    bg2: '#0b382f',
    glow1: 'rgba(245, 215, 142, 0.30)',
    glow2: 'rgba(16, 185, 129, 0.25)',
    accent: '#f5d78e',
    accentDark: '#ca8a04',
    accentText: '#061a14',
    textPrimary: '#ffffff',
    textSecondary: '#a7f3d0',
    border: 'rgba(245, 215, 142, 0.44)',
    panelBg: 'rgba(5, 29, 24, 0.86)',
    cardBg: '#ffffff',
    tagLabel: 'ROYAL EXCLUSIVE EDITION',
    isLight: false,
  },
};

function escXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapLines(text, maxChars = 28, maxLines = 2) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [''];
  const words = clean.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length <= maxChars) {
      cur = next;
    } else {
      if (cur) lines.push(cur);
      cur = w.length > maxChars ? `${w.slice(0, maxChars - 1)}…` : w;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  // If words remain, add ellipsis on last line
  const joined = lines.join(' ');
  if (joined.length < clean.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = last.length > maxChars - 1 ? `${last.slice(0, maxChars - 2)}…` : `${last}…`;
  }
  return lines;
}

function formatPrice(val) {
  const n = Math.round(Number(val || 0));
  if (!n || n <= 0) return '';
  return `TK ${n.toLocaleString('en-US')}`;
}

function getDimensions(aspectRatio = '4:5') {
  if (aspectRatio === '1:1') return { W: 1080, H: 1080 };
  if (aspectRatio === '9:16') return { W: 1080, H: 1920 };
  return { W: 1080, H: 1350 };
}

function buildSparkleStars(theme, W, H) {
  const color = theme.isLight ? 'rgba(190, 24, 93, 0.28)' : 'rgba(245, 215, 142, 0.52)';
  const pts = [
    [Math.round(W * 0.11), Math.round(H * 0.14), 14],
    [Math.round(W * 0.89), Math.round(H * 0.17), 18],
    [Math.round(W * 0.14), Math.round(H * 0.64), 11],
    [Math.round(W * 0.87), Math.round(H * 0.59), 15],
  ];
  return pts.map(([cx, cy, r]) => {
    const d = `M ${cx} ${cy - r} Q ${cx} ${cy} ${cx + r} ${cy} Q ${cx} ${cy} ${cx} ${cy + r} Q ${cx} ${cy} ${cx - r} ${cy} Q ${cx} ${cy} ${cx} ${cy - r} Z`;
    return `<path d="${d}" fill="${color}" />`;
  }).join('\n');
}

function buildBaseBackdropSvg(theme, W, H) {
  return `
  <defs>
    <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${theme.bg1}" />
      <stop offset="100%" stop-color="${theme.bg2}" />
    </linearGradient>
    <radialGradient id="glowA" cx="18%" cy="14%" r="58%">
      <stop offset="0%" stop-color="${theme.glow1}" />
      <stop offset="100%" stop-color="rgba(0,0,0,0)" />
    </radialGradient>
    <radialGradient id="glowB" cx="84%" cy="76%" r="54%">
      <stop offset="0%" stop-color="${theme.glow2}" />
      <stop offset="100%" stop-color="rgba(0,0,0,0)" />
    </radialGradient>
    <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${theme.accent}" />
      <stop offset="100%" stop-color="${theme.accentDark}" />
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bgGrad)" />
  <rect width="${W}" height="${H}" fill="url(#glowA)" />
  <rect width="${W}" height="${H}" fill="url(#glowB)" />
  <circle cx="${Math.round(W * 0.86)}" cy="${Math.round(H * 0.12)}" r="${Math.round(W * 0.22)}" fill="none" stroke="${theme.border}" stroke-width="1.5" opacity="0.45" />
  <circle cx="${Math.round(W * 0.10)}" cy="${Math.round(H * 0.84)}" r="${Math.round(W * 0.26)}" fill="none" stroke="${theme.border}" stroke-width="1.5" opacity="0.35" />
  ${buildSparkleStars(theme, W, H)}
  <rect x="28" y="28" width="${W - 56}" height="${H - 56}" rx="30" fill="none" stroke="${theme.border}" stroke-width="2" />
  <rect x="38" y="38" width="${W - 76}" height="${H - 76}" rx="24" fill="none" stroke="${theme.border}" stroke-width="1" opacity="0.45" />
  `;
}

async function prepareProductCard(imgBuffer, cardW, cardH, radius = 32, cardBg = '#ffffff') {
  const pad = Math.round(Math.min(cardW, cardH) * 0.055);
  const innerW = Math.max(80, cardW - pad * 2);
  const innerH = Math.max(80, cardH - pad * 2);

  let photoBuf;
  if (imgBuffer && Buffer.isBuffer(imgBuffer) && imgBuffer.length > 100) {
    photoBuf = await sharp(imgBuffer)
      .rotate()
      .resize(innerW, innerH, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer();
  } else {
    // Clean minimalist fallback bottle silhouette if product has no photo yet
    const placeholderSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${innerW}" height="${innerH}">
      <rect width="${innerW}" height="${innerH}" fill="none"/>
      <rect x="${Math.round(innerW * 0.34)}" y="${Math.round(innerH * 0.28)}" width="${Math.round(innerW * 0.32)}" height="${Math.round(innerH * 0.52)}" rx="24" fill="#e2e8f0"/>
      <rect x="${Math.round(innerW * 0.42)}" y="${Math.round(innerH * 0.16)}" width="${Math.round(innerW * 0.16)}" height="${Math.round(innerH * 0.12)}" rx="8" fill="#cbd5e1"/>
    </svg>`);
    photoBuf = await sharp(placeholderSvg).png().toBuffer();
  }

  const cardSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cardW}" height="${cardH}">
    <rect x="0" y="0" width="${cardW}" height="${cardH}" rx="${radius}" fill="${cardBg}" />
  </svg>`);

  const maskSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${cardW}" height="${cardH}">
    <rect x="0" y="0" width="${cardW}" height="${cardH}" rx="${radius}" fill="#ffffff" />
  </svg>`);

  const composed = await sharp(cardSvg)
    .composite([{ input: photoBuf, gravity: 'center' }])
    .png()
    .toBuffer();

  // Clip cleanly to rounded corners
  return sharp(composed)
    .composite([{ input: maskSvg, blend: 'dest-in' }])
    .png()
    .toBuffer();
}

export async function renderLuxuryPoster({
  themeId = 'luxury_marble',
  aspectRatio = '4:5',
  storeName = 'STORE',
  storeDomain = '',
  productName = 'Signature Product',
  price = 0,
  originalPrice = 0,
  category = '',
  refImageBuffer = null,
  brandWatermarkEnabled = true,
  showPriceBadge = true,
  badgeText = '',
}) {
  const theme = THEMES[themeId] || THEMES.luxury_marble;
  const { W, H } = getDimensions(aspectRatio);
  const storeUpper = escXml(String(storeName || 'STORE').toUpperCase());
  const domainClean = escXml(String(storeDomain || '').replace(/^https?:\/\//i, '').toUpperCase());
  const topTag = escXml(badgeText || (category ? `${String(category).toUpperCase()} · ${theme.tagLabel}` : theme.tagLabel)).slice(0, 44);

  const isSquare = aspectRatio === '1:1';
  const isTall = aspectRatio === '9:16';

  const cardW = Math.round(W * 0.78);
  const cardH = isSquare ? Math.round(H * 0.50) : isTall ? Math.round(H * 0.48) : Math.round(H * 0.53);
  const cardX = Math.round((W - cardW) / 2);
  const cardY = isTall ? Math.round(H * 0.17) : Math.round(H * 0.155);

  const productCardBuf = await prepareProductCard(refImageBuffer, cardW, cardH, 34, theme.cardBg);

  const nameLines = wrapLines(productName, 29, 2);
  const priceStr = formatPrice(price);
  const origStr = Number(originalPrice) > Number(price) ? formatPrice(originalPrice) : '';
  const discountPct = Number(originalPrice) > Number(price) && Number(price) > 0
    ? Math.round(((Number(originalPrice) - Number(price)) / Number(originalPrice)) * 100)
    : 0;

  const panelY = cardY + cardH + (isSquare ? 24 : 34);
  const panelH = H - panelY - 58;
  const panelX = 64;
  const panelW = W - 128;

  // Shadow under product card
  const shadowSvg = `
    <rect x="${cardX + 6}" y="${cardY + 14}" width="${cardW}" height="${cardH}" rx="36" fill="rgba(0,0,0,${theme.isLight ? '0.14' : '0.42'})" />
    <rect x="${cardX - 3}" y="${cardY - 3}" width="${cardW + 6}" height="${cardH + 6}" rx="37" fill="none" stroke="${theme.border}" stroke-width="2.5" />
  `;

  const svgBase = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    ${buildBaseBackdropSvg(theme, W, H)}

    <!-- Top Brand Header -->
    <text x="${W / 2}" y="${isTall ? 116 : 96}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="30" font-weight="900" letter-spacing="7" fill="${theme.accent}">${storeUpper}</text>
    <rect x="${W / 2 - 220}" y="${isTall ? 136 : 114}" width="440" height="36" rx="18" fill="${theme.isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'}" stroke="${theme.border}" stroke-width="1" />
    <text x="${W / 2}" y="${isTall ? 160 : 138}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="2.2" fill="${theme.textSecondary}">${topTag}</text>

    ${shadowSvg}

    <!-- Bottom Luxury Glass Info Panel -->
    <rect x="${panelX}" y="${panelY}" width="${panelW}" height="${panelH}" rx="26" fill="${theme.panelBg}" stroke="${theme.border}" stroke-width="1.5" />

    <!-- Product Name -->
    ${nameLines.map((line, i) => `
      <text x="${W / 2}" y="${panelY + (nameLines.length === 1 ? 66 : 52 + i * 44)}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="${nameLines.length === 1 ? 36 : 32}" font-weight="800" fill="${theme.textPrimary}">${escXml(line)}</text>
    `).join('')}

    <!-- Price Pill + Trust Strip -->
    ${showPriceBadge && priceStr ? `
      <rect x="${W / 2 - 170}" y="${panelY + (isSquare ? 118 : 132)}" width="340" height="66" rx="33" fill="url(#accentGrad)" />
      <text x="${W / 2}" y="${panelY + (isSquare ? 161 : 175)}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="33" font-weight="900" letter-spacing="1" fill="${theme.accentText}">${escXml(priceStr)}</text>
      ${origStr ? `<text x="${W / 2 + 235}" y="${panelY + (isSquare ? 158 : 172)}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="22" font-weight="700" text-decoration="line-through" fill="${theme.textSecondary}" opacity="0.75">${escXml(origStr)}</text>` : ''}
    ` : ''}

    <!-- Trust & Delivery Footer Pills -->
    <line x1="${panelX + 36}" y1="${panelY + panelH - 76}" x2="${panelX + panelW - 36}" y2="${panelY + panelH - 76}" stroke="${theme.border}" stroke-width="1" opacity="0.55" />
    <text x="${W / 2}" y="${panelY + panelH - 36}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="1.4" fill="${theme.textSecondary}">100% ORIGINAL  ·  CASH ON DELIVERY  ·  INBOX / COMMENT &quot;PP&quot;</text>

    ${brandWatermarkEnabled && domainClean ? `
      <text x="${W - 58}" y="${H - 12}" text-anchor="end" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="2" fill="${theme.textSecondary}" opacity="0.65">${domainClean}</text>
    ` : ''}
  </svg>`);

  // Overlay floating discount or authentic ribbon on top-right corner of product card
  const ribbonText = discountPct >= 5 ? `SAVE ${discountPct}%` : '100% AUTHENTIC';
  const overlaySvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect x="${cardX + cardW - 210}" y="${cardY + 20}" width="190" height="44" rx="22" fill="url(#accentGrad)" />
    <defs>
      <linearGradient id="accentGrad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${theme.accent}" />
        <stop offset="100%" stop-color="${theme.accentDark}" />
      </linearGradient>
    </defs>
    <rect x="${cardX + cardW - 210}" y="${cardY + 20}" width="190" height="44" rx="22" fill="url(#accentGrad)" />
    <text x="${cardX + cardW - 115}" y="${cardY + 48}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="15" font-weight="900" letter-spacing="1.2" fill="${theme.accentText}">${escXml(ribbonText)}</text>
  </svg>`);

  return sharp(svgBase)
    .composite([
      { input: productCardBuf, left: cardX, top: cardY },
      { input: overlaySvg, left: 0, top: 0 },
    ])
    .jpeg({ quality: 94, mozjpeg: true })
    .toBuffer();
}

export async function renderComboPoster({
  themeId = 'luxury_marble',
  aspectRatio = '4:5',
  storeName = 'STORE',
  storeDomain = '',
  productA = { name: 'Product 1', price: 0 },
  productB = { name: 'Product 2', price: 0 },
  refBufferA = null,
  refBufferB = null,
  comboOfferNote = '',
  brandWatermarkEnabled = true,
}) {
  const theme = THEMES[themeId] || THEMES.luxury_marble;
  const { W, H } = getDimensions(aspectRatio);
  const storeUpper = escXml(String(storeName || 'STORE').toUpperCase());
  const domainClean = escXml(String(storeDomain || '').replace(/^https?:\/\//i, '').toUpperCase());

  const cardW = 452;
  const cardH = aspectRatio === '1:1' ? 470 : 665;
  const gap = 32;
  const startX = Math.round((W - (cardW * 2 + gap)) / 2);
  const cardY = aspectRatio === '1:1' ? 168 : 196;

  const [cardBufA, cardBufB] = await Promise.all([
    prepareProductCard(refBufferA, cardW, cardH, 28, theme.cardBg),
    prepareProductCard(refBufferB, cardW, cardH, 28, theme.cardBg),
  ]);

  const totalVal = Number(productA?.salePrice || productA?.price || 0) + Number(productB?.salePrice || productB?.price || 0);
  const nameA = wrapLines(productA?.name || 'Product 1', 23, 1)[0];
  const nameB = wrapLines(productB?.name || 'Product 2', 23, 1)[0];
  const offerLine = escXml(String(comboOfferNote || 'SPECIAL DUO VALUE · SINGLE DELIVERY CHARGE').slice(0, 48).toUpperCase());

  const panelY = cardY + cardH + 28;
  const panelH = H - panelY - 56;
  const centerX = W / 2;
  const plusY = cardY + Math.round(cardH / 2);

  const svgBase = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    ${buildBaseBackdropSvg(theme, W, H)}
    <text x="${centerX}" y="94" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="28" font-weight="900" letter-spacing="7" fill="${theme.accent}">${storeUpper}</text>
    <rect x="${centerX - 210}" y="114" width="420" height="44" rx="22" fill="url(#accentGrad)" />
    <text x="${centerX}" y="143" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="18" font-weight="900" letter-spacing="2.5" fill="${theme.accentText}">DUO COMBO SUPER OFFER</text>

    <!-- Twin Card Shadows -->
    <rect x="${startX + 4}" y="${cardY + 12}" width="${cardW}" height="${cardH}" rx="30" fill="rgba(0,0,0,0.36)" />
    <rect x="${startX + cardW + gap + 4}" y="${cardY + 12}" width="${cardW}" height="${cardH}" rx="30" fill="rgba(0,0,0,0.36)" />
    <rect x="${startX - 2}" y="${cardY - 2}" width="${cardW + 4}" height="${cardH + 4}" rx="30" fill="none" stroke="${theme.border}" stroke-width="2" />
    <rect x="${startX + cardW + gap - 2}" y="${cardY - 2}" width="${cardW + 4}" height="${cardH + 4}" rx="30" fill="none" stroke="${theme.border}" stroke-width="2" />

    <!-- Bottom Combo Summary Panel -->
    <rect x="64" y="${panelY}" width="${W - 128}" height="${panelH}" rx="26" fill="${theme.panelBg}" stroke="${theme.border}" stroke-width="1.5" />
    <text x="${centerX}" y="${panelY + 56}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="26" font-weight="800" fill="${theme.textPrimary}">${escXml(nameA)}  +  ${escXml(nameB)}</text>
    <text x="${centerX}" y="${panelY + 96}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="17" font-weight="700" letter-spacing="1.4" fill="${theme.accent}">${offerLine}</text>

    ${totalVal > 0 ? `
      <rect x="${centerX - 210}" y="${panelY + 122}" width="420" height="68" rx="34" fill="url(#accentGrad)" />
      <text x="${centerX}" y="${panelY + 167}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="31" font-weight="900" fill="${theme.accentText}">COMBO: ${escXml(formatPrice(totalVal))}</text>
    ` : ''}

    <line x1="104" y1="${panelY + panelH - 72}" x2="${W - 104}" y2="${panelY + panelH - 72}" stroke="${theme.border}" stroke-width="1" opacity="0.5" />
    <text x="${centerX}" y="${panelY + panelH - 34}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="17" font-weight="700" letter-spacing="1.4" fill="${theme.textSecondary}">COMMENT &quot;COMBO&quot; OR INBOX TO ORDER  ·  100% COD</text>
    ${brandWatermarkEnabled && domainClean ? `<text x="${W - 58}" y="${H - 12}" text-anchor="end" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="2" fill="${theme.textSecondary}" opacity="0.65">${domainClean}</text>` : ''}
  </svg>`);

  const plusMedallionSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <defs>
      <linearGradient id="plusG" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${theme.accent}" />
        <stop offset="100%" stop-color="${theme.accentDark}" />
      </linearGradient>
    </defs>
    <circle cx="${centerX}" cy="${plusY}" r="46" fill="rgba(0,0,0,0.45)" />
    <circle cx="${centerX}" cy="${plusY}" r="42" fill="url(#plusG)" stroke="#ffffff" stroke-width="4" />
    <text x="${centerX}" y="${plusY + 18}" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-size="54" font-weight="900" fill="${theme.accentText}">+</text>
  </svg>`);

  return sharp(svgBase)
    .composite([
      { input: cardBufA, left: startX, top: cardY },
      { input: cardBufB, left: startX + cardW + gap, top: cardY },
      { input: plusMedallionSvg, left: 0, top: 0 },
    ])
    .jpeg({ quality: 94, mozjpeg: true })
    .toBuffer();
}

export async function renderReviewCard({
  themeId = 'luxury_marble',
  aspectRatio = '4:5',
  storeName = 'STORE',
  storeDomain = '',
  productName = 'Signature Product',
  price = 0,
  refImageBuffer = null,
  reviewerName = 'Verified Customer',
  reviewText = '100% Original & Amazing Quality! Loved the fast delivery.',
  rating = 5,
  brandWatermarkEnabled = true,
}) {
  const theme = THEMES[themeId] || THEMES.luxury_marble;
  const { W, H } = getDimensions(aspectRatio);
  const storeUpper = escXml(String(storeName || 'STORE').toUpperCase());
  const domainClean = escXml(String(storeDomain || '').replace(/^https?:\/\//i, '').toUpperCase());

  const cardW = 630;
  const cardH = aspectRatio === '1:1' ? 420 : 590;
  const cardX = Math.round((W - cardW) / 2);
  const cardY = 178;
  const productCardBuf = await prepareProductCard(refImageBuffer, cardW, cardH, 32, theme.cardBg);

  const starCount = Math.max(4, Math.min(5, Math.round(Number(rating || 5))));
  const starY = cardY + cardH + 56;
  const starSpacing = 54;
  const starStartX = W / 2 - ((starCount - 1) * starSpacing) / 2;
  const starsSvg = Array.from({ length: starCount }).map((_, i) => {
    const cx = starStartX + i * starSpacing;
    return `<polygon points="${cx},${starY - 22} ${cx + 7},${starY - 7} ${cx + 23},${starY - 5} ${cx + 11},${starY + 6} ${cx + 14},${starY + 22} ${cx},${starY + 14} ${cx - 14},${starY + 22} ${cx - 11},${starY + 6} ${cx - 23},${starY - 5} ${cx - 7},${starY - 7}" fill="#fbbf24" />`;
  }).join('');

  // Keep quote crisp (ASCII or Bengali supported by Noto Sans)
  const cleanQuote = String(reviewText || '100% Original & Amazing Quality!').replace(/\s+/g, ' ').trim();
  const quoteLines = wrapLines(`"${cleanQuote}"`, 44, 3);
  const panelY = starY + 38;
  const panelH = H - panelY - 58;
  const quoteBlockHeight = quoteLines.length * 40;
  const quoteStartY = panelY + Math.max(54, Math.round(((panelH - 135) - quoteBlockHeight) / 2) + 32);

  const svgBase = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    ${buildBaseBackdropSvg(theme, W, H)}
    <text x="${W / 2}" y="94" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="28" font-weight="900" letter-spacing="7" fill="${theme.accent}">${storeUpper}</text>
    <rect x="${W / 2 - 210}" y="114" width="420" height="40" rx="20" fill="${theme.isLight ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.08)'}" stroke="${theme.border}" stroke-width="1" />
    <text x="${W / 2}" y="140" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="15" font-weight="800" letter-spacing="2.2" fill="${theme.accent}">VERIFIED 5-STAR CUSTOMER REVIEW</text>

    <rect x="${cardX + 6}" y="${cardY + 14}" width="${cardW}" height="${cardH}" rx="34" fill="rgba(0,0,0,0.34)" />
    <rect x="${cardX - 3}" y="${cardY - 3}" width="${cardW + 6}" height="${cardH + 6}" rx="35" fill="none" stroke="${theme.border}" stroke-width="2" />

    ${starsSvg}

    <rect x="76" y="${panelY}" width="${W - 152}" height="${panelH}" rx="26" fill="${theme.panelBg}" stroke="${theme.border}" stroke-width="1.5" />
    ${quoteLines.map((line, i) => `
      <text x="${W / 2}" y="${quoteStartY + i * 40}" text-anchor="middle" font-family="Noto Sans Bengali, Noto Sans, DejaVu Sans, Arial, sans-serif" font-size="26" font-weight="700" fill="${theme.textPrimary}">${escXml(line)}</text>
    `).join('')}

    <text x="${W / 2}" y="${panelY + panelH - 102}" text-anchor="middle" font-family="Noto Sans Bengali, Noto Sans, DejaVu Sans, Arial, sans-serif" font-size="20" font-weight="800" fill="${theme.accent}">— ${escXml(reviewerName || 'Verified Buyer')}  (Verified Purchase)</text>
    <line x1="120" y1="${panelY + panelH - 68}" x2="${W - 120}" y2="${panelY + panelH - 68}" stroke="${theme.border}" stroke-width="1" opacity="0.55" />
    <text x="${W / 2}" y="${panelY + panelH - 30}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="18" font-weight="800" fill="${theme.textSecondary}">${escXml(wrapLines(productName, 34, 1)[0])}  ${price > 0 ? `·  ${escXml(formatPrice(price))}` : ''}</text>
    ${brandWatermarkEnabled && domainClean ? `<text x="${W - 58}" y="${H - 12}" text-anchor="end" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="2" fill="${theme.textSecondary}" opacity="0.65">${domainClean}</text>` : ''}
  </svg>`);

  return sharp(svgBase)
    .composite([{ input: productCardBuf, left: cardX, top: cardY }])
    .jpeg({ quality: 94, mozjpeg: true })
    .toBuffer();
}

async function renderReelSlide({ theme, storeName, storeDomain, productName, price, originalPrice, refImgBuf, slideKind }) {
  const W = 720;
  const H = 1280;
  const storeUpper = escXml(String(storeName || 'STORE').toUpperCase());
  const domainClean = escXml(String(storeDomain || '').replace(/^https?:\/\//i, '').toUpperCase());
  const cardW = 560;
  const cardH = slideKind === 'benefits' ? 500 : 600;
  const cardX = Math.round((W - cardW) / 2);
  const cardY = slideKind === 'benefits' ? 195 : 230;
  const productCardBuf = await prepareProductCard(refImgBuf, cardW, cardH, 30, theme.cardBg);
  const nameLines = wrapLines(productName, 24, 2);
  const priceStr = formatPrice(price);
  const origStr = Number(originalPrice) > Number(price) ? formatPrice(originalPrice) : '';

  let bottomBlock = '';
  if (slideKind === 'hero') {
    bottomBlock = `
      <rect x="48" y="875" width="${W - 96}" height="290" rx="26" fill="${theme.panelBg}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="${W / 2}" y="932" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="16" font-weight="800" letter-spacing="3" fill="${theme.accent}">BESTSELLER SPOTLIGHT</text>
      ${nameLines.map((l, i) => `<text x="${W / 2}" y="${992 + i * 44}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="31" font-weight="900" fill="${theme.textPrimary}">${escXml(l)}</text>`).join('')}
      <text x="${W / 2}" y="1126" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="1.8" fill="${theme.textSecondary}">100% AUTHENTIC GUARANTEED</text>
    `;
  } else if (slideKind === 'benefits') {
    const items = [
      '100% ORIGINAL & SEALED PACKAGING',
      'FAST 24-48H HOME DELIVERY',
      'PAY CASH ON DELIVERY NATIONWIDE',
    ];
    bottomBlock = `
      <rect x="48" y="738" width="${W - 96}" height="430" rx="26" fill="${theme.panelBg}" stroke="${theme.border}" stroke-width="1.5" />
      <text x="${W / 2}" y="798" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="22" font-weight="900" letter-spacing="2" fill="${theme.accent}">WHY CUSTOMERS LOVE IT</text>
      ${items.map((txt, idx) => `
        <rect x="82" y="${834 + idx * 96}" width="${W - 164}" height="74" rx="18" fill="${theme.isLight ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.06)'}" stroke="${theme.border}" stroke-width="1" />
        <text x="${W / 2}" y="${879 + idx * 96}" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="19" font-weight="800" fill="${theme.textPrimary}">✓  ${escXml(txt)}</text>
      `).join('')}
    `;
  } else {
    bottomBlock = `
      <rect x="48" y="875" width="${W - 96}" height="310" rx="26" fill="${theme.panelBg}" stroke="${theme.border}" stroke-width="1.8" />
      <text x="${W / 2}" y="932" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="18" font-weight="800" letter-spacing="2.5" fill="${theme.textSecondary}">ORDER TODAY</text>
      ${priceStr ? `
        <rect x="${W / 2 - 175}" y="958" width="350" height="76" rx="38" fill="url(#accentGrad)" />
        <text x="${W / 2}" y="1008" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="36" font-weight="900" fill="${theme.accentText}">${escXml(priceStr)}</text>
      ` : ''}
      ${origStr ? `<text x="${W / 2}" y="1068" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="20" text-decoration="line-through" fill="${theme.textSecondary}" opacity="0.75">${escXml(origStr)}</text>` : ''}
      <text x="${W / 2}" y="1118" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="22" font-weight="900" fill="${theme.accent}">COMMENT &quot;PP&quot; OR INBOX NOW!</text>
      ${domainClean ? `<text x="${W / 2}" y="1158" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="15" font-weight="700" letter-spacing="2" fill="${theme.textSecondary}">${domainClean}</text>` : ''}
    `;
  }

  const svgBase = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    ${buildBaseBackdropSvg(theme, W, H)}
    <text x="${W / 2}" y="112" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="28" font-weight="900" letter-spacing="6" fill="${theme.accent}">${storeUpper}</text>
    <text x="${W / 2}" y="152" text-anchor="middle" font-family="DejaVu Sans, Noto Sans, Arial, sans-serif" font-size="14" font-weight="700" letter-spacing="2.5" fill="${theme.textSecondary}">${escXml(theme.tagLabel)}</text>
    <rect x="${cardX + 6}" y="${cardY + 14}" width="${cardW}" height="${cardH}" rx="32" fill="rgba(0,0,0,0.38)" />
    <rect x="${cardX - 2}" y="${cardY - 2}" width="${cardW + 4}" height="${cardH + 4}" rx="32" fill="none" stroke="${theme.border}" stroke-width="2" />
    ${bottomBlock}
  </svg>`);

  return sharp(svgBase)
    .composite([{ input: productCardBuf, left: cardX, top: cardY }])
    .jpeg({ quality: 92 })
    .toBuffer();
}

export async function renderCinematicReelMp4({
  themeId = 'luxury_marble',
  angleId = 'cinematic_reveal',
  storeName = 'STORE',
  storeDomain = '',
  productName = 'Signature Product',
  price = 0,
  originalPrice = 0,
  refImageBuffers = [],
}) {
  const theme = THEMES[themeId] || THEMES.luxury_marble;
  const workDir = mkdtempSync(join(tmpdir(), 'cs-reel-'));
  try {
    const buf1 = refImageBuffers[0] || null;
    const buf2 = refImageBuffers[1] || buf1;
    const buf3 = refImageBuffers[2] || buf1;

    const [s1, s2, s3] = await Promise.all([
      renderReelSlide({ theme, storeName, storeDomain, productName, price, originalPrice, refImgBuf: buf1, slideKind: 'hero' }),
      renderReelSlide({ theme, storeName, storeDomain, productName, price, originalPrice, refImgBuf: buf2, slideKind: 'benefits' }),
      renderReelSlide({ theme, storeName, storeDomain, productName, price, originalPrice, refImgBuf: buf3, slideKind: 'cta' }),
    ]);

    const p1 = join(workDir, 's1.jpg');
    const p2 = join(workDir, 's2.jpg');
    const p3 = join(workDir, 's3.jpg');
    const outMp4 = join(workDir, 'reel.mp4');
    writeFileSync(p1, s1);
    writeFileSync(p2, s2);
    writeFileSync(p3, s3);

    // 3 distinct Re-Video transition styles so repeat videos feel fresh!
    const transA = angleId === 'dynamic_turntable' ? 'wipeleft' : angleId === 'morning_glow_reel' ? 'smoothup' : 'fade';
    const transB = angleId === 'dynamic_turntable' ? 'slideright' : angleId === 'morning_glow_reel' ? 'circleopen' : 'dissolve';

    // Smooth Ken Burns zoom on each 3.4s slide + xfade transitions (~9.2s final 9:16 HD Reel) + soft luxury ambient harmonic chord
    const filterComplex = [
      `[0:v]scale=800:1422,zoompan=z='min(zoom+0.0014,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=85:s=720x1280:fps=25,format=yuv420p,setpts=PTS-STARTPTS[v0]`,
      `[1:v]scale=800:1422,zoompan=z='1.10-0.0012*on':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=85:s=720x1280:fps=25,format=yuv420p,setpts=PTS-STARTPTS[v1]`,
      `[2:v]scale=800:1422,zoompan=z='min(zoom+0.0014,1.10)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=85:s=720x1280:fps=25,format=yuv420p,setpts=PTS-STARTPTS[v2]`,
      `[v0][v1]xfade=transition=${transA}:duration=0.5:offset=2.9[v01]`,
      `[v01][v2]xfade=transition=${transB}:duration=0.5:offset=5.8[vout]`,
      // Royalty-free warm ambient luxury spa chord pad (Cmaj9 soft shimmer)
      `aevalsrc=0.14*(sin(2*PI*261.63*t)+0.8*sin(2*PI*329.63*t)+0.7*sin(2*PI*392.00*t)+0.5*sin(2*PI*493.88*t)+0.35*sin(2*PI*587.33*t)*(0.6+0.4*sin(2*PI*0.35*t))):s=44100:d=9.2,lowpass=f=1400,afade=t=in:st=0:d=0.9,afade=t=out:st=7.9:d=1.3[aout]`,
    ].join(';');

    await execFileAsync('ffmpeg', [
      '-y',
      '-loop', '1', '-t', '3.5', '-i', p1,
      '-loop', '1', '-t', '3.5', '-i', p2,
      '-loop', '1', '-t', '3.5', '-i', p3,
      '-filter_complex', filterComplex,
      '-map', '[vout]',
      '-map', '[aout]',
      '-c:v', 'libx264',
      '-preset', 'veryfast',
      '-crf', '23',
      '-pix_fmt', 'yuv420p',
      '-c:a', 'aac',
      '-b:a', '128k',
      '-movflags', '+faststart',
      '-t', '9.2',
      outMp4,
    ], { timeout: 60000 });

    if (!existsSync(outMp4)) throw new Error('ffmpeg did not produce reel.mp4');
    return readFileSync(outMp4);
  } finally {
    try { rmSync(workDir, { recursive: true, force: true }); } catch (_) {}
  }
}
