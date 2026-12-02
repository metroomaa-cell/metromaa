import { createContext, useContext, useEffect, useRef, useState, startTransition, type ReactNode } from 'react';
import type { Product } from './api';
import { ecAdd } from './analytics';

export type CartLine = {
  id: string;
  name: string;
  price: number;
  image: string;
  qty: number;
  variantId?: string;
  size?: string;
  color?: string;
  isDigital?: boolean;
  digitalFileUrl?: string;
  digitalInstructions?: string;
};
type CartCtx = {
  lines: CartLine[]; count: number; total: number; open: boolean; toast: string;
  setOpen: (o: boolean) => void;
  add: (p: Product & { size?: string; color?: string; variantId?: string }, qty?: number) => void;
  setQty: (id: string, qty: number) => void;
  remove: (id: string) => void;
  clear: () => void;
};
const Ctx = createContext<CartCtx | null>(null);
export const useCart = () => useContext(Ctx)!;

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(() => {
    try { return JSON.parse(localStorage.getItem('dot_cart') || '[]'); } catch { return []; }
  });
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState('');
  const tRef = useRef<any>(null);
  useEffect(() => { localStorage.setItem('dot_cart', JSON.stringify(lines)); }, [lines]);
  const showToast = (m: string) => { setToast(m); clearTimeout(tRef.current); tRef.current = setTimeout(() => setToast(''), 2200); };

  const add = (p: Product & { size?: string; color?: string; variantId?: string }, qty = 1) => {
    const lineKey = p.variantId
      ? `${p.id}-${p.variantId}`
      : `${p.id}${p.size ? `-${p.size}` : ''}${p.color ? `-${p.color}` : ''}`;
    setLines((ls) => {
      const e = ls.find((l) => l.id === lineKey);
      if (e) return ls.map((l) => (l.id === lineKey ? { ...l, qty: Math.min(20, l.qty + qty) } : l));
      return [...ls, {
        id: lineKey,
        name: p.name,
        price: p.price,
        image: p.image,
        qty,
        variantId: p.variantId,
        size: p.size,
        color: p.color,
        isDigital: p.isDigital,
        digitalFileUrl: p.digitalFileUrl,
        digitalInstructions: p.digitalInstructions,
      }];
    });
    showToast('added to bag');
    ecAdd({ id: p.id, name: p.name, price: p.price }, qty);
  };
  const setQty = (id: string, qty: number) =>
    setLines((ls) => (qty <= 0 ? ls.filter((l) => l.id !== id) : ls.map((l) => (l.id === id ? { ...l, qty: Math.min(20, qty) } : l))));
  const remove = (id: string) => setLines((ls) => ls.filter((l) => l.id !== id));
  const clear = () => setLines([]);
  const count = lines.reduce((s, l) => s + l.qty, 0);
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);

  return <Ctx.Provider value={{ lines, count, total, open, toast, setOpen, add, setQty, remove, clear }}>{children}</Ctx.Provider>;
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute());
  useEffect(() => {
    const h = () => {
      startTransition(() => setRoute(parseRoute()));
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };
    addEventListener('hashchange', h);
    addEventListener('popstate', h);
    return () => {
      removeEventListener('hashchange', h);
      removeEventListener('popstate', h);
    };
  }, []);
  return route;
}
function parseRoute() {
  const normalize = (part: string) => {
    const p = (part || '').toLowerCase();
    if (p === 'wp-admin' || p === 'admin' || p === 'admin.html') return 'admin';
    if (p === 'products' || p === 'item' || p === 'items') return 'product';
    if (p === 'collections' || p === 'collection' || p === 'category' || p === 'categories') return 'shop';
    return p;
  };

  // 1. Clean up Facebook In-App Browser / OAuth hash artifact (#_=_ or empty hash)
  if (location.hash === '#_=_' || location.hash === '#_' || location.hash === '#') {
    try {
      window.history.replaceState(null, '', location.pathname + location.search);
    } catch {}
  }

  // 2. Parse FIRST from pathname: e.g. /product/item, /shop/category, /page/slug, /checkout, /track, /wp-admin
  const pathParts = location.pathname.split('/').filter(Boolean);
  if (pathParts.length > 0) {
    const rawFirst = pathParts[0].toLowerCase();
    const n = normalize(rawFirst);
    if ((rawFirst === 'shop' || rawFirst === 'category') && pathParts.length > 1) {
      try {
        const canonicalCatUrl = '/categories/' + pathParts.slice(1).join('/') + location.search;
        window.history.replaceState(null, '', canonicalCatUrl);
      } catch {}
    }
    return { name: n, param: pathParts.slice(1).join('/') };
  }

  // 3. Fallback: Only if pathname is "/" and hash actually starts with a route like "#/product/..."
  if (location.hash && location.hash.length > 1) {
    const raw = location.hash.replace(/^#[!/]*\/?/, '');
    const parts = raw.split('/').filter(Boolean);
    if (parts.length > 0 && parts[0] !== '_=_') {
      const n = normalize(parts[0]);
      const param = parts.slice(1).join('/');
      const targetSlug = n === 'admin' ? 'wp-admin' : parts[0];
      const newPath = '/' + [targetSlug, ...parts.slice(1)].join('/') + location.search;
      try {
        window.history.replaceState(null, '', newPath);
      } catch {}
      return { name: n, param };
    }
  }

  return { name: 'home', param: '' };
}

export const go = (path: string) => {
  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  const clean = path.replace(/^[#/]+/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts[0] === 'admin') {
    parts[0] = 'wp-admin';
  }
  if ((parts[0] === 'shop' || parts[0] === 'category') && parts.length > 1) {
    parts[0] = 'categories';
  }
  const target = parts.length > 0 ? '/' + parts.join('/') : '/';

  const currentPath = (location.pathname || '').toLowerCase();
  const targetPath = target.toLowerCase();

  const isCurrentAdmin = currentPath.includes('/wp-admin') || currentPath.includes('/admin') || currentPath.includes('/staff') || (location.hash || '').includes('admin');
  const isTargetAdmin = targetPath.includes('/wp-admin') || targetPath.includes('/admin') || targetPath.includes('/staff');

  const isCurrentLanding = currentPath.includes('/page/') || currentPath.includes('/page');
  const isTargetLanding = targetPath.includes('/page/') || targetPath.includes('/page');

  const getLandingSlug = (p: string) => {
    const cleanP = p.split('?')[0].replace(/^\/+|\/+$/g, '');
    const segs = cleanP.split('/');
    if ((segs[0] === 'page' || segs[0] === 'l') && segs[1]) return segs[1].toLowerCase();
    return '';
  };
  const curLandSlug = getLandingSlug(currentPath);
  const tarLandSlug = getLandingSlug(targetPath);
  const isTargetThankYou = targetPath.includes('/thankyou');
  const isSameLandingFunnel = isCurrentLanding && isTargetLanding && curLandSlug && (curLandSlug === tarLandSlug || isTargetThankYou);

  // Hard reload across security & tracking boundaries: Admin <-> Storefront <-> Different Landing Page
  // When moving inside the SAME landing funnel (/page/slug -> /page/slug/thankyou), keep the live pixel session intact!
  if (isCurrentAdmin !== isTargetAdmin || (!isSameLandingFunnel && (isCurrentLanding || isTargetLanding))) {
    window.location.href = target;
    return;
  }

  if (location.pathname !== target || location.hash) {
    window.history.pushState(null, '', target);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }
};

export function useAge() {
  // age gate disabled per store owner — categories open directly
  return { ok: true, confirm: () => {} };
}
