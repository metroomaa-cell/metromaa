import { useEffect, useState, useRef, lazy, Suspense } from 'react';
import { CartProvider, useCart, useRoute, go } from './cart';
import { WishlistProvider, useWishlist, WishlistDrawer } from './wishlist';
import { taka, getSettings, isSkincareSite, getCategories, isWellnessOrExcludedCategory, getCachedSettings, getCachedCategories } from './api';
import { initGTM, initFB, dl, trackEngagement, initInteractionTracking } from './analytics';
import { Home, Shop, ProductPage, Checkout, Confirm, Track, SearchOverlay, InfoPage } from './pages';
import { CustomerProvider, useCustomer, CustomerHeaderIcon, CustomerAccountPage } from './CustomerAccount';
import { WhatsAppIcon } from './icons';
import { RenderFooter } from './FooterTemplates';
import { setStoreLanguage, setStoreCopyOverrides, tr, useStoreLanguage } from './language';
import { NotificationWidgets } from './NotificationWidgets';
import { getTrafficAttribution } from './attribution';
import { LiveAiCallClient } from './liveAiCall';
const Admin = lazy(() => import('./admin').then((m) => ({ default: m.Admin })));
const LoveLockLanding = lazy(() => import('./LoveLockLanding').then((m) => ({ default: m.LoveLockLanding })));
const LandingThankYou = lazy(() => import('./LandingThankYou').then((m) => ({ default: m.LandingThankYou })));
const PublicReviewPage = lazy(() => import('./PublicReviewPage'));

function getSiteBrandDefaults() {
  const h = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
  if (h.includes('secrate')) return { name: 'SECRATE', logo: '/uploads/logo_secrate_rich.webp', isMetrroma: false };
  if (h.includes('metrroma') || h.includes('metromaa')) return { name: 'METRROMA', logo: '/logo_metrroma.png', isMetrroma: true };
  return { name: 'TimeBoost', logo: '/uploads/logo_timeboost.svg', isMetrroma: false };
}

function resolveBrandName(storeName?: string | null) {
  const def = getSiteBrandDefaults();
  if (!storeName || storeName === 'dot.' || storeName === 'Dot Store') return def.name;
  if (storeName === 'METRROMA' && !def.isMetrroma) return def.name;
  if (def.name === 'SECRATE' && storeName.toLowerCase().includes('time')) return def.name;
  if (def.name === 'TimeBoost' && storeName.toLowerCase().includes('secrate')) return def.name;
  if (def.isMetrroma && !storeName.toLowerCase().includes('metr')) return def.name;
  return storeName;
}

function resolveBrandLogo(logo?: string | null) {
  if (logo && typeof logo === 'string' && logo.trim()) return logo.trim();
  return getSiteBrandDefaults().logo;
}

function StoreLoading({ admin = false }: { admin?: boolean }) {
  const baseBrand = getSiteBrandDefaults().name;
  const brand = admin ? `${baseBrand} ADMIN` : baseBrand;
  return (
    <div className="store-loading" role="status" aria-live="polite">
      <div className="store-loading-card">
        <div className="store-loading-brand">{brand}</div>
        <p>{admin ? 'Preparing your dashboard…' : 'Your experience is getting ready…'}</p>
        <div className="store-loading-track"><span /></div>
        <span className="store-loading-note">A moment, please</span>
      </div>
    </div>
  );
}

function Effects() {
  const route = useRoute();
  const isLocalPreview = import.meta.env.DEV;
  const isAdmin = route.name === 'admin' || (typeof window !== 'undefined' && (/(\/|^)(admin|wp-admin|staff)(\/|$)/i.test(window.location.pathname) || window.location.hash.includes('admin') || window.location.hash.includes('staff')));

  useEffect(() => {
    getTrafficAttribution();
    if (!isAdmin && !isLocalPreview) {
      initInteractionTracking();
    }
    getSettings().then((s) => {
      setStoreCopyOverrides(s.siteContent?.textOverrides);
      if (!isAdmin && !isLocalPreview) {
        const curPath = (typeof window !== 'undefined' ? window.location.pathname : '').toLowerCase();
        const isLandingPage = route.name === 'page' || curPath.startsWith('/page/') || curPath.startsWith('/page') || curPath.startsWith('/l/');
        const lt = (window as any)?.__LANDING_TRACKING__;
        const landingHasCustom = isLandingPage && (lt?.hasCustomTracking || lt?.fbPixelId || lt?.gtmId);
        if (!isLandingPage && !landingHasCustom) {
          if (s.gtmId) initGTM(s.gtmId);
          if (s.fbPixelId) initFB(s.fbPixelId);
        }
      }
      if (s.favicon) {
        let link: HTMLLinkElement | null = document.querySelector("link[rel*='icon']");
        if (!link) {
          link = document.createElement('link');
          link.rel = 'icon';
          document.head.appendChild(link);
        }
        link.href = s.favicon;
      } else {
        document.querySelectorAll("link[rel*='icon'], link[rel='apple-touch-icon']").forEach((el) => el.remove());
        const blank = document.createElement('link');
        blank.rel = 'icon';
        blank.href = 'data:,';
        document.head.appendChild(blank);
      }
    }).catch(() => {});
  }, [isAdmin, isLocalPreview]);
  useEffect(() => {
    if (isAdmin || isLocalPreview) return;
    const p = '/' + (route.name === 'home' ? '' : route.name) + (route.param ? '/' + route.param : '');
    const q = new URLSearchParams(location.search);
    dl({
      event: 'page_view',
      page_location: location.href,
      page_path: p || '/',
      page_title: document.title,
      campaign_source: q.get('utm_source') || (q.get('fbclid') ? 'facebook' : undefined),
      campaign_medium: q.get('utm_medium') || (q.get('fbclid') ? 'paid' : undefined),
      campaign_name: q.get('utm_campaign') || undefined,
    });
  }, [route.name, route.param, isAdmin, isLocalPreview]);
  useEffect(() => {
    if (isAdmin || isLocalPreview) return;
    const p = '/' + (route.name === 'home' ? '' : route.name) + (route.param ? '/' + route.param : '');
    trackEngagement(p || '/');
  }, [route.name, route.param, isAdmin, isLocalPreview]);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
  }, [route.name, route.param]);
  useEffect(() => {
    let active = true;
    const isSkin = isSkincareSite();
    const defaultBrand = getSiteBrandDefaults().name;

    const setMetaName = (name: string, val: string) => {
      let m = document.head.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!m) {
        m = document.createElement('meta');
        m.setAttribute('name', name);
        document.head.appendChild(m);
      }
      m.setAttribute('content', val);
    };
    const setCanonical = (href: string) => {
      let c = document.head.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
      if (!c) {
        c = document.createElement('link');
        c.setAttribute('rel', 'canonical');
        document.head.appendChild(c);
      }
      c.setAttribute('href', href);
    };

    const isNoIndexRoute =
      ['admin', 'checkout', 'confirm', 'track', 'account'].includes(route.name) ||
      (route.name === 'shop' && isWellnessOrExcludedCategory(route.param));

    if (route.name !== 'product') {
      if (isNoIndexRoute) {
        setMetaName('robots', 'noindex, nofollow, noarchive, nosnippet, noimageindex');
        setMetaName('googlebot', 'noindex, nofollow, noarchive, nosnippet, noimageindex');
      } else {
        setMetaName('robots', 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');
        setMetaName('googlebot', 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1');
      }
    }

    getSettings().then((s) => {
      const brand = resolveBrandName(s.storeName);
      const customSiteTitle = (s.siteTitle || s.metaTitle || '').trim();
      const defaultHomeTitle = isSkin
        ? `${brand} — For your personal world.`
        : `${brand} | Embrace the metro lifestyle`;
      const homeTitle = customSiteTitle || defaultHomeTitle;

      const t: any = isSkin
        ? {
            home: homeTitle,
            shop: `Shop Skincare, Makeup, Hair Care & Personal Care in Bangladesh | ${brand}`,
            track: `Track Your Order — ${brand}`,
            checkout: `Checkout (Cash on Delivery) — ${brand}`,
            confirm: `Order Placed Successfully — ${brand}`,
            info: brand,
            admin: `Admin Dashboard — ${brand}`,
          }
        : {
            home: homeTitle,
            shop: `All Collections — ${brand}`,
            track: `Track Your Order — ${brand}`,
            checkout: `Checkout (Cash on Delivery) — ${brand}`,
            confirm: `Order Placed Successfully — ${brand}`,
            info: brand,
            admin: `Admin Dashboard — ${brand}`,
          };
      if (route.name === 'shop' && route.param) {
        getCategories().then((categories) => {
          if (!active) return;
          const category = categories.find((item) => item.slug === route.param);
          if (isWellnessOrExcludedCategory(route.param) || category?.noIndex || category?.seoExclude || category?.adult) {
            document.title = brand;
            setMetaName('robots', 'noindex, nofollow, noarchive, nosnippet, noimageindex');
            setMetaName('googlebot', 'noindex, nofollow, noarchive, nosnippet, noimageindex');
            setMetaName('description', brand);
            setMetaName('keywords', '');
          } else {
            document.title = category?.seoTitle || `Shop ${category?.name || 'Skincare'} Online in Bangladesh | ${brand}`;
            setMetaName('description', category?.seoDesc || `Browse ${category?.name || 'Skincare'} products in Bangladesh at ${brand}. Cash on Delivery across Bangladesh.`);
            setMetaName('keywords', category?.seoKeywords || `${(category?.name || 'skincare').toLowerCase()} bangladesh, ${(category?.name || 'skincare').toLowerCase()} price in bd, ${brand.toLowerCase()}`);
            setCanonical(`${window.location.origin}/categories/${route.param}`);
          }
        }).catch(() => {
          if (active) document.title = `${isSkin ? 'Shop Skincare' : 'Collection'} — ${brand}`;
        });
      } else if (route.name !== 'product') {
        document.title = t[route.name] || brand;
        if (!isNoIndexRoute) {
          setCanonical(`${window.location.origin}${route.name === 'home' ? '/' : '/' + route.name}`);
        }
      }
    }).catch(() => {
      if (route.name === 'shop' && route.param) {
        if (active) document.title = `${isSkin ? 'Shop Skincare' : 'Collection'} — ${defaultBrand}`;
      } else if (route.name !== 'product') {
        document.title = `${defaultBrand} — For your personal world.`;
      }
    });

    if (route.name !== 'product' && !(route.name === 'shop' && route.param)) {
      setMetaName(
        'description',
        isSkin
          ? 'Skincare, beauty and self-care products from a range of brands, delivered across Bangladesh with cash on delivery.'
          : 'Watches, sunglasses, and gift collections delivered across Bangladesh with cash on delivery.'
      );
      setMetaName(
        'keywords',
        isSkin
          ? 'skincare bangladesh, beauty products bd, self-care products, secrate bangladesh'
          : 'skincare bangladesh, beauty products bd, self-care products, secrate bangladesh'
      );
    }
    return () => { active = false; };
  }, [route.name, route.param]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }),
      { threshold: 0.12 }
    );
    document.querySelectorAll('.reveal:not(.in)').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [route.name, route.param]);

  useEffect(() => {
    const nav = document.querySelector('.navbar');
    const h = () => nav?.classList.toggle('solid', scrollY > 40);
    addEventListener('scroll', h); h();
    return () => removeEventListener('scroll', h);
  }, []);

  // Preserve storefront scroll position across page refreshes
  useEffect(() => {
    if (isAdmin) return;
    const key = 'store_scroll_' + window.location.pathname + window.location.search;
    try {
      const savedY = parseInt(sessionStorage.getItem(key) || '0', 10);
      if (savedY > 0) {
        const t1 = setTimeout(() => window.scrollTo(0, savedY), 120);
        const t2 = setTimeout(() => window.scrollTo(0, savedY), 450);
        var clearTimers = () => { clearTimeout(t1); clearTimeout(t2); };
      }
    } catch {}
    let timer: any = null;
    const onScroll = () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        try { sessionStorage.setItem(key, String(Math.round(window.scrollY))); } catch {}
      }, 200);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (timer) clearTimeout(timer);
      if (typeof clearTimers === 'function') clearTimers();
    };
  }, [route.name, route.param, isAdmin]);

  return null;
}

function AnnouncementBar() {
  const language = useStoreLanguage();
  const isSkin = isSkincareSite();
  const [announce, setAnnounce] = useState(() => {
    const s = getCachedSettings();
    if (s?.announce && s.announce.trim()) {
      return s.announce.trim().replace(/100%\s+AUTHENTIC[^·]*/gi, isSkin ? 'PRODUCT DETAILS AVAILABLE' : 'CURATED LIFESTYLE & GIFTS');
    }
    return isSkin
      ? '✨ Skincare & Self-Care · Cash on Delivery Nationwide · Product Details Available'
      : '✨ Carefully Curated Watches, Sunglasses & Gifts · Cash on Delivery Nationwide';
  });
  useEffect(() => {
    getSettings().then((s) => {
      if (s.announce && s.announce.trim()) {
        setAnnounce(s.announce.trim().replace(/100%\s+AUTHENTIC[^·]*/gi, isSkin ? 'PRODUCT DETAILS AVAILABLE' : 'CURATED LIFESTYLE & GIFTS'));
      } else {
        const threshold = s.freeShipThreshold ? taka(s.freeShipThreshold) : '৳2,500';
        setAnnounce(
          isSkin
            ? `✨ Skincare & Self-Care · Cash on Delivery Nationwide · Free Shipping Over ${threshold}`
            : `✨ Carefully Curated Watches, Sunglasses & Gifts · Cash on Delivery Nationwide · Free Delivery Over ${threshold}`
        );
      }
    }).catch(() => {
      setAnnounce(
        isSkin
          ? '✨ Skincare & Self-Care · Cash on Delivery Nationwide · Product Details Available'
          : '✨ Carefully Curated Watches, Sunglasses & Gifts · Cash on Delivery Nationwide'
      );
    });
  }, [isSkin]);
  if (!announce) return null;
  return (
    <div className="tabaya-announcement">
      <div className="wrap">
        <span>{tr(announce, language)}</span>
      </div>
    </div>
  );
}

function Header({ onSearch }: { onSearch: () => void }) {
  const language = useStoreLanguage();
  const { count, setOpen } = useCart();
  const { count: wishlistCount, setOpen: setWishlistOpen } = useWishlist();
  const { customer, openAuth } = useCustomer();
  const [menu, setMenu] = useState(false);
  const isSkin = isSkincareSite();
  const [heroStyle, setHeroStyle] = useState<'royalman' | 'tabaya'>(() => (getCachedSettings()?.appearance?.heroStyle === 'tabaya' ? 'tabaya' : 'royalman'));

  const [storeName, setStoreName] = useState(() => resolveBrandName(getCachedSettings()?.storeName));
  const [logo, setLogo] = useState(() => resolveBrandLogo(getCachedSettings()?.logo));
  const [cats, setCats] = useState<{ slug: string; name: string; parentSlug?: string }[]>(() => getCachedCategories());
  const [expandedMobileCat, setExpandedMobileCat] = useState<string | null>(null);
  const [hoveredMainCat, setHoveredMainCat] = useState<string | null>(null);
  const route = useRoute();
  const nav = (p: string) => { go(p); setMenu(false); setHoveredMainCat(null); };

  useEffect(() => {
    getSettings().then((s) => {
      setStoreName(resolveBrandName(s.storeName));
      setLogo(resolveBrandLogo(s.logo));
      if (s?.appearance?.heroStyle) setHeroStyle(s.appearance.heroStyle);
    }).catch(() => {});
    getCategories().then((cs) => {
      if (Array.isArray(cs)) setCats(cs);
    }).catch(() => {});
  }, [isSkin]);

  const [catDropdownOpen, setCatDropdownOpen] = useState(false);
  const catDropdownRef = useRef<HTMLLIElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (catDropdownRef.current && !catDropdownRef.current.contains(e.target as Node)) {
        setCatDropdownOpen(false);
      }
    };
    document.addEventListener('click', onDocClick);
    return () => document.removeEventListener('click', onDocClick);
  }, []);

  const adultSubSlugs = new Set(['condom', 'for-man', 'for-women', 'muster-b-toy', 'finger-condom']);
  const mainCats = cats.filter((c) => !c.parentSlug && !adultSubSlugs.has(c.slug));
  const visibleCats = mainCats.slice(0, 4);
  const dropdownCats = mainCats.slice(4);

  return (
    <>
      <AnnouncementBar />
            <header className={`tabaya-header ${heroStyle === 'royalman' ? 'store-royal-header' : 'store-tabaya-header'}`}>

        <div className="tabaya-header-inner">
          {/* Left Column: Mobile Hamburger & Desktop Logo */}
          <div className="tabaya-header-left">
            <button
              className="tabaya-hamburger-btn"
              onClick={() => setMenu(true)}
              aria-label="Open Navigation Menu"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
                <path d="M4 7h16" />
                <path d="M4 12h16" />
                <path d="M4 17h16" />
              </svg>
            </button>
            <div
              className="tabaya-header-logo desktop-only-logo"
              onClick={() => nav('home')}
            >
              {logo ? (
                <img
                  className="tabaya-header-logo-img"
                  src={logo}
                  alt={storeName}
                  onError={() => {
                    const fallback = getSiteBrandDefaults().logo;
                    if (logo !== fallback) setLogo(fallback);
                  }}
                />
              ) : (
                <span className="tabaya-header-logo" style={{ fontSize: 20 }}>{storeName}</span>
              )}
            </div>
          </div>

          {/* Mobile Centered Logo */}
          <div
            className="tabaya-header-logo-center mobile-only-logo"
            onClick={() => nav('home')}
          >
            {logo ? (
              <img
                className="tabaya-header-logo-img"
                src={logo}
                alt={storeName}
                onError={() => {
                  const fallback = getSiteBrandDefaults().logo;
                  if (logo !== fallback) setLogo(fallback);
                }}
              />
            ) : (
              <span className="tabaya-header-logo" style={{ fontSize: 20 }}>{storeName}</span>
            )}
          </div>

          {/* Center Column: Navigation Menu (Tabaya Style) */}
          <nav className="tabaya-header-center" aria-label="Main Navigation">
            <ul className="tabaya-nav-menu">
              <li>
                <a
                  className={'tabaya-nav-item' + (route.name === 'home' ? ' active' : '')}
                  onClick={() => nav('home')}
                >
                  {tr('Home', language)}
                </a>
              </li>
              <li>
                <a
                  className={'tabaya-nav-item' + (route.name === 'shop' && !route.param ? ' active' : '')}
                  onClick={() => nav('shop')}
                >
                  {tr(isSkin ? 'All Skincare' : 'All Collections', language)}
                </a>
              </li>
              {visibleCats.map((c) => {
                const subCats = cats.filter((sc) => sc.parentSlug === c.slug);
                const isActive = route.name === 'shop' && (route.param === c.slug || subCats.some((sc) => route.param === sc.slug));
                if (subCats.length > 0) {
                  const isOpen = hoveredMainCat === c.slug;
                  return (
                    <li
                      key={c.slug}
                      className={`tabaya-nav-dropdown ${isOpen ? 'open' : ''} ${isActive ? 'active' : ''}`}
                      onMouseEnter={() => setHoveredMainCat(c.slug)}
                      onMouseLeave={() => setHoveredMainCat(null)}
                    >
                      <button
                        type="button"
                        className="tabaya-nav-dropdown-btn"
                        onClick={() => nav('categories/' + c.slug)}
                      >
                        <span>{tr(c.name, language)}</span>
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="6 9 12 15 18 9" />
                        </svg>
                      </button>
                      <ul className="tabaya-nav-dropdown-menu">
                        <li>
                          <a
                            className={`tabaya-nav-dropdown-item ${route.name === 'shop' && route.param === c.slug ? 'active' : ''}`}
                            style={{ fontWeight: 700, borderBottom: '1px solid rgba(180,142,76,0.18)' }}
                            onClick={() => nav('categories/' + c.slug)}
                          >
                            All {tr(c.name, language)}
                          </a>
                        </li>
                        {subCats.map((sc) => (
                          <li key={sc.slug}>
                            <a
                              className={`tabaya-nav-dropdown-item ${route.name === 'shop' && route.param === sc.slug ? 'active' : ''}`}
                              onClick={() => nav('categories/' + sc.slug)}
                            >
                              ↳ {tr(sc.name, language)}
                            </a>
                          </li>
                        ))}
                      </ul>
                    </li>
                  );
                }
                return (
                  <li key={c.slug}>
                    <a
                      className={'tabaya-nav-item' + (isActive ? ' active' : '')}
                      onClick={() => nav('categories/' + c.slug)}
                    >
                      {tr(c.name, language)}
                    </a>
                  </li>
                );
              })}

              {dropdownCats.length > 0 && (
                <li
                  ref={catDropdownRef}
                  className={`tabaya-nav-dropdown ${catDropdownOpen ? 'open' : ''} ${route.name === 'shop' && dropdownCats.some((c) => route.param === c.slug) ? 'active' : ''}`}
                  onMouseEnter={() => setCatDropdownOpen(true)}
                  onMouseLeave={() => setCatDropdownOpen(false)}
                >
                  <button
                    type="button"
                    className="tabaya-nav-dropdown-btn"
                    onClick={() => setCatDropdownOpen((o) => !o)}
                  >
                    <span>{tr('More Categories', language)}</span>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  <ul className="tabaya-nav-dropdown-menu" style={{ maxHeight: '70vh', overflowY: 'auto' }}>
                    {dropdownCats.map((c) => {
                      const subCats = cats.filter((sc) => sc.parentSlug === c.slug);
                      return (
                        <li key={c.slug}>
                          <a
                            className={`tabaya-nav-dropdown-item ${route.name === 'shop' && route.param === c.slug ? 'active' : ''}`}
                            style={{ fontWeight: 600 }}
                            onClick={() => {
                              nav('categories/' + c.slug);
                              setCatDropdownOpen(false);
                            }}
                          >
                            {tr(c.name, language)}
                          </a>
                          {subCats.map((sc) => (
                            <a
                              key={sc.slug}
                              className={`tabaya-nav-dropdown-item ${route.name === 'shop' && route.param === sc.slug ? 'active' : ''}`}
                              style={{ paddingLeft: 26, fontSize: 12, opacity: 0.88 }}
                              onClick={() => {
                                nav('categories/' + sc.slug);
                                setCatDropdownOpen(false);
                              }}
                            >
                              ↳ {tr(sc.name, language)}
                            </a>
                          ))}
                        </li>
                      );
                    })}
                  </ul>
                </li>
              )}
            </ul>
          </nav>

          {/* Right Column: Only Track Order button as requested */}
                    {/* Right Column: Dynamic based on heroStyle (royalman vs tabaya) */}
          <div className="tabaya-header-right">
            {/* Language Selector */}
            <label className="header-language-wrap desktop-btn-group" aria-label="Choose website language">
              <select className="header-language" value={language} onChange={(e) => setStoreLanguage(e.target.value as 'en' | 'bn')} aria-label="Choose website language">
                <option value="en">EN</option>
                <option value="bn">BN</option>
              </select>
            </label>

            {/* Tracking Button (Icon on mobile, pill badge with icon + text on PC) */}
            <button
              className={`tabaya-h-track-btn ${route.name === 'track' ? 'active' : ''}`}
              onClick={() => nav('track')}
              aria-label={tr('Track Order', language)}
              title={tr('Track Order', language)}
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <rect x="1" y="3" width="15" height="13" rx="1" />
                <polygon points="16 8 20 8 23 11 23 16 16 16 8" />
                <circle cx="5.5" cy="18.5" r="2.5" />
                <circle cx="18.5" cy="18.5" r="2.5" />
              </svg>
              <span className="track-btn-label">{language === 'bn' ? 'ট্র্যাকিং' : 'Tracking'}</span>
            </button>

            {/* Customer Account Button */}
            <span className="desktop-btn-group">
              <CustomerHeaderIcon onNavigate={nav} />
            </span>

            {/* Wishlist Button */}
            <button
              className="tabaya-h-btn tabaya-h-wishlist-btn desktop-btn-group"
              onClick={() => setWishlistOpen(true)}
              aria-label={tr('My Wishlist', language)}
              title={tr('My Wishlist', language)}
              style={{ position: 'relative' }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill={wishlistCount > 0 ? '#ef4444' : 'none'} stroke={wishlistCount > 0 ? '#ef4444' : 'currentColor'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
              </svg>
              {wishlistCount > 0 && <span className="tabaya-h-cart-badge" style={{ background: '#ef4444', color: '#fff' }}>{wishlistCount}</span>}
            </button>

            {/* Cart Button */}
            <button
              className="tabaya-h-btn tabaya-h-cart-btn desktop-btn-group"
              onClick={() => setOpen(true)}
              aria-label="Shopping Cart"
              title="Cart"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5.5 8h13l-.9 10.5a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8L5.5 8Z" />
                <path d="M8.5 8V6.5a3.5 3.5 0 0 1 7 0V8" />
              </svg>
              {count > 0 && <span className="tabaya-h-cart-badge">{count}</span>}
            </button>
          </div>
        </div>

        {/* Full-width Search Bar (Shown in RoyalMan style) */}
        {heroStyle !== 'tabaya' && (
          <div className="store-top-search-wrap">
            <form
              className="store-top-search-bar"
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget;
                const input = (form.elements.namedItem('q') as HTMLInputElement)?.value?.trim();
                if (input) {
                  go('shop?q=' + encodeURIComponent(input));
                } else {
                  onSearch();
                }
              }}
            >
              <input
                type="search"
                name="q"
                className="store-top-search-input"
                placeholder={language === 'bn' ? 'প্রোডাক্ট খুঁজুন...' : 'Search for products'}
                autoComplete="off"
              />
              <button type="submit" className="store-top-search-btn" aria-label="Search">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                </svg>
              </button>
            </form>
          </div>
        )}
      </header>

      {/* Mobile Backdrop & Drawer Navigation */}
      {menu && <div className="tabaya-mmenu-overlay" onClick={() => setMenu(false)} />}
      <div className={'tabaya-mmenu' + (menu ? ' open' : '')}>
        <div className="tabaya-mmenu-head">
          <span className="tabaya-header-logo" style={{ fontSize: 20, display: 'inline-flex', alignItems: 'center' }}>
            {logo ? (
              <img
                src={logo}
                alt={storeName}
                style={{ maxHeight: 36, width: 'auto', objectFit: 'contain', display: 'block' }}
                onError={() => setLogo('')}
              />
            ) : null}
          </span>
          <button
            className="tabaya-mmenu-close"
            onClick={() => setMenu(false)}
            aria-label="Close menu"
          >
            ×
          </button>
        </div>
        <div className="tabaya-mmenu-links">
          <a
            onClick={() => {
              if (customer) nav('account');
              else openAuth();
              setMenu(false);
            }}
            className="tabaya-mmenu-link"
            style={{ display: 'flex', alignItems: 'center', gap: 10, borderBottom: '1px solid #e2e8f0', paddingBottom: 12, marginBottom: 8 }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
              <circle cx="12" cy="7" r="4" />
            </svg>
            <span>{customer ? `${tr('Account', language)} (${customer.name || customer.phone})` : tr('VIP Sign In / Register (5% OFF)', language)}</span>
          </a>
          <a onClick={() => nav('home')} className="tabaya-mmenu-link">{tr('Home', language)}</a>
          <a onClick={() => nav('shop')} className="tabaya-mmenu-link">{tr(isSkin ? 'All Skincare' : 'All Collections', language)}</a>
          {mainCats.map((mc) => {
            const subCats = cats.filter((sc) => sc.parentSlug === mc.slug);
            const isExp = expandedMobileCat === mc.slug;
            return (
              <div key={mc.slug} style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <a
                    onClick={() => nav('categories/' + mc.slug)}
                    className="tabaya-mmenu-link"
                    style={{ flex: 1 }}
                  >
                    {tr(mc.name, language)}
                  </a>
                  {subCats.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedMobileCat(isExp ? null : mc.slug);
                      }}
                      aria-label={`Toggle ${mc.name} sub-categories`}
                      style={{
                        background: 'rgba(180, 142, 76, 0.12)',
                        border: '1px solid rgba(180, 142, 76, 0.3)',
                        borderRadius: 6,
                        width: 28,
                        height: 28,
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: 15,
                        fontWeight: 700,
                        color: '#1f3147',
                        cursor: 'pointer',
                      }}
                    >
                      {isExp ? '−' : '+'}
                    </button>
                  )}
                </div>
                {isExp && subCats.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', paddingLeft: 14, marginBottom: 6, borderLeft: '2px solid rgba(180, 142, 76, 0.35)', marginLeft: 6 }}>
                    {subCats.map((sc) => (
                      <a
                        key={sc.slug}
                        onClick={() => nav('categories/' + sc.slug)}
                        className="tabaya-mmenu-link"
                        style={{ fontSize: 13.5, padding: '7px 0', color: '#475569' }}
                      >
                        ↳ {tr(sc.name, language)}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <a onClick={() => nav('track')} className="tabaya-mmenu-link">{tr('Track Order', language)}</a>
          <a
            onClick={() => { setWishlistOpen(true); setMenu(false); }}
            className="tabaya-mmenu-link"
            style={{ color: '#ef4444', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <span>❤️ {language === 'bn' ? 'আমার উইশলিস্ট' : 'My Wishlist'} ({wishlistCount})</span>
          </a>
          <a
            onClick={() => { setOpen(true); setMenu(false); }}
            className="tabaya-mmenu-link"
            style={{ color: '#8B1E1E', fontWeight: 600 }}
          >
            {tr('Shopping Bag', language)} ({count} {tr(count === 1 ? 'item' : 'items', language)})
          </a>
        </div>
        <div className="tabaya-mmenu-foot">
          <div>🚚 {tr('Cash on Delivery Nationwide', language)}</div>
          <div style={{ marginTop: 4 }}>📞 {tr('Helpline: Available 24/7', language)}</div>
        </div>
      </div>
    </>
  );
}

function Footer() {
  const [settings, setSettings] = useState<any>(() => getCachedSettings() || {});
  useEffect(() => {
    getSettings().then((s) => {
      if (s) setSettings(s);
    }).catch(() => {});
  }, []);
  return <RenderFooter settings={settings} />;
}

function CartDrawer() {
  const language = useStoreLanguage();
  const { lines, total, open, setOpen, setQty, remove } = useCart();
  const isSkin = isSkincareSite();
  const [freeThreshold, setFreeThreshold] = useState(2500);
  useEffect(() => {
    getSettings().then((s) => {
      if (s.freeShipThreshold) setFreeThreshold(s.freeShipThreshold);
    }).catch(() => {});
  }, []);
  const progress = Math.min(100, Math.round((total / freeThreshold) * 100));
  const remainingForFree = Math.max(0, freeThreshold - total);

  return (
    <>
      <div className={'pc-cart-overlay' + (open ? ' open' : '')} onClick={() => setOpen(false)} />
      <aside className={'pc-cart-drawer' + (open ? ' open' : '')}>
        <div className="pc-drawer-head">
          <div style={{ display: 'flex', alignItems: 'baseline' }}>
            <span className="pc-drawer-title">{tr('Shopping Bag', language)}</span>
            <span className="pc-drawer-count">({lines.length} {lines.length === 1 ? 'ITEM' : 'ITEMS'})</span>
          </div>
          <button className="pc-drawer-close" onClick={() => setOpen(false)} aria-label="Close cart">×</button>
        </div>

        {/* Free Shipping Progress Meter */}
        <div className="tabaya-free-meter">
          {remainingForFree === 0 ? (
            <span style={{ color: '#15803d', fontWeight: 600 }}>✓ {tr('Free Delivery Unlocked!', language)}</span>
          ) : (
            <span>{language === 'bn' ? <>ফ্রি ডেলিভারি পেতে আরও <b>{taka(remainingForFree)}</b> যোগ করুন</> : <>Add <b>{taka(remainingForFree)}</b> more for <b>Free Delivery</b></>}</span>
          )}
          <div className="tabaya-meter-bar">
            <div className="tabaya-meter-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>

        <div className="pc-drawer-items">
          {lines.length === 0 ? (
            <div className="pc-drawer-empty">
              <div style={{ fontSize: 40, marginBottom: 12 }}>🛍️</div>
              <h4 style={{ fontFamily: 'Playfair Display, Georgia, serif', fontSize: 20, margin: '0 0 6px', color: '#1f3147' }}>{tr('Your Bag is Empty', language)}</h4>
              <p style={{ fontSize: 13, color: '#6b645c', margin: '0 0 18px', maxWidth: 260, lineHeight: 1.5 }}>
                {tr(isSkin ? 'Explore skincare, beauty, and self-care products from a range of brands.' : 'Explore our curated gifts, accessories, and lifestyle essentials.', language)}
              </p>
              <button className="pc-checkout-btn" style={{ maxWidth: 220 }} onClick={() => { setOpen(false); go('shop'); }}>
                {tr('EXPLORE SHOP', language)}
              </button>
            </div>
          ) : (
            lines.map((l) => (
              <div className="pc-cart-item" key={l.id}>
                <img className="pc-cart-item-img" src={l.image} alt={l.name} />
                <div className="pc-cart-item-body">
                  <h4 className="pc-cart-item-title">{l.name}</h4>
                  <div className="pc-cart-item-variant">
                    {(l.size || l.color)
                      ? [l.color ? `${tr('Color:', language)} ${l.color}` : null, l.size ? `${tr('Size:', language)} ${l.size}` : null].filter(Boolean).join(' · ')
                      : (l.variantId ? tr('Selected Option', language) : '')}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div className="pc-cart-item-qty">
                      <button className="pc-qty-btn" onClick={() => setQty(l.id, l.qty - 1)}>−</button>
                      <span className="pc-qty-num">{l.qty}</span>
                      <button className="pc-qty-btn" onClick={() => setQty(l.id, l.qty + 1)}>+</button>
                    </div>
                    <span className="pc-cart-item-price">{taka(l.price * l.qty)}</span>
                  </div>
                  <button className="pc-remove-btn" onClick={() => remove(l.id)}>{tr('Remove', language)}</button>
                </div>
              </div>
            ))
          )}
        </div>

        {lines.length > 0 && (
          <div className="pc-drawer-foot">
            <div className="pc-subtotal-row">
              <span className="pc-subtotal-label">{tr('SUBTOTAL', language)}</span>
              <span className="pc-subtotal-val">{taka(total)}</span>
            </div>
            <button className="pc-checkout-btn" onClick={() => { setOpen(false); go('checkout'); }}>
              {tr('PROCEED TO CHECKOUT →', language)}
            </button>
            <div style={{ textAlign: 'center', fontSize: 11, color: '#888', marginTop: 10, letterSpacing: '0.04em' }}>
              {tr('🔒 Cash on Delivery · Courier Inspection Policy Applies', language)}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}

function MobileTabs() {
  const language = useStoreLanguage();
  const route = useRoute();
  const { count, setOpen } = useCart();
  const { count: wishlistCount, setOpen: setWishlistOpen } = useWishlist();
  return (
    <nav className="tabbar" aria-label="Mobile Navigation">
      <a className={'tab' + (route.name === 'home' ? ' on' : '')} onClick={() => go('home')}>
        <span className="tab-icon-wrap">
          <svg viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3.8 10.2 12 3.8l8.2 6.4" />
            <path d="M6.2 9.5v9.2a1.3 1.3 0 0 0 1.3 1.3h9a1.3 1.3 0 0 0 1.3-1.3V9.5" />
            <path d="M10 20v-5.2a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1V20" />
          </svg>
        </span>
        <span className="tab-label">{tr('Home', language)}</span>
      </a>
      <a className={'tab' + (route.name === 'shop' ? ' on' : '')} onClick={() => go('shop')}>
        <span className="tab-icon-wrap">
          <svg viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
            <rect x="4" y="4" width="6.5" height="6.5" rx="1.6" />
            <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6" />
            <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6" />
            <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6" />
          </svg>
        </span>
        <span className="tab-label">{tr('Shop', language)}</span>
      </a>
      <a className="tab" onClick={() => setWishlistOpen(true)}>
        <span className="tab-icon-wrap">
          <svg viewBox="0 0 24 24" fill={wishlistCount > 0 ? '#ef4444' : 'none'} stroke={wishlistCount > 0 ? '#ef4444' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z" />
          </svg>
          {wishlistCount > 0 && <i className="badge" style={{ background: '#ef4444', color: '#fff' }}>{wishlistCount}</i>}
        </span>
        <span className="tab-label">{language === 'bn' ? 'পছন্দ' : 'Wishlist'}</span>
      </a>
      <a className="tab" onClick={() => setOpen(true)}>
        <span className="tab-icon-wrap tabcart">
          <svg viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5.5 8.2h13l-.85 10.2a1.8 1.8 0 0 1-1.8 1.6H8.15a1.8 1.8 0 0 1-1.8-1.6L5.5 8.2Z" />
            <path d="M8.8 8.2V6.6a3.2 3.2 0 0 1 6.4 0v1.6" />
          </svg>
          {count > 0 && <i className="badge" key={count}>{count}</i>}
        </span>
        <span className="tab-label">{tr('Bag', language)}</span>
      </a>
      <a className={'tab' + (route.name === 'account' ? ' on' : '')} onClick={() => go('account')}>
        <span className="tab-icon-wrap">
          <svg viewBox="0 0 24 24" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="8.2" r="3.6" />
            <path d="M5.5 19.8a6.5 6.5 0 0 1 13 0" />
          </svg>
        </span>
        <span className="tab-label">{tr('Account', language)}</span>
      </a>
    </nav>
  );
}

function SmartWhatsAppChat() {
  const route = useRoute();
  const cartCtx = useCart();
  const language = useStoreLanguage();
  const [num, setNum] = useState(() => getCachedSettings()?.whatsapp || getCachedSettings()?.phone || '');
  const [brand, setBrand] = useState(() => resolveBrandName(getCachedSettings()?.storeName));
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [showTooltip, setShowTooltip] = useState(true);
  const cardRef = useRef<HTMLDivElement>(null);

  // Free Web-to-Web Live Voice Call State
  const [callMode, setCallMode] = useState(false);
  const [callState, setCallState] = useState<'form' | 'connecting' | 'ringing' | 'connected' | 'error'>('form');
  const [callerName, setCallerName] = useState(() => {
    try { return JSON.parse(localStorage.getItem('secrate_visitor_profile') || '{}').name || ''; } catch { return ''; }
  });
  const [callerPhone, setCallerPhone] = useState(() => {
    try { return JSON.parse(localStorage.getItem('secrate_visitor_profile') || '{}').phone || ''; } catch { return ''; }
  });
  const [callDept, setCallDept] = useState<'Order' | 'Tracking' | 'Advice' | 'Support'>('Order');
  const [callSecs, setCallSecs] = useState(0);
  const [callMuted, setCallMuted] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [callErr, setCallErr] = useState('');
  const [callQueueInfo, setCallQueueInfo] = useState<{ ticketId: string; serialNumber: string; aheadCount: number; estimatedWaitSec: number; onlineAgents: number; busyAgents: number } | null>(null);
  const callQueueRef = useRef<any>(null);
  const [humanAudioMode, setHumanAudioMode] = useState<'speaker' | 'earpiece'>('speaker');
  const [audioRouteHint, setAudioRouteHint] = useState('');
  const uaRef = useRef<any>(null);
  const sessionRef = useRef<any>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const callTimerRef = useRef<any>(null);

  // Unified Luxury Concierge Hub State (AI Chat + Voice Call + Order Tracker + Callback)
  const [conciergeLang, setConciergeLang] = useState<'bn' | 'en'>('bn');
  const isBn = conciergeLang === 'bn';
  const clean = num.replace(/[^0-9]/g, '');
  const startAiVisitorCallRef = useRef<(() => void) | null>(null);
  const startLiveCallRef = useRef<((isTransfer?: any) => void) | null>(null);
  const [hubTab, setHubTab] = useState<'chat' | 'call' | 'track' | 'whatsapp'>('chat');
  const [showMiniHint, setShowMiniHint] = useState(false);
  const [visitorId] = useState(() => {
    try {
      const ex = localStorage.getItem('secrate_visitor_uid');
      if (ex) return ex;
      const fresh = 'vis_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
      localStorage.setItem('secrate_visitor_uid', fresh);
      return fresh;
    } catch {
      return 'vis_' + Date.now().toString(36);
    }
  });
  const [incomingRingBack, setIncomingRingBack] = useState<{ ringId: string; agentName: string; message?: string } | null>(null);
  const lastRingBackIdRef = useRef<string>('');
  const ringBackToneIvRef = useRef<any>(null);

  const stopRingBackTone = () => {
    if (ringBackToneIvRef.current) {
      clearInterval(ringBackToneIvRef.current);
      ringBackToneIvRef.current = null;
    }
  };

  const playRingBackChime = () => {
    try {
      const Ctx = window.AudioContext || (window as any).webkitAudioContext;
      if (!Ctx) return;
      const ctx = new Ctx();
      const now = ctx.currentTime;
      [587.33, 880].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.001, now + i * 0.16);
        g.gain.exponentialRampToValueAtTime(0.08, now + i * 0.16 + 0.04);
        g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.16 + 0.42);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + i * 0.16);
        osc.stop(now + i * 0.16 + 0.45);
      });
      setTimeout(() => { try { ctx.close(); } catch (_) {} }, 900);
    } catch (_) {}
  };

  // Live Visitor Heartbeat so Admin can Ring-Back online visitors right on their browser
  useEffect(() => {
    let alive = true;
    const beat = async () => {
      if (!alive || document.visibilityState !== 'visible') return;
      try {
        const r = await fetch('/api/calls/visitor-heartbeat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            visitorId,
            name: callerName.trim() || undefined,
            phone: callerPhone.trim() || undefined,
            pageUrl: window.location.href
          })
        });
        if (!r.ok || !alive) return;
        const d = await r.json();
        if (d?.ringBack?.ringId && d.ringBack.ringId !== lastRingBackIdRef.current) {
          lastRingBackIdRef.current = d.ringBack.ringId;
          setIncomingRingBack(d.ringBack);
          playRingBackChime();
          stopRingBackTone();
          ringBackToneIvRef.current = setInterval(playRingBackChime, 2600);
        } else if (!d?.ringBack && incomingRingBack) {
          stopRingBackTone();
          setIncomingRingBack(null);
        }
      } catch (_) {}
    };
    beat();
    const iv = setInterval(beat, 4200);
    return () => { alive = false; clearInterval(iv); stopRingBackTone(); };
  }, [visitorId, callerName, callerPhone]);

  useEffect(() => {
    try {
      if (sessionStorage.getItem('secrate_concierge_hint_seen')) return;
      const t1 = setTimeout(() => {
        setShowMiniHint(true);
        try { sessionStorage.setItem('secrate_concierge_hint_seen', '1'); } catch (_) {}
      }, 2000);
      const t2 = setTimeout(() => setShowMiniHint(false), 7200);
      return () => { clearTimeout(t1); clearTimeout(t2); };
    } catch (_) {}
  }, []);
  const [chatSessionId] = useState(() => {
    try {
      const existing = localStorage.getItem('secrate_webchat_sid');
      if (existing) return existing;
      const fresh = 'wchat_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
      localStorage.setItem('secrate_webchat_sid', fresh);
      return fresh;
    } catch {
      return 'wchat_' + Date.now().toString(36);
    }
  });
  const [chatMsgs, setChatMsgs] = useState<any[]>([]);
  const [ratedChatMessages, setRatedChatMessages] = useState<string[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatImagePreview, setChatImagePreview] = useState('');
  const [chatHumanActive, setChatHumanActive] = useState(false);
  const [chatAgentName, setChatAgentName] = useState('');
  const [voiceListening, setVoiceListening] = useState(false);
  const [chatRecActive, setChatRecActive] = useState(false);
  const [chatRecSec, setChatRecSec] = useState(0);
  const [chatVoiceUploading, setChatVoiceUploading] = useState(false);
  const [chatVoiceMuted, setChatVoiceMuted] = useState(false);
  const chatMediaRecRef = useRef<MediaRecorder | null>(null);
  const chatRecChunksRef = useRef<Blob[]>([]);
  const chatRecTimerRef = useRef<any>(null);
  const chatRecStartAtRef = useRef<number>(0);
  const chatRecCancelRef = useRef(false);
  const chatHydratedRef = useRef(false);
  const lastPlayedVoiceIdRef = useRef<string>('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatFileRef = useRef<HTMLInputElement | null>(null);
  const speechRecRef = useRef<any>(null);

  // Instant Order Tracker State
  const [trackQuery, setTrackQuery] = useState(() => {
    try { return JSON.parse(localStorage.getItem('secrate_visitor_profile') || '{}').phone || ''; } catch { return ''; }
  });
  const [trackBusy, setTrackBusy] = useState(false);
  const [trackErr, setTrackErr] = useState('');
  const [trackResults, setTrackResults] = useState<any[] | null>(null);

  // 1-Tap Callback Request State
  const [cbOpen, setCbOpen] = useState(false);
  const [cbBusy, setCbBusy] = useState(false);
  const [cbResult, setCbResult] = useState<{ ok: boolean; msg: string } | null>(null);

  // Persist visitor profile for zero-typing returning experience
  useEffect(() => {
    try {
      if (callerName || callerPhone) {
        localStorage.setItem('secrate_visitor_profile', JSON.stringify({ name: callerName, phone: callerPhone }));
      }
    } catch (_) {}
  }, [callerName, callerPhone]);

  // Sync legacy callMode flag to unified hubTab
  useEffect(() => {
    if (callMode) setHubTab('call');
  }, [callMode]);

  // Smart AI Website Voice Assistant State (Gemini 3.8 Live Real-Time Audio)
  const [aiCfg, setAiCfg] = useState<{ enabled: boolean; websiteInboundAi: boolean; hasApiKey: boolean; adminOnline: boolean; supportPhone: string }>({ enabled: true, websiteInboundAi: true, hasApiKey: true, adminOnline: true, supportPhone: '' });
  const [aiCallStatus, setAiCallStatus] = useState<'idle' | 'connecting' | 'ringing' | 'connected' | 'ended' | 'error'>('idle');
  const aiCallStatusRef = useRef<'idle' | 'connecting' | 'ringing' | 'connected' | 'ended' | 'error'>('idle');
  const [incomingAiCall, setIncomingAiCall] = useState(false);
  useEffect(() => { aiCallStatusRef.current = aiCallStatus; }, [aiCallStatus]);
  const [aiTurns, setAiTurns] = useState<{ role: 'ai' | 'user' | 'sys'; text: string }[]>([]);
  const [aiMuted, setAiMuted] = useState(false);
  const [aiSeconds, setAiSeconds] = useState(0);
  const [aiVol, setAiVol] = useState(0);
  const [aiTextInput, setAiTextInput] = useState('');
  const [aiShowKeypad, setAiShowKeypad] = useState(false);
  const [aiAudioMode, setAiAudioMode] = useState<'speaker' | 'earpiece'>('speaker');
  const [aiVisualProducts, setAiVisualProducts] = useState<any[]>([]);
  const [aiOrderCard, setAiOrderCard] = useState<any | null>(null);
  const [aiOrderEditing, setAiOrderEditing] = useState(false);
  const [aiOrderDraft, setAiOrderDraft] = useState<{ name: string; phone: string; address: string }>({ name: '', phone: '', address: '' });
  const [aiOrderSaving, setAiOrderSaving] = useState(false);
  const [aiOrderSavedMsg, setAiOrderSavedMsg] = useState('');
  const [aiLiveScreenLabel, setAiLiveScreenLabel] = useState('');
  const [humanFallbackSecs, setHumanFallbackSecs] = useState<number | null>(null);
  const [coBrowseCards, setCoBrowseCards] = useState<any[]>([]);
  const [coBrowseCopied, setCoBrowseCopied] = useState<string>('');
  const coBrowseLastTsRef = useRef<number>(0);
  const [callQuality, setCallQuality] = useState<{ level: 'good' | 'fair' | 'weak'; rttMs: number | null; reconnecting: boolean }>({ level: 'good', rttMs: null, reconnecting: false });
  const [postCallRating, setPostCallRating] = useState<{ callType: 'human' | 'ai'; duration: number; rating: number; comment: string; submitted: boolean; submitting: boolean } | null>(null);
  const [showOptionalCallerFields, setShowOptionalCallerFields] = useState(false);
  const [chatyOpen, setChatyOpen] = useState(false);
  const aiLiveRef = useRef<LiveAiCallClient | null>(null);

  const buildCurrentPageContext = () => {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    const pMatch = pathname.match(/^\/(?:page|landing|p)\/([^/?#]+)/i);
    const landingSlug = pMatch ? decodeURIComponent(pMatch[1]) : (route.name === 'page' && route.param ? String(route.param) : '');
    const productSlug = route.name === 'product' && route.param ? String(route.param) : '';
    const categorySlug = route.name === 'shop' && route.param ? String(route.param) : '';
    const pageType = landingSlug ? 'landing' : productSlug ? 'product' : categorySlug ? 'category' : (route.name || 'home');
    const lines = Array.isArray(cartCtx?.lines) ? cartCtx.lines : [];
    const cartSummary = lines.length > 0
      ? lines.slice(0, 6).map((l) => `${l.name} x${l.qty} (${l.price * l.qty}৳)`).join(', ') + ` | Total: ${cartCtx.total}৳`
      : '';
    return {
      pageType,
      productSlug,
      categorySlug,
      landingSlug,
      cartSummary,
      pageUrl: typeof window !== 'undefined' ? window.location.href : ''
    };
  };

  // Live Co-Browsing: Whenever visitor switches Product / Category / Cart DURING an active AI or Human call, notify silently!
  useEffect(() => {
    const ctx = buildCurrentPageContext();
    if (aiCallStatusRef.current === 'connected' && aiLiveRef.current) {
      aiLiveRef.current.sendPageContext(ctx);
      if (ctx.productSlug) setAiLiveScreenLabel(ctx.productSlug.replace(/-/g, ' '));
      else if (ctx.categorySlug) setAiLiveScreenLabel(ctx.categorySlug.replace(/-/g, ' '));
      else setAiLiveScreenLabel('');
    }
    if ((callState === 'connected' || callState === 'ringing') && visitorId) {
      const curProd = getCurrentPageProductContext();
      fetch('/api/calls/visitor-page', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitorId,
          productName: curProd.productName || (ctx.productSlug ? ctx.productSlug.replace(/-/g, ' ') : ''),
          productSlug: ctx.productSlug || '',
          landingSlug: ctx.landingSlug || '',
          currentPage: curProd.pageUrl || ctx.pageUrl || '',
          cartSummary: ctx.cartSummary || ''
        })
      }).catch(() => {});
    }
  }, [route.name, route.param, cartCtx?.lines?.length, callState]);

  const handleQuickFixVoiceOrder = async () => {
    if (!aiOrderCard?.id || aiOrderSaving) return;
    setAiOrderSaving(true);
    setAiOrderSavedMsg('');
    try {
      const r = await fetch('/api/ai-call/order-quick-fix', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: aiOrderCard.id,
          customerName: aiOrderDraft.name.trim(),
          customerPhone: aiOrderDraft.phone.trim(),
          address: aiOrderDraft.address.trim()
        })
      }).then((x) => x.json());
      if (r?.ok) {
        setAiOrderCard((prev: any) => prev ? { ...prev, customerName: r.order.customerName, customerPhone: r.order.customerPhone, address: r.order.address } : prev);
        setAiOrderEditing(false);
        setAiOrderSavedMsg(language === 'bn' ? '✅ তথ্য আপডেট হয়েছে!' : '✅ Order details updated!');
        setTimeout(() => setAiOrderSavedMsg(''), 3500);
      } else {
        setAiOrderSavedMsg('⚠️ ' + (r?.error || 'Update failed'));
      }
    } catch {
      setAiOrderSavedMsg('⚠️ নেটওয়ার্ক সমস্যা');
    } finally {
      setAiOrderSaving(false);
    }
  };

  useEffect(() => {
    const refreshCfg = () => {
      fetch('/api/ai-call/config?_=' + Date.now()).then((r) => r.json()).then((d) => {
        if (d && typeof d.enabled === 'boolean') {
          setAiCfg({
            enabled: d.enabled,
            websiteInboundAi: d.websiteInboundAi !== false,
            hasApiKey: d.hasApiKey !== false,
            adminOnline: d.adminOnline !== false,
            supportPhone: String(d.supportPhone || '').trim()
          });
        }
      }).catch(() => {});
    };
    refreshCfg();
  }, [open, hubTab]);

  const canUseAiCall = aiCfg.enabled && aiCfg.websiteInboundAi && aiCfg.hasApiKey;

  const triggerDirectPhoneFallback = (reasonText?: string) => {
    const rawNum = String(aiCfg.supportPhone || num || '').replace(/[^\d+]/g, '');
    const telHref = rawNum ? `tel:${rawNum.startsWith('880') ? '+' + rawNum : rawNum}` : '';
    setCallErr(
      reasonText ||
      (isBn
        ? 'এই মুহূর্তে অ্যাডমিন প্যানেলে কেউ অ্যাক্টিভ নেই — সরাসরি ফোনে কল করা হচ্ছে।'
        : 'No agent is active in Admin Panel — opening direct phone call.')
    );
    setCallState('error');
    if (telHref && typeof window !== 'undefined') {
      try {
        window.location.href = telHref;
      } catch (_) {}
    }
  };

  useEffect(() => {
    if (aiCallStatus !== 'connected') return;
    const t = setInterval(() => setAiSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [aiCallStatus]);

  useEffect(() => {
    return () => {
      try { aiLiveRef.current?.hangup(); } catch (_) {}
    };
  }, []);

  const stopAiVisitorCall = async (skipRating = false) => {
    const prevSecs = aiSeconds;
    aiCallStatusRef.current = 'idle';
    if (aiLiveRef.current) {
      try { aiLiveRef.current.hangup(); } catch (_) {}
      aiLiveRef.current = null;
    }
    setAiCallStatus('idle');
    setAiMuted(false);
    setAiVol(0);
    setAiTurns([]);
    if (!skipRating && prevSecs >= 5) {
      setPostCallRating({ callType: 'ai', duration: prevSecs, rating: 0, comment: '', submitted: false, submitting: false });
    }
  };

  const startAiVisitorCall = async () => {
    if (aiLiveRef.current && (aiCallStatusRef.current === 'connecting' || aiCallStatusRef.current === 'ringing' || aiCallStatusRef.current === 'connected')) {
      setOpen(true);
      setCallMode(true);
      return;
    }
    setCallErr('');
    if (aiLiveRef.current) {
      try { aiLiveRef.current.hangup(); } catch (_) {}
      aiLiveRef.current = null;
    }
    setAiTurns([]);
    setAiVisualProducts([]);
    setAiOrderCard(null);
    setAiOrderEditing(false);
    setAiLiveScreenLabel('');
    setAiSeconds(0);
    setAiMuted(false);
    setAiVol(0);
    setAiCallStatus('connecting');

    const client = new LiveAiCallClient({
      onStatus: (st, info) => {
        setAiCallStatus(st);
        if (st === 'ringing') {
          setAiTurns([{ role: 'sys', text: isBn ? '📞 রিং হচ্ছে... (কলটি রেকর্ড করা হচ্ছে)' : '📞 Ringing... (Call is recorded)' }]);
        } else if (st === 'connected') {
          if (info?.activeProductName) setAiLiveScreenLabel(info.activeProductName);
          else if (info?.activeCategoryName) setAiLiveScreenLabel(info.activeCategoryName);
          setAiTurns((prev) => [...prev, { role: 'sys', text: isBn ? '🟢 কল সংযুক্ত হয়েছে — কলটি মানোন্নয়নের জন্য রেকর্ড করা হচ্ছে' : '🟢 Connected — This call is being recorded' }]);
        } else if (st === 'error') {
          const errStr = typeof info === 'string' ? info : (info?.error || '');
          const isMicErr = /মাইক্রোফোন|microphone/i.test(errStr);
          try { aiLiveRef.current?.hangup(); } catch (_) {}
          aiLiveRef.current = null;
          setAiCallStatus('idle');
          if (isMicErr || info?.fallbackToHuman === false) {
            setCallErr(errStr);
          } else {
            setCallErr(isBn ? '⚠️ AI সংযোগ পাওয়া যায়নি — সরাসরি অ্যাডমিন প্যানেলে কল করা হচ্ছে...' : '⚠️ AI unavailable — connecting directly to Admin Panel...');
            setTimeout(() => {
              startLiveCallRef.current?.();
            }, 600);
          }
        } else if (st === 'ended') {
          setAiCallStatus('idle');
        }
      },
      onTranscript: (role, text) => {
        if (!text) return;
        setAiTurns((prev) => {
          const last = prev[prev.length - 1];
          if (last && last.role === role) {
            return [...prev.slice(0, -1), { role, text: last.text + text }];
          }
          return [...prev, { role, text }];
        });
      },
      onVisual: (payload) => {
        if (payload.kind === 'products' && Array.isArray(payload.products)) {
          setAiVisualProducts(payload.products);
        } else if (payload.kind === 'order_confirm' && payload.order) {
          setAiOrderCard(payload.order);
          setAiOrderDraft({
            name: String(payload.order.customerName || ''),
            phone: String(payload.order.customerPhone || ''),
            address: String(payload.order.address || '')
          });
          setAiOrderEditing(false);
          setAiOrderSavedMsg('');
        } else if (payload.kind === 'advance_payment' && payload.advance) {
          if (payload.order) {
            setAiOrderCard(payload.order);
            setAiOrderDraft({
              name: String(payload.order.customerName || ''),
              phone: String(payload.order.customerPhone || ''),
              address: String(payload.order.address || '')
            });
            setAiOrderEditing(false);
            setAiOrderSavedMsg('');
          }
          import('./advanceDialog').then(({ openAdvancePaymentDialog }) => {
            openAdvancePaymentDialog(payload.advance).then((res) => {
              if (res?.verified) {
                setAiOrderSavedMsg(isBn ? '✅ অগ্রিম পেমেন্ট ভেরিফাই হয়েছে!' : '✅ Advance payment verified!');
              }
            }).catch(() => {});
          }).catch(() => {});
        }
      },
      onTransfer: () => {
        setAiTurns((prev) => [...prev, { role: 'sys', text: isBn ? '🔄 প্রতিনিধির সাথে সংযুক্ত করা হচ্ছে...' : '🔄 Transferring to live agent...' }]);
        setTimeout(() => {
          setCallState('connecting');
          stopAiVisitorCall(true);
          setTimeout(() => startLiveCallRef.current?.(true), 240);
        }, 700);
      },
      onVolume: (lvl) => setAiVol(lvl)
    });

    // Unlock browser AudioContext synchronously inside user click gesture BEFORE any async fetch
    client.unlockAudio();
    aiLiveRef.current = client;

    try {
      const fresh = await fetch('/api/ai-call/config?_=' + Date.now()).then((r) => r.json()).catch(() => null);
      if (fresh && typeof fresh.enabled === 'boolean') {
        setAiCfg({
          enabled: fresh.enabled,
          websiteInboundAi: fresh.websiteInboundAi !== false,
          hasApiKey: fresh.hasApiKey !== false,
          adminOnline: fresh.adminOnline !== false,
          supportPhone: String(fresh.supportPhone || '').trim()
        });
        if (!fresh.enabled || fresh.websiteInboundAi === false || fresh.hasApiKey === false) {
          try { client.hangup(); } catch (_) {}
          aiLiveRef.current = null;
          setAiCallStatus('idle');
          startLiveCallRef.current?.();
          return;
        }
      } else if (!canUseAiCall) {
        try { client.hangup(); } catch (_) {}
        aiLiveRef.current = null;
        setAiCallStatus('idle');
        startLiveCallRef.current?.();
        return;
      }
    } catch (_) {
      if (!canUseAiCall) {
        try { client.hangup(); } catch (_) {}
        aiLiveRef.current = null;
        setAiCallStatus('idle');
        startLiveCallRef.current?.();
        return;
      }
    }

    let effectivePhone = callerPhone.trim();
    let effectiveName = callerName.trim();
    if (typeof window !== 'undefined') {
      try {
        const sp = new URLSearchParams(window.location.search);
        const qp = (sp.get('phone') || sp.get('p') || '').trim();
        const qn = (sp.get('name') || '').trim();
        if (qp && !effectivePhone) effectivePhone = qp;
        if (qn && !effectiveName) effectiveName = qn;
        if (!effectivePhone) effectivePhone = localStorage.getItem('visitor_caller_phone') || '';
        if (!effectiveName) effectiveName = localStorage.getItem('visitor_caller_name') || '';
      } catch (_) {}
    }

    const pageCtx = buildCurrentPageContext();
    await client.start({
      mode: 'website_inbound',
      name: effectiveName,
      phone: effectivePhone,
      ...pageCtx
    });
  };
  startAiVisitorCallRef.current = startAiVisitorCall;

  const sendAiVisitorTurn = () => {
    const txt = aiTextInput.trim();
    if (!txt || !aiLiveRef.current) return;
    setAiTextInput('');
    setAiTurns((prev) => [...prev, { role: 'user', text: txt }]);
    aiLiveRef.current.sendText(txt);
  };

  const toggleAiVisitorMute = () => {
    const next = !aiMuted;
    setAiMuted(next);
    aiLiveRef.current?.setMuted(next);
  };

  const toggleAiAudioMode = async () => {
    const next = aiAudioMode === 'speaker' ? 'earpiece' : 'speaker';
    setAiAudioMode(next);
    setAudioRouteHint('');
    try {
      const res = await aiLiveRef.current?.setAudioOutputMode(next);
      if (next === 'earpiece') {
        if (res?.hardwareSwitched) {
          setAudioRouteHint(language === 'bn' ? `অডিও রুট: ${res.deviceLabel || 'ইয়ারপিস/হেডসেট'}` : `Routed to: ${res.deviceLabel || 'Earpiece/Headset'}`);
        } else {
          setAudioRouteHint(language === 'bn'
            ? 'প্রাইভেট লো-ভলিউম মোড চালু (ফোন ইয়ারপিসের জন্য ইয়ারফোন/ব্লুটুথ ব্যবহার করুন অথবা কলব্যাক দিন)'
            : 'Private low-volume voice mode active (use earphones/Bluetooth for hardware earpiece)');
        }
      }
    } catch (_) {}
  };

  const toggleHumanAudioMode = async () => {
    const next = humanAudioMode === 'speaker' ? 'earpiece' : 'speaker';
    setHumanAudioMode(next);
    setAudioRouteHint('');
    let hardwareSwitched = false;
    let devLabel = '';
    try {
      const navAny = navigator as any;
      if (navAny?.audioSession) navAny.audioSession.type = 'play-and-record';
    } catch (_) {}
    const audioEl = remoteAudioRef.current as any;
    if (audioEl) {
      audioEl.volume = next === 'earpiece' ? 0.42 : 1.0;
      try {
        if (typeof audioEl.setSinkId === 'function' && navigator.mediaDevices?.enumerateDevices) {
          const devs = await navigator.mediaDevices.enumerateDevices();
          const outs = devs.filter((d) => d.kind === 'audiooutput');
          const target = next === 'earpiece'
            ? (outs.find((d) => /earpiece|handset|receiver/i.test(d.label))
              || outs.find((d) => /communications|headset|headphone|bluetooth|airpods|buds|earphone/i.test(d.label))
              || outs.find((d) => d.deviceId === 'communications'))
            : (outs.find((d) => /speaker/i.test(d.label)) || outs.find((d) => d.deviceId === 'default'));
          if (target?.deviceId) {
            await audioEl.setSinkId(target.deviceId);
            hardwareSwitched = true;
            devLabel = target.label || target.deviceId;
            if (next === 'earpiece') audioEl.volume = 0.85;
          }
        }
      } catch (_) {}
      if (audioEl.paused) audioEl.play().catch(() => {});
    }
    if (next === 'earpiece') {
      setAudioRouteHint(hardwareSwitched
        ? (language === 'bn' ? `অডিও রুট: ${devLabel || 'ইয়ারপিস/হেডসেট'}` : `Routed to: ${devLabel || 'Earpiece/Headset'}`)
        : (language === 'bn'
          ? 'প্রাইভেট লো-ভলিউম মোড চালু (ইয়ারপিসের জন্য ইয়ারফোন/ব্লুটুথ ব্যবহার করুন অথবা কলব্যাক দিন)'
          : 'Private low-volume voice mode active (use earphones/Bluetooth for hardware earpiece)'));
    }
  };

  // Detect current product page context for Page-Aware AI Concierge
  const getCurrentPageProductContext = () => {
    const slug = route.name === 'product' && route.param ? String(route.param) : '';
    let pName = '';
    try {
      if (slug || /^\/(?:page|landing|p)\//i.test(window.location.pathname || '')) {
        const h1 = document.querySelector('h1');
        if (h1?.textContent) pName = h1.textContent.trim().slice(0, 120);
      }
    } catch (_) {}
    return { slug, productName: pName, pageUrl: typeof window !== 'undefined' ? window.location.href : '' };
  };

  const chatSendingRef = useRef(false);
  const lastChatScrollKeyRef = useRef('');

  // Sync website chat session & poll for live human takeover messages while open on Chat tab
  useEffect(() => {
    if (!open || hubTab !== 'chat') return;
    let alive = true;
    const pull = async () => {
      // Never overwrite optimistic user bubble while a send request is in flight!
      if (chatSendingRef.current) return;
      try {
        const r = await fetch(`/api/store-chat/session/${encodeURIComponent(chatSessionId)}`);
        if (!r.ok || !alive || chatSendingRef.current) return;
        const d = await r.json();
        if (d?.session && alive && !chatSendingRef.current) {
          setChatHumanActive(!!d.session.humanTakeover);
          setChatAgentName(d.session.assignedAgent || '');
          if (Array.isArray(d.session.messages) && d.session.messages.length > 0) {
            if (!chatHydratedRef.current) {
              const latest = d.session.messages[d.session.messages.length - 1];
              if (latest?.id) lastPlayedVoiceIdRef.current = latest.id;
              chatHydratedRef.current = true;
            }
            setChatMsgs((prev) => {
              const nextMsgs = d.session.messages;
              if (prev.length === nextMsgs.length && prev[prev.length - 1]?.id === nextMsgs[nextMsgs.length - 1]?.id) {
                return prev;
              }
              return nextMsgs;
            });
          }
        }
      } catch (_) {}
    };
    pull();
    const iv = setInterval(pull, 3200);
    return () => { alive = false; clearInterval(iv); };
  }, [open, hubTab, chatSessionId]);

  useEffect(() => {
    if (hubTab === 'chat' && open) {
      const lastId = chatMsgs[chatMsgs.length - 1]?.id || '';
      const scrollKey = `${chatMsgs.length}:${lastId}:${chatSending ? 1 : 0}`;
      if (scrollKey !== lastChatScrollKeyRef.current) {
        lastChatScrollKeyRef.current = scrollKey;
        setTimeout(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, 60);
      }
    }
  }, [chatMsgs, chatSending, hubTab, open]);

  // Auto-play ONLY newly received Saika AI / Agent voice messages while visitor has chat open & unmuted
  useEffect(() => {
    if (!open || hubTab !== 'chat' || !chatMsgs.length) return;
    const latest = chatMsgs[chatMsgs.length - 1];
    if (!chatHydratedRef.current) {
      if (latest?.id) lastPlayedVoiceIdRef.current = latest.id;
      chatHydratedRef.current = true;
      return;
    }
    if (chatVoiceMuted) return;
    if (latest && (latest.role === 'ai' || latest.role === 'agent') && latest.audioUrl && latest.autoPlay !== false && latest.id !== lastPlayedVoiceIdRef.current) {
      lastPlayedVoiceIdRef.current = latest.id;
      try {
        const a = new Audio(latest.audioUrl);
        a.play().catch(() => {});
      } catch (_) {}
    }
  }, [chatMsgs, open, hubTab, chatVoiceMuted]);

  const sendStoreChat = async (overrideText?: string, voiceOpts?: { audioUrl?: string; audioDuration?: number }) => {
    const txt = (overrideText !== undefined ? overrideText : chatInput).trim();
    const imgToSend = overrideText !== undefined ? '' : chatImagePreview;
    const audUrl = voiceOpts?.audioUrl || '';
    if ((!txt && !imgToSend && !audUrl) || chatSending || chatSendingRef.current) return;

    if (overrideText === undefined) {
      setChatInput('');
      setChatImagePreview('');
    }
    const optimistic = {
      id: `local_${Date.now()}`,
      role: 'user',
      text: txt || (audUrl ? (language === 'bn' ? '🎤 ভয়েস মেসেজ' : '🎤 Voice message') : (language === 'bn' ? 'ছবি পাঠানো হয়েছে' : 'Image sent')),
      imagePreview: imgToSend || undefined,
      audioUrl: audUrl || undefined,
      audioDuration: voiceOpts?.audioDuration || undefined,
      ts: Date.now()
    };
    setChatMsgs((prev) => [...prev, optimistic]);
    chatSendingRef.current = true;
    setChatSending(true);

    try {
      const ctx = getCurrentPageProductContext();
      const resp = await fetch('/api/store-chat/message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: chatSessionId,
          visitorId,
          message: txt,
          imageDataUrl: imgToSend || undefined,
          audioUrl: audUrl || undefined,
          audioDuration: voiceOpts?.audioDuration || undefined,
          visitorName: callerName.trim() || undefined,
          visitorPhone: callerPhone.trim() || undefined,
          pageUrl: ctx.pageUrl,
          productSlug: ctx.slug,
          productName: ctx.productName,
          lang: conciergeLang
        })
      });
      const data = await resp.json();
      if (resp.ok && data?.ok) {
        if (Array.isArray(data.messages)) setChatMsgs(data.messages);
        setChatHumanActive(!!data.humanTakeover);
        if (data.assignedAgent) setChatAgentName(data.assignedAgent);
      } else {
        setChatMsgs((prev) => [...prev, {
          id: `err_${Date.now()}`,
          role: 'sys',
          text: data?.error || (language === 'bn' ? 'দুঃখিত, এই মুহূর্তে উত্তর দেওয়া সম্ভব হয়নি। আবার চেষ্টা করুন।' : 'Sorry, unable to respond right now. Please try again.'),
          ts: Date.now()
        }]);
      }
    } catch (_) {
      setChatMsgs((prev) => [...prev, {
        id: `err_${Date.now()}`,
        role: 'sys',
        text: language === 'bn' ? 'নেটওয়ার্ক সংযোগে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।' : 'Network error. Please try again.',
        ts: Date.now()
      }]);
    } finally {
      chatSendingRef.current = false;
      setChatSending(false);
    }
  };

  const handleChatImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 820;
          const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
          setChatImagePreview(canvas.toDataURL('image/jpeg', 0.76));
        } catch (_) {
          if (typeof reader.result === 'string') setChatImagePreview(reader.result);
        }
      };
      if (typeof reader.result === 'string') img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const toggleVoiceToText = () => {
    if (voiceListening && speechRecRef.current) {
      try { speechRecRef.current.stop(); } catch (_) {}
      setVoiceListening(false);
      return;
    }
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      alert(language === 'bn' ? 'আপনার ব্রাউজারে বাংলা ভয়েস টাইপিং সাপোর্ট করে না। অনুগ্রহ করে টাইপ করুন অথবা ফ্রি কল করুন।' : 'Voice typing is not supported in this browser.');
      return;
    }
    try {
      const rec = new SR();
      rec.lang = conciergeLang === 'bn' ? 'bn-BD' : 'en-US';
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (ev: any) => {
        const transcript = ev?.results?.[0]?.[0]?.transcript || '';
        if (transcript) {
          setChatInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
        }
      };
      rec.onerror = () => setVoiceListening(false);
      rec.onend = () => setVoiceListening(false);
      speechRecRef.current = rec;
      setVoiceListening(true);
      rec.start();
    } catch (_) {
      setVoiceListening(false);
    }
  };

  const startVisitorVoiceNote = async () => {
    if (chatRecActive || chatSending || chatVoiceUploading) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mr = new MediaRecorder(stream);
      chatRecChunksRef.current = [];
      chatRecCancelRef.current = false;
      chatRecStartAtRef.current = Date.now();
      mr.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chatRecChunksRef.current.push(ev.data); };
      mr.onstop = async () => {
        stream.getTracks().forEach((tr) => tr.stop());
        clearInterval(chatRecTimerRef.current);
        setChatRecActive(false);
        const dur = Math.max(1, Math.round((Date.now() - chatRecStartAtRef.current) / 1000));
        setChatRecSec(0);
        if (chatRecCancelRef.current || chatRecChunksRef.current.length === 0) return;
        const blob = new Blob(chatRecChunksRef.current, { type: mr.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onloadend = async () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          if (!dataUrl) return;
          setChatVoiceUploading(true);
          try {
            const up = await fetch('/api/voice/upload-public', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ dataUrl }),
            });
            const ud = await up.json();
            if (ud?.ok && ud.url) {
              setChatVoiceUploading(false);
              await sendStoreChat('', { audioUrl: ud.url, audioDuration: ud.durationSec || dur });
            } else {
              setChatVoiceUploading(false);
            }
          } catch (_) {
            setChatVoiceUploading(false);
          }
        };
        reader.readAsDataURL(blob);
      };
      chatMediaRecRef.current = mr;
      mr.start();
      setChatRecActive(true);
      setChatRecSec(0);
      chatRecTimerRef.current = setInterval(() => setChatRecSec(Math.floor((Date.now() - chatRecStartAtRef.current) / 1000)), 500);
    } catch (_) {
      alert(language === 'bn' ? 'ভয়েস মেসেজ পাঠাতে ব্রাউজারে মাইক্রোফোন Allow করুন।' : 'Please allow microphone access to send a voice note.');
    }
  };

  const stopVisitorVoiceNote = (cancel = false) => {
    chatRecCancelRef.current = cancel;
    try { chatMediaRecRef.current?.stop(); } catch (_) {}
  };

  const runOrderTrack = async () => {
    const q = trackQuery.trim();
    if (!q || trackBusy) return;
    setTrackBusy(true);
    setTrackErr('');
    try {
      const r = await fetch('/api/store-chat/track-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: q })
      });
      const d = await r.json();
      if (!r.ok || !d.ok) {
        setTrackErr(d.error || (language === 'bn' ? 'অর্ডার খুঁজে পাওয়া যায়নি।' : 'Order not found.'));
        setTrackResults([]);
      } else {
        setTrackResults(Array.isArray(d.orders) ? d.orders : []);
      }
    } catch (_) {
      setTrackErr(language === 'bn' ? 'সার্ভারে সংযোগ করা যায়নি।' : 'Connection failed.');
    } finally {
      setTrackBusy(false);
    }
  };

  const submitCallbackRequest = async () => {
    const ph = callerPhone.trim();
    if (!ph || cbBusy) {
      setCbResult({ ok: false, msg: language === 'bn' ? 'অনুগ্রহ করে আপনার ১১ ডিজিটের মোবাইল নম্বর দিন।' : 'Please enter your mobile number.' });
      return;
    }
    setCbBusy(true);
    setCbResult(null);
    try {
      const ctx = getCurrentPageProductContext();
      const r = await fetch('/api/store-chat/callback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: callerName.trim() || 'Website Visitor',
          phone: ph,
          topic: callDept,
          productName: ctx.productName,
          pageUrl: ctx.pageUrl
        })
      });
      const d = await r.json();
      if (r.ok && d.ok) {
        setCbResult({ ok: true, msg: d.message || (language === 'bn' ? 'কলব্যাক রিকোয়েস্ট রিসিভ হয়েছে!' : 'Callback requested!') });
      } else {
        setCbResult({ ok: false, msg: d.error || (language === 'bn' ? 'সঠিক নম্বর দিন (01XXXXXXXXX)।' : 'Invalid mobile number.') });
      }
    } catch (_) {
      setCbResult({ ok: false, msg: language === 'bn' ? 'নেটওয়ার্ক সমস্যা হয়েছে।' : 'Network error.' });
    } finally {
      setCbBusy(false);
    }
  };

  useEffect(() => {
    const onOpenSaika = () => {
      setOpen(true);
      setCallMode(true);
      setCallState('form');
      setCallErr('');
      setShowTooltip(false);
      setChatyOpen(false);
      startAiVisitorCallRef.current?.();
    };
    window.addEventListener('open-saika-ai-call', onOpenSaika);
    const onGlobalTelClick = (e: MouseEvent) => {
      if (!/^\/(?:page|landing|p)\//i.test(window.location.pathname || '')) return;
      const t = e.target as HTMLElement | null;
      const telEl = t?.closest('a[href^="tel:"]') as HTMLElement | null;
      if (telEl && !telEl.hasAttribute('data-direct-tel') && !telEl.closest('.secrate-smart-wa-wrap')) {
        e.preventDefault();
        e.stopPropagation();
        onOpenSaika();
      }
    };
    document.addEventListener('click', onGlobalTelClick, true);
    return () => {
      window.removeEventListener('open-saika-ai-call', onOpenSaika);
      document.removeEventListener('click', onGlobalTelClick, true);
    };
  }, [callerName, callerPhone]);

  // WhatsApp call links prepare the answer screen. Starting media on page load
  // is unreliable on mobile browsers because microphone/audio access needs a tap.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const sp = new URLSearchParams(window.location.search);
      const isCallTrigger = sp.get('call') === '1' || sp.get('livecall') === '1' || (window.location.hash && window.location.hash.toLowerCase().includes('call'));
      if (isCallTrigger) {
        const qp = (sp.get('phone') || sp.get('p') || '').trim();
        const qn = (sp.get('name') || '').trim();
        if (qp) {
          setCallerPhone(qp);
          try { localStorage.setItem('visitor_caller_phone', qp); } catch (_) {}
        }
        if (qn) {
          setCallerName(qn);
          try { localStorage.setItem('visitor_caller_name', qn); } catch (_) {}
        }
        setOpen(true);
        setCallMode(true);
        setCallState('form');
        setCallErr('');
        setIncomingAiCall(true);
        setShowTooltip(false);
        setChatyOpen(false);
      }
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (callState === 'connected') {
      callTimerRef.current = setInterval(() => setCallSecs((s) => s + 1), 1000);
    } else {
      if (callTimerRef.current) clearInterval(callTimerRef.current);
    }
    return () => { if (callTimerRef.current) clearInterval(callTimerRef.current); };
  }, [callState]);

  const liveConnectTimerRef = useRef<any>(null);
  const aiSummaryForTransferRef = useRef<string>('');

  useEffect(() => {
    const recent = aiTurns.filter((t) => t.role === 'user' || t.role === 'ai').slice(-3).map((t) => `${t.role === 'user' ? 'কাস্টমার' : 'সাইকা'}: ${t.text}`).join(' / ');
    if (recent) aiSummaryForTransferRef.current = recent.slice(0, 240);
  }, [aiTurns]);

  useEffect(() => {
    return () => {
      if (liveConnectTimerRef.current) clearTimeout(liveConnectTimerRef.current);
      try { sessionRef.current?.terminate(); } catch (_) {}
      try { uaRef.current?.stop(); } catch (_) {}
    };
  }, []);

  const stopLiveCall = (skipRating = false) => {
    const prevSecs = callSecs;
    if (liveConnectTimerRef.current) {
      clearTimeout(liveConnectTimerRef.current);
      liveConnectTimerRef.current = null;
    }
    setHumanFallbackSecs(null);
    const sess = sessionRef.current;
    const ua = uaRef.current;
    sessionRef.current = null;
    uaRef.current = null;
    try { window.speechSynthesis?.cancel(); } catch (_) {}
    if (callQueueRef.current?.ticketId) {
      fetch('/api/calls/queue/leave', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticketId: callQueueRef.current.ticketId, visitorId })
      }).catch(() => {});
      callQueueRef.current = null;
    }
    setCallQueueInfo(null);
    setCoBrowseCards([]);
    setCallQuality({ level: 'good', rttMs: null, reconnecting: false });
    fetch('/api/calls/visitor-cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ visitorId })
    }).catch(() => {});
    if (sess) {
      try { sess.terminate(); } catch (_) {}
    }
    if (ua) {
      setTimeout(() => {
        try { ua.stop(); } catch (_) {}
      }, 450);
    }
    setCallState('form');
    setCallSecs(0);
    setCallMuted(false);
    if (!skipRating && prevSecs >= 5) {
      setPostCallRating({ callType: 'human', duration: prevSecs, rating: 0, comment: '', submitted: false, submitting: false });
    }
  };

  // Smart 15-Second Auto-Fallback to Saika AI when human agents don't answer (Zero Missed Calls)
  useEffect(() => {
    if (callState !== 'ringing' || !canUseAiCall) {
      setHumanFallbackSecs(null);
      return;
    }
    let rem = 15;
    setHumanFallbackSecs(rem);
    const iv = setInterval(() => {
      rem -= 1;
      if (rem <= 0) {
        clearInterval(iv);
        setHumanFallbackSecs(null);
        stopLiveCall(true);
        setCallErr('');
        setTimeout(() => startAiVisitorCallRef.current?.(), 220);
      } else {
        setHumanFallbackSecs(rem);
      }
    }, 1000);
    return () => clearInterval(iv);
  }, [callState, canUseAiCall]);

  // Live In-Call Co-Browsing Poll (Admin pushes Product / Coupon / Payment / Order cards right onto caller screen)
  useEffect(() => {
    if (callState !== 'connected' || !visitorId) return;
    coBrowseLastTsRef.current = Date.now() - 5000;
    const poll = async () => {
      try {
        const r = await fetch(`/api/calls/co-browse/poll?visitorId=${encodeURIComponent(visitorId)}&after=${coBrowseLastTsRef.current}`).then((x) => x.json());
        if (Array.isArray(r?.events) && r.events.length > 0) {
          const maxTs = Math.max(...r.events.map((e: any) => Number(e.ts || 0)));
          if (maxTs > coBrowseLastTsRef.current) coBrowseLastTsRef.current = maxTs;
          setCoBrowseCards((prev) => [...r.events, ...prev].slice(0, 4));
          // Auto-open call drawer if minimized so customer immediately sees pushed Product / Payment / Order card
          setOpen(true);
          setHubTab('call');
        }
      } catch (_) {}
    };
    const iv = setInterval(poll, 2000);
    poll();
    return () => clearInterval(iv);
  }, [callState, visitorId]);

  // Live Call Quality Signal Meter (RTT + Auto ICE Restart on temporary network drops)
  useEffect(() => {
    if (callState !== 'connected') return;
    const pc: any = sessionRef.current?.connection;
    if (!pc) return;
    const onIceState = () => {
      const st = pc.iceConnectionState;
      if (st === 'disconnected') {
        setCallQuality((prev) => ({ ...prev, level: 'weak', reconnecting: true }));
        try { pc.restartIce?.(); } catch (_) {}
      } else if (st === 'connected' || st === 'completed') {
        setCallQuality((prev) => ({ ...prev, reconnecting: false }));
      }
    };
    pc.addEventListener?.('iceconnectionstatechange', onIceState);
    const iv = setInterval(async () => {
      try {
        const stats = await pc.getStats?.();
        if (!stats) return;
        let rttMs: number | null = null;
        stats.forEach((rep: any) => {
          if (rep.type === 'candidate-pair' && (rep.selected || rep.state === 'succeeded') && typeof rep.currentRoundTripTime === 'number') {
            rttMs = Math.round(rep.currentRoundTripTime * 1000);
          }
        });
        if (rttMs !== null) {
          const level = rttMs < 220 ? 'good' : rttMs < 450 ? 'fair' : 'weak';
          setCallQuality((prev) => ({ ...prev, level, rttMs }));
        }
      } catch (_) {}
    }, 2500);
    return () => {
      clearInterval(iv);
      pc.removeEventListener?.('iceconnectionstatechange', onIceState);
    };
  }, [callState]);

  const submitPostCallRating = async (stars: number, customComment?: string) => {
    if (!postCallRating || postCallRating.submitting || postCallRating.submitted) return;
    const commentText = customComment !== undefined ? customComment : postCallRating.comment;
    setPostCallRating((prev) => prev ? { ...prev, rating: stars, submitting: true } : prev);
    try {
      await fetch('/api/calls/rate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          rating: stars,
          comment: commentText,
          visitorId,
          phone: callerPhone.trim(),
          name: callerName.trim() || 'Website Visitor',
          callType: postCallRating.callType,
          duration: postCallRating.duration
        })
      });
    } catch (_) {}
    setPostCallRating((prev) => prev ? { ...prev, rating: stars, submitting: false, submitted: true } : prev);
    setTimeout(() => setPostCallRating(null), 3200);
  };

  const startLiveCall = async (isTransfer: any = false) => {
    const forceTransfer = isTransfer === true;
    // Prevent duplicate concurrent SIP sessions on double-click
    if (sessionRef.current) {
      try { sessionRef.current.terminate(); } catch (_) {}
      sessionRef.current = null;
    }
    if (uaRef.current) {
      try { uaRef.current.stop(); } catch (_) {}
      uaRef.current = null;
    }
    if (liveConnectTimerRef.current) {
      clearTimeout(liveConnectTimerRef.current);
      liveConnectTimerRef.current = null;
    }
    setCallErr('');
    let liveIceServers: any[] = [{ urls: 'stun:stun.l.google.com:19302' }];
    try {
      const cfgRes = await fetch('/api/ai-call/config?_=' + Date.now()).then((r) => r.json()).catch(() => null);
      if (Array.isArray(cfgRes?.iceServers) && cfgRes.iceServers.length > 0) {
        liveIceServers = cfgRes.iceServers;
      }
      if (cfgRes?.supportPhone && !aiCfg.supportPhone) {
        setAiCfg((prev) => ({ ...prev, supportPhone: String(cfgRes.supportPhone || '') }));
      }
      if (!forceTransfer && cfgRes && cfgRes.adminOnline === false) {
        triggerDirectPhoneFallback();
        return;
      }
    } catch (_) {}
    setCallState('connecting');
    setCallSecs(0);
    setHumanAudioMode('speaker');
    const pageCtx = buildCurrentPageContext();
    const curProd = getCurrentPageProductContext();
    const smartContextPayload = {
      productName: curProd.productName || (pageCtx.productSlug ? pageCtx.productSlug.replace(/-/g, ' ') : ''),
      landingSlug: pageCtx.landingSlug || '',
      cartSummary: pageCtx.cartSummary || '',
      currentPage: curProd.pageUrl || pageCtx.pageUrl || '',
      aiSummary: forceTransfer ? aiSummaryForTransferRef.current : ''
    };
    try {
      const conn: any = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
      const netType = conn ? (conn.type && conn.type !== 'unknown' ? conn.type : conn.effectiveType || '') : '';
      let earlyAddr = '';
      try {
        const addrEl = document.querySelector('textarea[name="address"], input[name="address"], textarea[placeholder*="ঠিকানা"], input[placeholder*="ঠিকানা"]') as HTMLInputElement;
        if (addrEl?.value) earlyAddr = addrEl.value.trim();
      } catch (_) {}
      const qRes = await fetch('/api/calls/queue/join', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ visitorId, name: callerName.trim() || 'Website Visitor', phone: callerPhone.trim(), address: earlyAddr, dept: callDept, networkType: netType, ...smartContextPayload })
      }).then((r) => r.json()).catch(() => null);
      if (qRes?.ticketId) {
        callQueueRef.current = qRes;
        setCallQueueInfo(qRes);
        try {
          if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
            window.speechSynthesis.cancel();
            const qMsg = isBn
              ? `${brand} কল সেন্টারে স্বাগতম। আপনার সিরিয়াল নম্বর ${parseInt(qRes.serialNumber, 10)}। ${qRes.aheadCount > 0 ? `আপনার সামনে ${qRes.aheadCount} জন অপেক্ষায় আছেন। ` : ''}অনুগ্রহ করে লাইনে থাকুন, আমাদের প্রতিনিধি এখনই যুক্ত হচ্ছেন।`
              : `Welcome to ${brand} Call Center. Your serial number is ${parseInt(qRes.serialNumber, 10)}. Please stay on the line.`;
            const u = new SpeechSynthesisUtterance(qMsg);
            u.lang = isBn ? 'bn-BD' : 'en-US';
            window.speechSynthesis.speak(u);
          }
        } catch (_) {}
      }
    } catch (_) {}
    try {
      const JsSIPMod = await import('jssip');
      const JsSIP = JsSIPMod.default || JsSIPMod;
      const curHost = (typeof window !== 'undefined' ? window.location.hostname : '').toLowerCase().replace(/^www\./, '');
      const isSecrateDomain = curHost === 'secrate.shop' || curHost.endsWith('.secrate.shop') || curHost === 'secrate.site';
      const isMetrromaDomain = curHost === 'metrroma.com' || curHost.endsWith('.metrroma.com') || curHost === 'metromaa.com';
      const sipDomain = (isSecrateDomain || isMetrromaDomain) ? 'secrate.shop' : 'timingboost.xyz';
      const sipGuestPass = (isSecrateDomain || isMetrromaDomain) ? 'SecGuest#2026!' : 'TbGuest#2026!';
      const sipQueueExt = isMetrromaDomain ? '601' : '600';
      const socket = new JsSIP.WebSocketInterface(`wss://${sipDomain}/ws`);
      const safeName = callerName.trim().replace(/["\r\n()]/g, '') || 'Visitor';
      const safePhone = callerPhone.trim().replace(/["\r\n()]/g, '');
      const displayLabel = safePhone ? `${safeName} [${callDept}] (${safePhone})` : `${safeName} [${callDept}]`;

      const ua = new JsSIP.UA({
        sockets: [socket],
        uri: `sip:guest@${sipDomain}`,
        password: sipGuestPass,
        display_name: displayLabel,
        register: true,
        session_timers: false
      });
      uaRef.current = ua;

      let hasDialed = false;
      liveConnectTimerRef.current = setTimeout(() => {
        if (!hasDialed && uaRef.current === ua) {
          try { ua.stop(); } catch (_) {}
          uaRef.current = null;
          triggerDirectPhoneFallback(isBn ? 'কল সার্ভারে সংযোগে বিলম্ব হয়েছে — সরাসরি ফোনে কল করুন।' : 'Call server timeout — please call directly.');
        }
      }, 12000);

      ua.on('registered', () => {
        if (hasDialed) return;
        hasDialed = true;
        if (liveConnectTimerRef.current) {
          clearTimeout(liveConnectTimerRef.current);
          liveConnectTimerRef.current = null;
        }
        setCallState('ringing');

        let draftAddr = '';
        let draftNm = callerName.trim();
        let draftPh = callerPhone.trim();
        try {
          if (!draftNm) {
            const el = document.querySelector('input[name="name"], input[placeholder*="নাম"], input[id*="name"]') as HTMLInputElement;
            if (el?.value) draftNm = el.value.trim();
          }
          if (!draftPh) {
            const el = document.querySelector('input[name="phone"], input[placeholder*="ফোন"], input[id*="phone"]') as HTMLInputElement;
            if (el?.value) draftPh = el.value.trim();
          }
          const addrEl = document.querySelector('textarea[name="address"], input[name="address"], textarea[placeholder*="ঠিকানা"], input[placeholder*="ঠিকানা"]') as HTMLInputElement;
          if (addrEl?.value) draftAddr = addrEl.value.trim();
        } catch (_) {}

        const conn2: any = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
        const netType2 = conn2 ? (conn2.type && conn2.type !== 'unknown' ? conn2.type : conn2.effectiveType || '') : '';
        fetch('/api/calls/visitor-ring', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            visitorId,
            name: draftNm || 'Website Visitor',
            phone: draftPh,
            address: draftAddr,
            dept: callDept,
            networkType: netType2,
            serialNumber: callQueueRef.current?.serialNumber || null,
            ...smartContextPayload
          })
        }).catch(() => {});
        const session = ua.call(`sip:${sipQueueExt}@${sipDomain}`, {
          mediaConstraints: {
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true
            },
            video: false
          },
          pcConfig: { iceServers: liveIceServers },
          eventHandlers: {
            progress: () => setCallState('ringing'),
            accepted: () => {
              try { window.speechSynthesis?.cancel(); } catch (_) {}
              if (callQueueRef.current?.ticketId) {
                fetch('/api/calls/queue/leave', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticketId: callQueueRef.current.ticketId, visitorId }) }).catch(() => {});
              }
              setCallState('connected');
            },
            confirmed: () => {
              try { window.speechSynthesis?.cancel(); } catch (_) {}
              setCallState('connected');
            },
            ended: () => stopLiveCall(),
            failed: (ev: any) => {
              if (liveConnectTimerRef.current) {
                clearTimeout(liveConnectTimerRef.current);
                liveConnectTimerRef.current = null;
              }
              if (uaRef.current) {
                try { uaRef.current.stop(); } catch (_) {}
                uaRef.current = null;
              }
              sessionRef.current = null;
              fetch('/api/calls/visitor-missed', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ visitorId, name: callerName.trim() || 'Website Visitor', phone: callerPhone.trim() || 'Guest' })
              }).catch(() => {});
              const causeStr = String(ev?.cause || '');
              const wasRejectedOrBusy = ev?.originator === 'remote' || /busy|reject|declin|terminat|unavailable/i.test(causeStr);
              if (wasRejectedOrBusy) {
                const busyMsg = isBn
                  ? 'এই মুহূর্তে আমাদের প্রতিনিধি ব্যস্ত আছেন। অনুগ্রহ করে কিছুক্ষণ পর আবার চেষ্টা করুন।'
                  : 'Our representative is currently busy. Please try again shortly.';
                setCallErr(busyMsg);
                setCallState('form');
                try {
                  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    const u = new SpeechSynthesisUtterance(busyMsg);
                    u.lang = isBn ? 'bn-BD' : 'en-US';
                    window.speechSynthesis.speak(u);
                  }
                } catch (_) {}
                return;
              }
              triggerDirectPhoneFallback(isBn ? 'এই মুহূর্তে কোনো প্রতিনিধি অনলাইনে নেই — সরাসরি ফোনে কল করুন।' : 'No agent available — opening direct phone call.');
            }
          }
        });
        sessionRef.current = session;
        let iceReadyDone = false;
        let iceTimer: any = null;
        session.on?.('icecandidate', (ev: any) => {
          if (iceReadyDone) return;
          const cand = ev?.candidate?.candidate || '';
          if (cand.includes('relay')) {
            iceReadyDone = true;
            if (iceTimer) clearTimeout(iceTimer);
            try { ev.ready(); } catch (_) {}
          } else if (cand.includes('srflx')) {
            if (iceTimer) clearTimeout(iceTimer);
            iceTimer = setTimeout(() => {
              if (iceReadyDone) return;
              iceReadyDone = true;
              try { ev.ready(); } catch (_) {}
            }, 450);
          } else if (!iceTimer) {
            iceTimer = setTimeout(() => {
              if (iceReadyDone) return;
              iceReadyDone = true;
              try { ev.ready(); } catch (_) {}
            }, 1400);
          }
        });
        const bindRemotePc = (pc: any) => {
          if (!pc) return;
          const attach = (rStream: MediaStream) => {
            if (remoteAudioRef.current) {
              remoteAudioRef.current.srcObject = rStream;
              remoteAudioRef.current.muted = false;
              remoteAudioRef.current.volume = 1.0;
              remoteAudioRef.current.play().catch(() => {});
            }
          };
          const tracks = pc.getReceivers?.().map((r: any) => r.track).filter((t: any) => t && t.kind === 'audio') || [];
          if (tracks.length > 0) attach(new MediaStream(tracks));
          pc.addEventListener('track', (ev: any) => {
            attach(ev.streams?.[0] || new MediaStream([ev.track]));
          });
        };
        if (session?.connection) bindRemotePc(session.connection);
        session?.on?.('peerconnection', (e: any) => { if (e?.peerconnection) bindRemotePc(e.peerconnection); });
      });

      ua.on('registrationFailed', () => {
        if (liveConnectTimerRef.current) { clearTimeout(liveConnectTimerRef.current); liveConnectTimerRef.current = null; }
        if (uaRef.current === ua) { try { ua.stop(); } catch (_) {} uaRef.current = null; }
        triggerDirectPhoneFallback(isBn ? 'কল সার্ভারে সংযোগ করা যায়নি — সরাসরি ফোনে কল করুন।' : 'Could not connect to call server.');
      });

      ua.on('disconnected', () => {
        if (!hasDialed && uaRef.current === ua) {
          if (liveConnectTimerRef.current) { clearTimeout(liveConnectTimerRef.current); liveConnectTimerRef.current = null; }
          try { ua.stop(); } catch (_) {}
          uaRef.current = null;
          triggerDirectPhoneFallback(isBn ? 'কল সার্ভারের সাথে সংযোগ বিচ্ছিন্ন হয়েছে।' : 'Call server disconnected.');
        }
      });

      ua.start();
    } catch (e: any) {
      if (liveConnectTimerRef.current) { clearTimeout(liveConnectTimerRef.current); liveConnectTimerRef.current = null; }
      setCallErr(e?.message || 'Microphone or WebRTC error');
      setCallState('error');
    }
  };
  startLiveCallRef.current = startLiveCall;

  useEffect(() => {
    getSettings().then((s) => {
      const wa = s.whatsapp || s.phone || '';
      setNum(wa);
      setBrand(resolveBrandName(s.storeName));
    }).catch(() => {});
  }, []);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (cardRef.current && !cardRef.current.contains(e.target as Node)) {
        const toggleBtn = document.getElementById('secrate-wa-toggle-btn');
        const callBtn = document.getElementById('secrate-free-call-btn');
        if ((toggleBtn && toggleBtn.contains(e.target as Node)) || (callBtn && callBtn.contains(e.target as Node))) return;
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!num && !open) return null;

  const defaultMsg = isBn 
    ? `আসসালামু আলাইকুম ${brand}, আমার একটি জিজ্ঞাসা আছে।`
    : `Hello ${brand}! I have an inquiry.`;

  const handleSend = (customText?: string) => {
    const msgToSend = (customText || text || defaultMsg).trim();
    const url = `https://wa.me/${clean}?text=${encodeURIComponent(msgToSend)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    setOpen(false);
  };

  const quickOptions = [
    {
      id: 'track',
      icon: '📦',
      label: isBn ? 'অর্ডার ট্র্যাকিং ও ডেলিভারি স্ট্যাটাস' : 'Track Order / Delivery Status',
      msg: isBn
        ? `আসসালামু আলাইকুম ${brand}, আমি আমার অর্ডারের ডেলিভারি স্ট্যাটাস জানতে চাই। আমার অর্ডার আইডি / ফোন নম্বর:`
        : `Hello ${brand}, I would like to check the tracking status of my order. My Order ID / Phone:`,
    },
    {
      id: 'skin',
      icon: '✨',
      label: isBn ? 'স্কিনকেয়ার ও প্রোডাক্ট পরামর্শ' : 'Skincare & Product Advice',
      msg: isBn
        ? `আসসালামু আলাইকুম ${brand}, আমার ত্বকের জন্য উপযুক্ত প্রোডাক্ট নির্বাচনে পরামর্শ প্রয়োজন।`
        : `Hello ${brand}, I would like some advice on choosing the best product for my skin.`,
    },
    {
      id: 'privacy',
      icon: '🔒',
      label: isBn ? 'গোপনীয়তা ও পার্সেল প্যাকেজিং' : 'Discreet & Safe Packaging',
      msg: isBn
        ? `আসসালামু আলাইকুম ${brand}, পার্সেল প্যাকেজিং কতটা গোপনীয় ও সুরক্ষিত থাকে জানতে চাই।`
        : `Hello ${brand}, could you please let me know about your discreet packaging and delivery process?`,
    },
    {
      id: 'order',
      icon: '🛍️',
      label: isBn ? 'হোয়াটসঅ্যাপে সরাসরি অর্ডার' : 'Order Directly via WhatsApp',
      msg: isBn
        ? (route.name === 'product' && route.param 
            ? `আসসালামু আলাইকুম ${brand}, আমি এই প্রোডাক্টটি ("${route.param}") সরাসরি অর্ডার করতে চাই।`
            : `আসসালামু আলাইকুম ${brand}, আমি একটি প্রোডাক্ট সরাসরি হোয়াটসঅ্যাপে অর্ডার করতে চাই।`)
        : (route.name === 'product' && route.param
            ? `Hello ${brand}, I would like to order "${route.param}" directly via WhatsApp.`
            : `Hello ${brand}, I would like to place an order directly via WhatsApp.`),
    },
    {
      id: 'agent',
      icon: '💬',
      label: isBn ? 'সরাসরি প্রতিনিধির সাথে কথা' : 'Speak with Support Representative',
      msg: isBn
        ? `আসসালামু আলাইকুম ${brand}, আমি সরাসরি কাস্টমার সাপোর্ট টিমের সাথে কথা বলতে চাই।`
        : `Hello ${brand}, I would like to speak directly with a customer care representative.`,
    },
  ];

  const currentProdCtx = getCurrentPageProductContext();
  const isCallInProgress = aiCallStatus !== 'idle' || (callState !== 'form' && callState !== 'error');

  const intentChips: { key: 'Order' | 'Tracking' | 'Advice' | 'Support'; bn: string; en: string }[] = [
    { key: 'Order', bn: 'নতুন অর্ডার', en: 'New Order' },
    { key: 'Tracking', bn: 'ডেলিভারি ট্র্যাক', en: 'Track Order' },
    { key: 'Advice', bn: 'প্রোডাক্ট পরামর্শ', en: 'Product Advice' },
    { key: 'Support', bn: 'সাপোর্ট', en: 'Support' },
  ];

  const chatQuickChips = [
    ...(currentProdCtx.productName
      ? [{ label: isBn ? `"${currentProdCtx.productName.slice(0, 22)}…" দাম ও অফার` : `Price & offer for this item`, prompt: isBn ? `আমি "${currentProdCtx.productName}" প্রোডাক্টটি দেখছি। এর দাম, অফার এবং কীভাবে অর্ডার করব জানাবেন?` : `Tell me price, offers and how to order "${currentProdCtx.productName}".` }]
      : []),
    { label: isBn ? 'সেরা প্রোডাক্ট দেখান' : 'Best Sellers', prompt: isBn ? 'আপনাদের সবচেয়ে জনপ্রিয় সেরা প্রোডাক্টগুলো দামসহ দেখান।' : 'Show me your most popular best-selling products with prices.' },
    { label: isBn ? 'ডেলিভারি চার্জ কত?' : 'Delivery Charge', prompt: isBn ? 'ঢাকা ও ঢাকার বাইরে ডেলিভারি চার্জ কত এবং কতদিনে পাব?' : 'What are the delivery charges and delivery time?' },
    { label: isBn ? 'অর্ডার করতে চাই' : 'Place Order', prompt: isBn ? 'আমি একটি প্রোডাক্ট অর্ডার করতে চাই, কীভাবে অর্ডার করব?' : 'I want to place an order. How can I order?' },
  ];

  const trackSteps = [
    { bn: 'রিসিভড', en: 'Received' },
    { bn: 'কনফার্মড', en: 'Confirmed' },
    { bn: 'কুরিয়ারে', en: 'Shipped' },
    { bn: 'ডেলিভারড', en: 'Delivered' },
  ];

  return (
    <div className="secrate-smart-wa-wrap">
      <style>{`
        @keyframes concLivePing {
          0%, 100% { transform: scale(1); opacity: 0.75; }
          50% { transform: scale(1.85); opacity: 0; }
        }
        @keyframes concSheen {
          0% { transform: translateX(-140%) skewX(-22deg); }
          100% { transform: translateX(260%) skewX(-22deg); }
        }
        .conc-saika-btn {
          position: relative;
          overflow: hidden;
          transition: transform 0.22s cubic-bezier(.22,1,.36,1), box-shadow 0.22s ease, border-color 0.22s ease !important;
        }
        .conc-saika-btn::after {
          content: '';
          position: absolute;
          top: 0;
          left: 0;
          width: 44%;
          height: 100%;
          background: linear-gradient(90deg, transparent, rgba(249,228,168,0.16), transparent);
          transform: translateX(-140%) skewX(-22deg);
          pointer-events: none;
        }
        .conc-saika-btn:hover {
          transform: translateY(-1.5px);
          border-color: rgba(246, 220, 147, 0.72) !important;
          box-shadow: 0 18px 38px rgba(0, 0, 0, 0.56), 0 0 34px rgba(212, 175, 55, 0.22), inset 0 1px 0 rgba(255, 238, 186, 0.36) !important;
        }
        .conc-saika-btn:hover::after {
          animation: concSheen 0.9s ease forwards;
        }
        .conc-saika-btn:active { transform: translateY(0px) scale(0.99); }
        .conc-human-btn {
          transition: transform 0.22s cubic-bezier(.22,1,.36,1), box-shadow 0.22s ease, border-color 0.22s ease !important;
        }
        .conc-human-btn:hover {
          transform: translateY(-1.5px);
          border-color: rgba(52, 211, 153, 0.5) !important;
          box-shadow: 0 14px 32px rgba(0, 0, 0, 0.45), 0 0 24px rgba(16, 185, 129, 0.16), inset 0 1px 0 rgba(110, 231, 183, 0.24) !important;
        }
        .conc-human-btn:active { transform: translateY(0px) scale(0.99); }
        .conc-util-btn {
          transition: background 0.18s ease, color 0.18s ease !important;
        }
        .conc-util-btn:hover {
          background: rgba(255, 255, 255, 0.055) !important;
          color: #f8fafc !important;
        }
        .conc-seg-tab {
          transition: all 0.2s cubic-bezier(.22,1,.36,1) !important;
        }
        .conc-seg-tab:hover {
          color: #f6dc93 !important;
        }
        .conc-icon-tile {
          transition: transform 0.16s ease, background 0.16s ease, border-color 0.16s ease !important;
        }
        .conc-icon-tile:hover {
          background: rgba(255, 255, 255, 0.09) !important;
          border-color: rgba(232, 197, 104, 0.32) !important;
          transform: translateY(-1px);
        }
      `}</style>
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />
      <input ref={chatFileRef} type="file" accept="image/*" onChange={handleChatImageSelect} style={{ display: 'none' }} />

      {/* Dynamic Island Floating Mini Call Pill (Browse Store Freely While Talking!) */}
      {isCallInProgress && !open && (
        <div
          style={{
            position: 'fixed',
            top: 12,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10060,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            padding: '7px 10px 7px 13px',
            borderRadius: 999,
            background: 'linear-gradient(135deg, rgba(8,10,16,0.96), rgba(16,17,28,0.96))',
            backdropFilter: 'blur(22px)',
            WebkitBackdropFilter: 'blur(22px)',
            border: '1px solid rgba(232,197,104,0.42)',
            boxShadow: '0 16px 40px rgba(0,0,0,0.65), 0 0 22px rgba(212,175,55,0.16), inset 0 1px 0 rgba(255,235,175,0.2)',
            color: '#fff',
            maxWidth: 'calc(100vw - 20px)'
          }}
        >
          <span style={{ position: 'relative', width: 8, height: 8, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ position: 'absolute', inset: -2, borderRadius: '50%', background: '#34d399', animation: 'concLivePing 1.8s ease-in-out infinite' }} />
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#34d399', boxShadow: '0 0 8px #34d399' }} />
          </span>
          <button
            type="button"
            onClick={() => { setOpen(true); setHubTab('call'); }}
            style={{ background: 'transparent', border: 'none', color: '#fff', display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', padding: 0 }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: '#f6dc93', letterSpacing: '0.01em' }}>
              {aiCallStatus !== 'idle' ? (isBn ? 'সাইকা কল' : 'Saika Live') : (isBn ? 'প্রতিনিধি কল' : 'Live Agent')}
            </span>
            <span style={{ fontSize: 12, fontWeight: 700, fontFamily: 'ui-monospace, SFMono-Regular, monospace', color: '#6ee7b7' }}>
              {aiCallStatus !== 'idle'
                ? `${String(Math.floor(aiSeconds / 60)).padStart(2, '0')}:${String(aiSeconds % 60).padStart(2, '0')}`
                : callState === 'connected'
                ? `${String(Math.floor(callSecs / 60)).padStart(2, '0')}:${String(callSecs % 60).padStart(2, '0')}`
                : (isBn ? 'রিং…' : 'Ring…')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (aiCallStatus !== 'idle') {
                toggleAiVisitorMute();
              } else if (sessionRef.current) {
                if (callMuted) sessionRef.current.unmute({ audio: true });
                else sessionRef.current.mute({ audio: true });
                setCallMuted(!callMuted);
              }
            }}
            style={{
              padding: '4px 10px',
              borderRadius: 999,
              border: '1px solid rgba(255,255,255,0.14)',
              background: (aiCallStatus !== 'idle' ? aiMuted : callMuted) ? 'rgba(245,158,11,0.24)' : 'rgba(255,255,255,0.06)',
              color: '#f1f5f9',
              fontSize: 10.5,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            {(aiCallStatus !== 'idle' ? aiMuted : callMuted) ? (isBn ? 'আনমিউট' : 'Unmute') : (isBn ? 'মিউট' : 'Mute')}
          </button>
          <button
            type="button"
            onClick={() => { setOpen(true); setHubTab('call'); }}
            style={{ padding: '4px 10px', borderRadius: 999, border: '1px solid rgba(232,197,104,0.34)', background: 'rgba(232,197,104,0.14)', color: '#f6dc93', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
          >
            {isBn ? 'খুলুন' : 'Open'}
          </button>
          <button
            type="button"
            onClick={() => {
              if (aiCallStatus !== 'idle') stopAiVisitorCall();
              else stopLiveCall();
            }}
            style={{ padding: '4px 10px', borderRadius: 999, border: 'none', background: 'linear-gradient(135deg, #ef4444, #dc2626)', color: '#fff', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}
          >
            {isBn ? 'কাটুন' : 'End'}
          </button>
        </div>
      )}

      {/* Live Admin-to-Visitor Incoming Browser Call-Back Banner */}
      {incomingRingBack && !isCallInProgress && (
        <div
          role="alertdialog"
          style={{
            position: 'fixed',
            top: 18,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10050,
            width: 344,
            maxWidth: 'calc(100vw - 24px)',
            padding: '13px 15px',
            borderRadius: 18,
            background: 'linear-gradient(135deg, rgba(11, 13, 22, 0.98) 0%, rgba(20, 26, 40, 0.98) 100%)',
            backdropFilter: 'blur(22px)',
            WebkitBackdropFilter: 'blur(22px)',
            border: '1.5px solid rgba(212, 175, 55, 0.58)',
            boxShadow: '0 22px 54px rgba(0, 0, 0, 0.65), 0 0 24px rgba(16, 185, 129, 0.25)',
            color: '#fff',
            display: 'flex',
            flexDirection: 'column',
            gap: 11
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 11 }}>
            <div style={{ width: 42, height: 42, borderRadius: '50%', background: 'linear-gradient(135deg, #10b981, #059669)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, boxShadow: '0 0 18px rgba(16,185,129,0.55)' }}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
              </svg>
            </div>
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: '#f5d77b' }}>
                {isBn ? `${brand} প্রতিনিধি কল করছেন…` : `${brand} Agent Calling…`}
              </div>
              <div style={{ fontSize: 11.5, color: '#cbd5e1', marginTop: 2 }}>
                {incomingRingBack.message || (isBn ? `${incomingRingBack.agentName} আপনার সাথে ফ্রি ভয়েস কলে যুক্ত হতে চান` : `${incomingRingBack.agentName} is calling you back (Free)`)}
              </div>
            </div>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.4fr', gap: 8 }}>
            <button
              type="button"
              onClick={() => {
                stopRingBackTone();
                const rb = incomingRingBack;
                setIncomingRingBack(null);
                fetch('/api/calls/visitor-ringback-response', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ visitorId, ringId: rb.ringId, action: 'decline' })
                }).catch(() => {});
              }}
              style={{ padding: '9px 12px', borderRadius: 11, border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(239,68,68,0.16)', color: '#fca5a5', fontWeight: 700, fontSize: 12.5, cursor: 'pointer' }}
            >
              {isBn ? 'কাটুন' : 'Decline'}
            </button>
            <button
              type="button"
              onClick={() => {
                stopRingBackTone();
                const rb = incomingRingBack;
                setIncomingRingBack(null);
                fetch('/api/calls/visitor-ringback-response', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ visitorId, ringId: rb.ringId, action: 'accept' })
                }).catch(() => {});
                setChatyOpen(false);
                setHubTab('call');
                setCallMode(true);
                setOpen(true);
                startLiveCall(true);
              }}
              style={{ padding: '9px 12px', borderRadius: 11, border: 'none', background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 800, fontSize: 12.5, cursor: 'pointer', boxShadow: '0 6px 18px rgba(16,185,129,0.4)' }}
            >
              {isBn ? 'কল ধরুন (ফ্রি)' : 'Answer Call (Free)'}
            </button>
          </div>
        </div>
      )}

      {/* Unified Ultra-Luxury Obsidian Glass + Brushed Champagne Gold Concierge Hub */}
      {open && (
        <div
          ref={cardRef}
          className="secrate-wa-card"
          role="dialog"
          aria-modal="true"
          style={{
            width: 382,
            maxWidth: 'calc(100vw - 24px)',
            borderRadius: 24,
            overflow: 'hidden',
            background: 'linear-gradient(170deg, rgba(8, 10, 16, 0.985) 0%, rgba(13, 14, 24, 0.99) 55%, rgba(9, 10, 16, 0.99) 100%)',
            backdropFilter: 'blur(28px)',
            WebkitBackdropFilter: 'blur(28px)',
            border: '1px solid rgba(232, 197, 104, 0.28)',
            boxShadow: '0 32px 84px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255,255,255,0.035) inset, inset 0 1px 0 rgba(246, 222, 152, 0.28)',
            color: '#f8fafc',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: 'min(640px, calc(100vh - 96px))'
          }}
        >
          {/* Editorial Luxury Header */}
          <div style={{
            padding: '15px 16px 13px',
            background: 'radial-gradient(ellipse 88% 125% at 10% 0%, rgba(232, 197, 104, 0.15) 0%, rgba(16, 185, 129, 0.045) 48%, rgba(8, 10, 16, 0.2) 82%)',
            borderBottom: '1px solid rgba(255, 255, 255, 0.065)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 11, minWidth: 0 }}>
              <div style={{
                position: 'relative',
                width: 42,
                height: 42,
                borderRadius: '50%',
                flexShrink: 0,
                padding: 1.5,
                background: 'linear-gradient(135deg, rgba(246,220,147,0.9), rgba(167,139,250,0.45), rgba(52,211,153,0.65))',
                boxShadow: '0 0 22px rgba(232, 197, 104, 0.28)'
              }}>
                <img
                  src="/saika-crystal-orb.png"
                  alt="Saika Concierge"
                  style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', display: 'block', background: '#080a10' }}
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                />
                <span style={{ position: 'absolute', bottom: 0, right: 0, width: 10, height: 10, borderRadius: '50%', background: '#10b981', border: '2px solid #080a10', boxShadow: '0 0 10px rgba(16,185,129,0.85)' }} />
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 14.5, fontWeight: 700, color: '#fafaf9', letterSpacing: '0.015em' }}>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{brand} Concierge</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" style={{ flexShrink: 0 }}>
                    <defs>
                      <linearGradient id="concVerifyGold" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#f8e3a3" />
                        <stop offset="100%" stopColor="#c99b2e" />
                      </linearGradient>
                    </defs>
                    <circle cx="12" cy="12" r="10" fill="url(#concVerifyGold)" />
                    <path d="M8.2 12.2l2.5 2.5L16.2 9.2" stroke="#080a10" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#a8b3c7', marginTop: 2.5, fontWeight: 500 }}>
                  <span style={{ position: 'relative', width: 6, height: 6, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                    <span style={{ position: 'absolute', inset: -2, borderRadius: '50%', background: '#34d399', animation: 'concLivePing 2.2s ease-in-out infinite' }} />
                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#34d399' }} />
                  </span>
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {aiCfg.adminOnline
                      ? (isBn ? 'প্রতিনিধি ও সাইকা অনলাইনে · তাৎক্ষণিক উত্তর' : 'Live Agents & Saika Online')
                      : (isBn ? 'সাইকা AI ২৪/৭ সক্রিয় · তাৎক্ষণিক উত্তর' : 'Saika AI 24/7 Active')}
                  </span>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
              <button
                type="button"
                onClick={() => setConciergeLang((l) => (l === 'bn' ? 'en' : 'bn'))}
                title="Switch Language (বাংলা / English)"
                style={{
                  padding: '5px 10px',
                  borderRadius: 999,
                  border: '1px solid rgba(232, 197, 104, 0.34)',
                  background: 'rgba(232, 197, 104, 0.09)',
                  color: '#f6dc93',
                  fontSize: 10.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  letterSpacing: '0.02em',
                  boxShadow: 'inset 0 1px 0 rgba(255,235,175,0.16)'
                }}
              >
                {isBn ? 'বাংলা' : 'EN'}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Concierge"
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.1)',
                  background: 'rgba(255,255,255,0.045)',
                  color: '#94a3b8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>
          </div>

          {/* Sleek Apple/iOS-Style Recessed Segmented Pill Navigation Bar */}
          {!isCallInProgress && (
            <div style={{ padding: '10px 14px 4px' }}>
              <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: 4,
                padding: 4,
                borderRadius: 15,
                background: 'rgba(255, 255, 255, 0.028)',
                border: '1px solid rgba(255, 255, 255, 0.065)',
                boxShadow: 'inset 0 2px 5px rgba(0, 0, 0, 0.42)'
              }}>
                {[
                  {
                    id: 'chat' as const,
                    label: isBn ? 'AI চ্যাট' : 'AI Chat',
                    icon: (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                      </svg>
                    )
                  },
                  {
                    id: 'call' as const,
                    label: isBn ? 'ফ্রি কল' : 'Free Call',
                    icon: (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                      </svg>
                    )
                  },
                  {
                    id: 'track' as const,
                    label: isBn ? 'ট্র্যাক' : 'Track',
                    icon: (
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <rect x="1" y="3" width="15" height="13" rx="2" />
                        <polygon points="16 8 20 8 23 11 23 16 16 16 16 8" />
                        <circle cx="5.5" cy="18.5" r="2.5" />
                        <circle cx="18.5" cy="18.5" r="2.5" />
                      </svg>
                    )
                  },
                  {
                    id: 'whatsapp' as const,
                    label: 'WhatsApp',
                    icon: <WhatsAppIcon size={14} variant="official" />
                  }
                ].map((tb) => {
                  const active = hubTab === tb.id;
                  return (
                    <button
                      key={tb.id}
                      type="button"
                      className="conc-seg-tab"
                      onClick={() => {
                        setHubTab(tb.id);
                        setCallMode(tb.id === 'call');
                      }}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 3.5,
                        padding: '8px 4px',
                        borderRadius: 11,
                        border: active ? '1px solid rgba(232, 197, 104, 0.38)' : '1px solid transparent',
                        background: active
                          ? 'linear-gradient(180deg, rgba(232, 197, 104, 0.19) 0%, rgba(212, 175, 55, 0.06) 100%)'
                          : 'transparent',
                        boxShadow: active
                          ? '0 4px 14px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(255, 236, 178, 0.24)'
                          : 'none',
                        color: active ? '#f6dc93' : '#8b97ad',
                        fontSize: 10.5,
                        fontWeight: active ? 700 : 500,
                        letterSpacing: '0.01em',
                        cursor: 'pointer'
                      }}
                    >
                      {tb.icon}
                      <span>{tb.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 1: SAIKA AI LIVE MESSAGE CHAT */}
          {hubTab === 'chat' && !isCallInProgress && (
            <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0, overflow: 'hidden' }}>
              {chatHumanActive && (
                <div style={{ padding: '6px 12px', background: 'rgba(16, 185, 129, 0.14)', borderBottom: '1px solid rgba(16, 185, 129, 0.28)', fontSize: 11, color: '#6ee7b7', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span>{isBn ? `${chatAgentName || 'প্রতিনিধি'} সরাসরি চ্যাটে যুক্ত হয়েছেন` : `${chatAgentName || 'Agent'} joined live chat`}</span>
                  <span style={{ width: 7, height: 7, borderRadius: '50%', background: '#10b981' }} />
                </div>
              )}

              {/* Messages Thread */}
              <div style={{ flex: 1, overflowY: 'auto', padding: '12px 13px', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 230, maxHeight: 340 }}>
                {/* Luxury Welcome Bubble */}
                <div style={{ alignSelf: 'flex-start', maxWidth: '92%', padding: '10px 12px', borderRadius: '4px 15px 15px 15px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(212, 175, 55, 0.2)', fontSize: 12.5, lineHeight: 1.5, color: '#e2e8f0' }}>
                  <div style={{ fontSize: 10.5, fontWeight: 800, color: '#e5c158', marginBottom: 3, letterSpacing: '0.03em' }}>
                    {isBn ? `সাইকা · ${brand} AI কনসিয়ার্জ` : `Saika · ${brand} AI Concierge`}
                  </div>
                  <div>
                    {currentProdCtx.productName
                      ? (isBn
                        ? `আসসালামু আলাইকুম! দেখছি আপনি "${currentProdCtx.productName}" দেখছেন। দাম, অফার বা অর্ডার সম্পর্কে যেকোনো প্রশ্ন লিখুন বা মাইকে বলুন!`
                        : `Welcome! I see you're viewing "${currentProdCtx.productName}". Ask me anything about price, offers, or ordering!`)
                      : (isBn
                        ? `আসসালামু আলাইকুম! আমি সাইকা। প্রোডাক্টের দাম, সাজেশন, ছবি পাঠিয়ে খুঁজতে বা সরাসরি অর্ডার করতে আমাকে মেসেজ করুন।`
                        : `Hello! I'm Saika. Ask about products, share an image, track orders, or order right here in chat.`)}
                  </div>
                </div>

                {/* Quick Chips when conversation is fresh */}
                {chatMsgs.length === 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
                    {chatQuickChips.map((chip, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => sendStoreChat(chip.prompt)}
                        style={{
                          padding: '6px 10px',
                          borderRadius: 999,
                          border: '1px solid rgba(212, 175, 55, 0.3)',
                          background: 'rgba(212, 175, 55, 0.08)',
                          color: '#f5d77b',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Chat History */}
                {chatMsgs.map((m) => (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: m.role === 'user' ? 'flex-end' : m.role === 'sys' ? 'center' : 'flex-start',
                      maxWidth: m.role === 'sys' ? '92%' : '88%',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6
                    }}
                  >
                    <div
                      style={{
                        padding: m.role === 'sys' ? '5px 10px' : '9px 12px',
                        borderRadius: m.role === 'user' ? '15px 4px 15px 15px' : m.role === 'sys' ? 999 : '4px 15px 15px 15px',
                        background: m.role === 'user'
                          ? 'linear-gradient(135deg, rgba(212, 175, 55, 0.28), rgba(180, 138, 36, 0.2))'
                          : m.role === 'agent'
                          ? 'rgba(16, 185, 129, 0.16)'
                          : m.role === 'sys'
                          ? 'rgba(255,255,255,0.06)'
                          : 'rgba(255,255,255,0.065)',
                        border: m.role === 'user'
                          ? '1px solid rgba(212, 175, 55, 0.42)'
                          : m.role === 'agent'
                          ? '1px solid rgba(16, 185, 129, 0.38)'
                          : '1px solid rgba(255,255,255,0.1)',
                        color: m.role === 'sys' ? '#94a3b8' : '#f8fafc',
                        fontSize: m.role === 'sys' ? 10.5 : 12.5,
                        lineHeight: 1.48,
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-word'
                      }}
                    >
                      {m.role === 'agent' && (
                        <div style={{ fontSize: 10, fontWeight: 800, color: '#34d399', marginBottom: 2 }}>
                          {m.agentName || (isBn ? 'কাস্টমার কেয়ার প্রতিনিধি' : 'Support Agent')}
                        </div>
                      )}
                      {m.imagePreview && (
                        <img
                          src={m.imagePreview}
                          alt="Uploaded"
                          style={{ width: '100%', maxHeight: 150, objectFit: 'cover', borderRadius: 10, marginBottom: 6, display: 'block' }}
                        />
                      )}
                      {m.audioUrl && (
                        <div style={{ marginBottom: 6 }}>
                          <audio controls src={m.audioUrl} style={{ width: '100%', maxWidth: 230, height: 32, display: 'block' }} />
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10, color: '#cbd5e1', marginTop: 2 }}>
                            <span>🔊 {m.role === 'user' ? (isBn ? 'আপনার ভয়েস' : 'Your voice') : (isBn ? 'সাইকা ভয়েস' : 'Saika Voice')}{m.audioDuration ? ` · ${m.audioDuration}s` : ''}</span>
                            {m.role !== 'user' && (
                              <button
                                type="button"
                                onClick={() => setChatVoiceMuted((v) => !v)}
                                style={{ background: 'none', border: 'none', color: '#f5d77b', fontSize: 10, cursor: 'pointer', padding: 0 }}
                              >
                                {chatVoiceMuted ? (isBn ? '🔇 মিউট' : '🔇 Muted') : (isBn ? '🔊 অটো-প্লে' : '🔊 Auto')}
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                      {m.audioUrl && (m.role === 'ai' || m.role === 'agent') ? (
                        <details style={{ marginTop: 4 }}>
                          <summary style={{ cursor: 'pointer', fontSize: 11, opacity: 0.8 }}>
                            {isBn ? 'লিখিত উত্তর দেখুন' : 'Show written reply'}
                          </summary>
                          <div style={{ marginTop: 4 }}>{m.text}</div>
                        </details>
                      ) : <div>{m.text}</div>}
                    </div>

                    {/* Rich Clickable Product Cards returned by Saika AI */}
                    {Array.isArray(m.products) && m.products.length > 0 && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {m.products.map((p: any) => (
                          <div
                            key={p.id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 9,
                              padding: '7px 8px',
                              borderRadius: 12,
                              background: 'rgba(15, 18, 30, 0.9)',
                              border: '1px solid rgba(212, 175, 55, 0.28)'
                            }}
                          >
                            {p.image && (
                              <img
                                src={p.image}
                                alt={p.name}
                                style={{ width: 46, height: 46, borderRadius: 9, objectFit: 'cover', flexShrink: 0, background: '#1e293b' }}
                              />
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {p.name}
                              </div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                                <span style={{ fontSize: 12.5, fontWeight: 800, color: '#f5d77b' }}>৳{p.price}</span>
                                {p.originalPrice && (
                                  <span style={{ fontSize: 10.5, color: '#64748b', textDecoration: 'line-through' }}>৳{p.originalPrice}</span>
                                )}
                              </div>
                            </div>
                            {Array.isArray(p.variants) && p.variants.length > 0 && <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                              {p.variants.map((v: any) => <button key={v.name} type="button" disabled={chatSending}
                                onClick={() => sendStoreChat(isBn ? `${p.name} এর ${v.name} অপশন সম্পর্কে জানতে চাই।` : `I want to know about ${p.name}, ${v.name}.`)}
                                style={{ background: '#243247', color: '#e2e8f0', border: '1px solid #64748b', borderRadius: 8, padding: '4px 7px', cursor: 'pointer' }}>
                                {v.name} · ৳{v.price}
                              </button>)}
                            </div>}
                            <button
                              type="button"
                              onClick={() => {
                                setOpen(false);
                                go('product/' + p.slug);
                              }}
                              style={{
                                padding: '6px 10px',
                                borderRadius: 9,
                                border: 'none',
                                background: 'linear-gradient(135deg, #e5c158, #c59b27)',
                                color: '#0b0d16',
                                fontSize: 10.5,
                                fontWeight: 800,
                                cursor: 'pointer',
                                flexShrink: 0
                              }}
                            >
                              {isBn ? 'অর্ডার করুন' : 'Order'}
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {m.role === 'ai' && chatMsgs[chatMsgs.length - 1]?.id === m.id && !chatHumanActive &&
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 11, color: '#94a3b8' }}>
                        {ratedChatMessages.includes(m.id) ? (isBn ? 'মতামতের জন্য ধন্যবাদ' : 'Thanks for your feedback') : <>
                          <span>{isBn ? 'উত্তরটি কাজে লেগেছে?' : 'Helpful answer?'}</span>
                          {[5, 1].map(score => <button key={score} type="button" onClick={async () => {
                            try {
                              const res = await fetch('/api/store-chat/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ sessionId: chatSessionId, messageId: m.id, score }) });
                              if (res.ok) setRatedChatMessages(prev => [...prev, m.id]);
                            } catch { /* Keep the rating available to retry. */ }
                          }}>{score === 5 ? '👍' : '👎'}</button>)}
                        </>}
                      </div>}
                    {/* Inline Order Confirmation / Tracking Card */}
                    {m.order && (
                      <div style={{ padding: '9px 11px', borderRadius: 12, background: 'rgba(16, 185, 129, 0.12)', border: '1px solid rgba(16, 185, 129, 0.35)', fontSize: 11.5 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, color: '#6ee7b7' }}>
                          <span>#{m.order.id}</span>
                          <span>৳{m.order.total}</span>
                        </div>
                        <div style={{ color: '#e2e8f0', marginTop: 3, fontWeight: 600 }}>{isBn ? m.order.statusLabelBn : m.order.statusLabelEn}</div>
                        {m.order.itemsSummary && <div style={{ color: '#94a3b8', fontSize: 10.5, marginTop: 2 }}>{m.order.itemsSummary}</div>}
                      </div>
                    )}
                  </div>
                ))}

                {chatSending && (
                  <div style={{ alignSelf: 'flex-start', padding: '8px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(212,175,55,0.2)', fontSize: 11.5, color: '#f5d77b' }}>
                    {isBn ? 'সাইকা উত্তর লিখছে…' : 'Saika is typing…'}
                  </div>
                )}
                <div ref={chatEndRef} />
              </div>

              {/* Image Preview Strip */}
              {chatImagePreview && (
                <div style={{ padding: '6px 12px', background: 'rgba(255,255,255,0.04)', borderTop: '1px solid rgba(255,255,255,0.08)', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <img src={chatImagePreview} alt="Preview" style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', border: '1px solid rgba(212,175,55,0.4)' }} />
                  <span style={{ flex: 1, fontSize: 11, color: '#cbd5e1' }}>{isBn ? 'ছবিটি পাঠাতে সেন্ড চাপুন' : 'Ready to send image'}</span>
                  <button
                    type="button"
                    onClick={() => setChatImagePreview('')}
                    style={{ background: 'rgba(239,68,68,0.2)', border: 'none', color: '#fca5a5', borderRadius: 8, padding: '4px 8px', fontSize: 11, cursor: 'pointer' }}
                  >
                    {isBn ? 'বাদ দিন' : 'Remove'}
                  </button>
                </div>
              )}

              {/* Luxury Input Bar with Image Upload + Bangla Voice Mic + Send */}
              <div style={{ padding: '9px 11px 11px', borderTop: '1px solid rgba(255,255,255,0.08)', background: 'rgba(0,0,0,0.28)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => chatFileRef.current?.click()}
                    title={isBn ? 'ছবি বা স্ক্রিনশট পাঠান' : 'Attach image'}
                    style={{ width: 34, height: 34, borderRadius: 10, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.05)', color: '#cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                      <circle cx="8.5" cy="8.5" r="1.5" />
                      <polyline points="21 15 16 10 5 21" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    disabled={chatVoiceUploading || chatSending}
                    onClick={() => (chatRecActive ? stopVisitorVoiceNote(false) : startVisitorVoiceNote())}
                    title={chatVoiceUploading ? (isBn ? 'ভয়েস পাঠানো হচ্ছে…' : 'Uploading voice…') : chatRecActive ? (isBn ? 'ভয়েস পাঠান' : 'Send voice note') : (isBn ? 'ভয়েস মেসেজ রেকর্ড করুন' : 'Record voice message')}
                    style={{
                      width: chatRecActive ? 'auto' : 34,
                      padding: chatRecActive ? '0 8px' : 0,
                      height: 34,
                      borderRadius: 10,
                      border: chatRecActive ? '1px solid #ef4444' : '1px solid rgba(255,255,255,0.12)',
                      background: chatRecActive ? 'rgba(239,68,68,0.28)' : 'rgba(255,255,255,0.05)',
                      color: chatRecActive ? '#fecaca' : '#cbd5e1',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 4,
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: 'pointer',
                      flexShrink: 0
                    }}
                  >
                    {chatVoiceUploading ? (
                      <>⏳</>
                    ) : chatRecActive ? (
                      <>🔴 0:{String(chatRecSec).padStart(2, '0')} ➤</>
                    ) : (
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" y1="19" x2="12" y2="23" />
                        <line x1="8" y1="23" x2="16" y2="23" />
                      </svg>
                    )}
                  </button>
                  {chatRecActive && (
                    <button
                      type="button"
                      onClick={() => stopVisitorVoiceNote(true)}
                      title={isBn ? 'বাতিল করুন' : 'Cancel'}
                      style={{ width: 28, height: 34, borderRadius: 10, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)', color: '#fca5a5', cursor: 'pointer', flexShrink: 0, fontSize: 12 }}
                    >
                      ✕
                    </button>
                  )}
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') sendStoreChat(); }}
                    placeholder={voiceListening ? (isBn ? 'শুনছি… বাংলায় বলুন' : 'Listening…') : (isBn ? 'সাইকাকে মেসেজ লিখুন…' : 'Message Saika…')}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      padding: '8px 11px',
                      borderRadius: 11,
                      border: '1px solid rgba(255,255,255,0.14)',
                      background: 'rgba(255,255,255,0.06)',
                      color: '#fff',
                      fontSize: 12.5,
                      outline: 'none'
                    }}
                  />
                  <button
                    type="button"
                    disabled={chatSending}
                    onClick={() => sendStoreChat()}
                    aria-label="Send message"
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: 11,
                      border: 'none',
                      background: 'linear-gradient(135deg, #e5c158, #c59b27)',
                      color: '#0b0d16',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0
                    }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                      <line x1="22" y1="2" x2="11" y2="13" />
                      <polygon points="22 2 15 22 11 13 2 9 22 2" />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: FREE VOICE CALL (SAIKA AI + HUMAN AGENT + INTENT CHIPS + CALLBACK) */}
          {(hubTab === 'call' || isCallInProgress) && (
            <div style={{ padding: '14px 15px 16px', overflowY: 'auto', flex: 1 }}>
              {aiCallStatus !== 'idle' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 11, textAlign: 'center' }}>
                  {/* Active Saika AI Call Card */}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 7, padding: '14px 10px', borderRadius: 16, background: 'radial-gradient(circle at top, rgba(212,175,55,0.18), rgba(16,185,129,0.08) 65%, rgba(0,0,0,0.25))', border: '1px solid rgba(212,175,55,0.32)' }}>
                    <div style={{
                      width: 64,
                      height: 64,
                      borderRadius: '50%',
                      padding: 3,
                      background: aiCallStatus === 'connected' ? 'linear-gradient(135deg, #e5c158, #10b981)' : '#f59e0b',
                      boxShadow: `0 0 ${Math.round(14 + aiVol * 30)}px rgba(212,175,55,0.55)`,
                      transition: 'box-shadow 0.08s ease'
                    }}>
                      <img src="/saika-crystal-orb.png" alt="Saika" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', display: 'block' }} />
                    </div>
                    <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>
                      {isBn ? 'সাইকা (Saika)' : 'Saika'} · {brand}
                    </div>
                    <div style={{ fontSize: 12, color: '#f5d77b', display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
                      <span>
                        {aiCallStatus === 'connecting'
                          ? (isBn ? 'সংযুক্ত হচ্ছে…' : 'Connecting…')
                          : aiCallStatus === 'ringing'
                          ? (isBn ? 'রিং হচ্ছে…' : 'Ringing…')
                          : `${String(Math.floor(aiSeconds / 60)).padStart(2, '0')}:${String(aiSeconds % 60).padStart(2, '0')}`}
                      </span>
                      <span style={{ display: 'inline-flex', gap: 2.5, alignItems: 'flex-end', height: 15 }}>
                        {[0.4, 0.85, 1, 0.7, 0.45].map((m, idx) => (
                          <span
                            key={idx}
                            style={{
                              width: 3,
                              height: `${Math.max(3, Math.round((aiCallStatus === 'connected' ? (0.28 + aiVol * 1.45) : 0.25) * m * 15))}px`,
                              borderRadius: 3,
                              background: '#e5c158',
                              transition: 'height 0.08s ease'
                            }}
                          />
                        ))}
                      </span>
                    </div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: '#fda4af', background: 'rgba(244,63,94,0.14)', border: '1px solid rgba(244,63,94,0.28)', padding: '2px 9px', borderRadius: 999 }}>
                      {isBn ? 'REC · মানোন্নয়নের জন্য কলটি রেকর্ড হচ্ছে' : 'REC · Call recorded for quality'}
                    </div>
                    {aiLiveScreenLabel && (
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: '#fde68a', background: 'rgba(212,175,55,0.14)', border: '1px solid rgba(212,175,55,0.34)', padding: '3px 10px', borderRadius: 999, maxWidth: '94%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        👁️ {isBn ? `সাইকা দেখছে: ${aiLiveScreenLabel}` : `Saika sees: ${aiLiveScreenLabel}`}
                      </div>
                    )}
                  </div>

                  {/* Live Order Confirmation & 1-Tap Quick-Edit Card */}
                  {aiOrderCard && (
                    <div style={{ padding: '10px 11px', borderRadius: 13, background: 'linear-gradient(135deg, rgba(16,185,129,0.16), rgba(212,175,55,0.10))', border: '1px solid rgba(52,211,153,0.42)', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#6ee7b7' }}>
                          ✅ {isBn ? `অর্ডার কনফার্মড #${String(aiOrderCard.id || '').replace('DOT-', '')}` : `Order #${aiOrderCard.id}`}
                        </span>
                        <button
                          type="button"
                          onClick={() => setAiOrderEditing((v) => !v)}
                          style={{ fontSize: 10.5, fontWeight: 700, color: '#fde68a', background: 'rgba(212,175,55,0.18)', border: '1px solid rgba(212,175,55,0.4)', borderRadius: 7, padding: '2px 7px', cursor: 'pointer' }}
                        >
                          {aiOrderEditing ? (isBn ? 'বাতিল' : 'Cancel') : (isBn ? '✏️ তথ্য ঠিক করুন' : '✏️ Edit')}
                        </button>
                      </div>
                      {!aiOrderEditing ? (
                        <div style={{ fontSize: 11, color: '#e2e8f0', lineHeight: 1.5 }}>
                          <div><b>{aiOrderCard.customerName}</b> · {aiOrderCard.customerPhone}</div>
                          <div style={{ color: '#cbd5e1' }}>📍 {aiOrderCard.address}</div>
                          <div style={{ color: '#fde68a', fontWeight: 700, marginTop: 2 }}>
                            💰 {isBn ? `মোট ৳${aiOrderCard.total} (ডেলিভারি ৳${aiOrderCard.delivery} সহ · ক্যাশ অন ডেলিভারি)` : `Total ৳${aiOrderCard.total} (COD)`}
                          </div>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          <input
                            value={aiOrderDraft.name}
                            onChange={(e) => setAiOrderDraft((d) => ({ ...d, name: e.target.value }))}
                            placeholder={isBn ? 'আপনার নাম' : 'Your Name'}
                            style={{ width: '100%', padding: '5px 8px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(0,0,0,0.45)', color: '#fff', fontSize: 11.5 }}
                          />
                          <input
                            value={aiOrderDraft.phone}
                            onChange={(e) => setAiOrderDraft((d) => ({ ...d, phone: e.target.value }))}
                            placeholder={isBn ? '১১ ডিজিটের মোবাইল নম্বর' : '11-digit Phone'}
                            style={{ width: '100%', padding: '5px 8px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(0,0,0,0.45)', color: '#fff', fontSize: 11.5 }}
                          />
                          <input
                            value={aiOrderDraft.address}
                            onChange={(e) => setAiOrderDraft((d) => ({ ...d, address: e.target.value }))}
                            placeholder={isBn ? 'সম্পূর্ণ ঠিকানা' : 'Full Address'}
                            style={{ width: '100%', padding: '5px 8px', borderRadius: 7, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(0,0,0,0.45)', color: '#fff', fontSize: 11.5 }}
                          />
                          <button
                            type="button"
                            disabled={aiOrderSaving}
                            onClick={handleQuickFixVoiceOrder}
                            style={{ padding: '6px 10px', borderRadius: 8, border: 'none', background: 'linear-gradient(135deg, #d4af37, #f5d77b)', color: '#111', fontSize: 11.5, fontWeight: 800, cursor: 'pointer' }}
                          >
                            {aiOrderSaving ? (isBn ? 'সেভ হচ্ছে…' : 'Saving…') : (isBn ? '💾 সঠিক তথ্য সেভ করুন' : '💾 Save Changes')}
                          </button>
                        </div>
                      )}
                      {aiOrderSavedMsg && <div style={{ fontSize: 10.5, color: '#6ee7b7', fontWeight: 700 }}>{aiOrderSavedMsg}</div>}
                    </div>
                  )}

                  {/* Voice-to-Visual Live Product Cards Strip */}
                  {aiVisualProducts.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6, textAlign: 'left' }}>
                      <div style={{ fontSize: 10, fontWeight: 700, color: '#f5d77b', letterSpacing: 0.4, textTransform: 'uppercase' }}>
                        ✨ {isBn ? 'সাইকার দেখানো প্রোডাক্ট' : 'Products from Saika'}
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 152, overflowY: 'auto' }}>
                        {aiVisualProducts.slice(0, 3).map((vp: any) => (
                          <div
                            key={vp.id || vp.slug}
                            style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '7px 8px', borderRadius: 11, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(212,175,55,0.25)' }}
                          >
                            {vp.image ? (
                              <img src={vp.image} alt={vp.name} style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', flexShrink: 0, background: '#111' }} />
                            ) : (
                              <div style={{ width: 42, height: 42, borderRadius: 8, background: 'rgba(212,175,55,0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 16, flexShrink: 0 }}>🛍️</div>
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 11.5, fontWeight: 700, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{vp.name}</div>
                              <div style={{ fontSize: 11, fontWeight: 800, color: '#f5d77b', marginTop: 1 }}>
                                ৳{vp.price}
                                {vp.compareAt && vp.compareAt > vp.price && (
                                  <span style={{ fontSize: 10, color: '#94a3b8', textDecoration: 'line-through', marginLeft: 5, fontWeight: 500 }}>৳{vp.compareAt}</span>
                                )}
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexShrink: 0 }}>
                              {vp.slug && (
                                <button
                                  type="button"
                                  onClick={() => go('product', vp.slug)}
                                  style={{ fontSize: 10, fontWeight: 700, padding: '3px 7px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)', color: '#fff', cursor: 'pointer' }}
                                >
                                  {isBn ? 'দেখুন' : 'View'}
                                </button>
                              )}
                              {vp.inStock !== false && (
                                <button
                                  type="button"
                                  onClick={() => cartCtx?.add?.({ id: vp.id || vp.slug, slug: vp.slug, name: vp.name, price: vp.price, image: vp.image || '' } as any, 1)}
                                  style={{ fontSize: 10, fontWeight: 800, padding: '3px 7px', borderRadius: 6, border: 'none', background: 'linear-gradient(135deg, #d4af37, #f5d77b)', color: '#111', cursor: 'pointer' }}
                                >
                                  {isBn ? '+ কার্ট' : '+ Bag'}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {audioRouteHint && (
                    <div style={{ padding: '6px 9px', borderRadius: 9, background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.28)', fontSize: 10.5, color: '#fde68a', lineHeight: 1.4 }}>
                      {audioRouteHint}
                    </div>
                  )}

                  {aiTurns.length > 0 && (
                    <div style={{ maxHeight: 104, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 5, padding: 8, borderRadius: 12, background: 'rgba(0,0,0,0.34)', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'left' }}>
                      {aiTurns.slice(-6).map((t, i) => (
                        <div
                          key={i}
                          style={{
                            alignSelf: t.role === 'user' ? 'flex-end' : t.role === 'sys' ? 'center' : 'flex-start',
                            maxWidth: '90%',
                            padding: '5px 9px',
                            borderRadius: 9,
                            fontSize: 11.5,
                            lineHeight: 1.4,
                            background: t.role === 'user' ? 'rgba(212,175,55,0.26)' : t.role === 'sys' ? 'rgba(245,158,11,0.16)' : 'rgba(255,255,255,0.09)',
                            color: t.role === 'sys' ? '#fbbf24' : '#fff'
                          }}
                        >
                          {t.text}
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Crisp SVG Control Grid */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 7 }}>
                    <button type="button" className="conc-icon-tile" onClick={toggleAiVisitorMute} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '10px 4px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.1)', background: aiMuted ? 'rgba(245,158,11,0.22)' : 'rgba(255,255,255,0.04)', color: '#f8fafc', cursor: 'pointer' }}>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        {aiMuted ? (<><line x1="1" y1="1" x2="23" y2="23" /><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" /><path d="M17 16.95A7 7 0 0 1 5 12v-2m14 0v2a7 7 0 0 1-.11 1.23" /></>) : (<><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /></>)}
                      </svg>
                      <span style={{ fontSize: 10, fontWeight: 600 }}>{aiMuted ? (isBn ? 'আনমিউট' : 'Unmute') : (isBn ? 'মিউট' : 'Mute')}</span>
                    </button>
                    <button type="button" className="conc-icon-tile" onClick={toggleAiAudioMode} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '10px 4px', borderRadius: 14, border: aiAudioMode === 'earpiece' ? '1px solid rgba(232,197,104,0.5)' : '1px solid rgba(255,255,255,0.1)', background: aiAudioMode === 'earpiece' ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.04)', color: aiAudioMode === 'earpiece' ? '#f6dc93' : '#f8fafc', cursor: 'pointer' }}>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        {aiAudioMode === 'speaker' ? (<><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M19.07 4.93a10 10 0 0 1 0 14.14" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /></>) : (<><path d="M3 18v-6a9 9 0 0 1 18 0v6" /><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" /></>)}
                      </svg>
                      <span style={{ fontSize: 10, fontWeight: 600 }}>{aiAudioMode === 'speaker' ? (isBn ? 'স্পিকার' : 'Speaker') : (isBn ? 'ইয়ারপিস' : 'Earpiece')}</span>
                    </button>
                    <button type="button" className="conc-icon-tile" onClick={() => setAiShowKeypad((v) => !v)} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '10px 4px', borderRadius: 14, border: '1px solid rgba(255,255,255,0.1)', background: aiShowKeypad ? 'rgba(232,197,104,0.16)' : 'rgba(255,255,255,0.04)', color: '#f8fafc', cursor: 'pointer' }}>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                      </svg>
                      <span style={{ fontSize: 10, fontWeight: 600 }}>{isBn ? 'লিখুন' : 'Text'}</span>
                    </button>
                    <button type="button" className="conc-icon-tile" onClick={() => { setCallState('connecting'); stopAiVisitorCall(true); setTimeout(() => startLiveCall(true), 240); }} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 5, padding: '10px 4px', borderRadius: 14, border: '1px solid rgba(52,211,153,0.36)', background: 'rgba(16,185,129,0.12)', color: '#6ee7b7', cursor: 'pointer' }}>
                      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                        <circle cx="12" cy="7" r="4" />
                      </svg>
                      <span style={{ fontSize: 10, fontWeight: 600 }}>{isBn ? 'প্রতিনিধি' : 'Agent'}</span>
                    </button>
                  </div>

                  {aiShowKeypad && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        value={aiTextInput}
                        onChange={(e) => setAiTextInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') sendAiVisitorTurn(); }}
                        placeholder={isBn ? 'লিখে পাঠান…' : 'Type message…'}
                        style={{ flex: 1, padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 12.5, outline: 'none' }}
                      />
                      <button type="button" onClick={sendAiVisitorTurn} style={{ padding: '0 14px', borderRadius: 10, border: 'none', background: '#e5c158', color: '#0b0d16', fontWeight: 800, fontSize: 12, cursor: 'pointer' }}>
                        {isBn ? 'পাঠান' : 'Send'}
                      </button>
                    </div>
                  )}

                  <button type="button" onClick={() => { setAudioRouteHint(''); stopAiVisitorCall(); }} style={{ width: '100%', padding: '11px', borderRadius: 999, border: 'none', background: 'linear-gradient(135deg, #ef4444, #b91c1c)', color: '#fff', fontWeight: 800, fontSize: 13, cursor: 'pointer', boxShadow: '0 6px 18px rgba(220,38,38,0.4)' }}>
                    {isBn ? 'কল কাটুন' : 'End Call'}
                  </button>
                </div>
              ) : callState === 'form' || callState === 'error' ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, textAlign: 'left' }}>
                  {/* Post-Call 1-Tap 5-Star Rating Card */}
                  {postCallRating && (
                    <div style={{ padding: '11px 12px', borderRadius: 13, background: 'linear-gradient(135deg, rgba(212,175,55,0.16), rgba(16,185,129,0.1))', border: '1px solid rgba(212,175,55,0.42)', display: 'flex', flexDirection: 'column', gap: 7 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#f5d77b' }}>
                          {postCallRating.submitted
                            ? (isBn ? '✨ ধন্যবাদ! আপনার রেটিং সংরক্ষিত হয়েছে' : '✨ Thank you for your rating!')
                            : (isBn ? 'কলের অভিজ্ঞতা কেমন ছিল? রেটিং দিন' : 'How was your call experience?')}
                        </span>
                        <button type="button" onClick={() => setPostCallRating(null)} style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: 13 }}>✕</button>
                      </div>
                      {!postCallRating.submitted && (
                        <>
                          <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
                            {[1, 2, 3, 4, 5].map((st) => (
                              <button
                                key={st}
                                type="button"
                                onClick={() => setPostCallRating((prev) => prev ? { ...prev, rating: st } : prev)}
                                style={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 10,
                                  border: postCallRating.rating >= st ? '1px solid #f5d77b' : '1px solid rgba(255,255,255,0.14)',
                                  background: postCallRating.rating >= st ? 'rgba(245,215,123,0.22)' : 'rgba(255,255,255,0.05)',
                                  color: postCallRating.rating >= st ? '#fbbf24' : '#64748b',
                                  fontSize: 18,
                                  cursor: 'pointer'
                                }}
                              >
                                ★
                              </button>
                            ))}
                          </div>
                          {postCallRating.rating > 0 && (
                            <div style={{ display: 'flex', gap: 6 }}>
                              <input
                                value={postCallRating.comment}
                                onChange={(e) => setPostCallRating((prev) => prev ? { ...prev, comment: e.target.value } : prev)}
                                placeholder={isBn ? 'সংক্ষিপ্ত মন্তব্য (ঐচ্ছিক)…' : 'Optional note…'}
                                style={{ flex: 1, padding: '7px 9px', borderRadius: 9, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 11.5, outline: 'none' }}
                              />
                              <button
                                type="button"
                                disabled={postCallRating.submitting}
                                onClick={() => submitPostCallRating(postCallRating.rating)}
                                style={{ padding: '0 12px', borderRadius: 9, border: 'none', background: '#10b981', color: '#fff', fontWeight: 800, fontSize: 11.5, cursor: 'pointer' }}
                              >
                                {isBn ? 'জমা দিন' : 'Send'}
                              </button>
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {/* Ultra-Clean 1-Tap Luxury Call Launcher (Zero Form Friction!) */}
                  {currentProdCtx.productName && (
                    <div style={{
                      padding: '8px 12px',
                      borderRadius: 12,
                      background: 'linear-gradient(135deg, rgba(232,197,104,0.09), rgba(255,255,255,0.02))',
                      border: '1px solid rgba(232,197,104,0.24)',
                      fontSize: 11,
                      color: '#f6dc93',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 7
                    }}>
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, opacity: 0.9 }}>
                        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
                        <line x1="3" y1="6" x2="21" y2="6" />
                        <path d="M16 10a4 4 0 0 1-8 0" />
                      </svg>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500 }}>
                        {isBn ? `আপনি দেখছেন: ${currentProdCtx.productName}` : `Viewing: ${currentProdCtx.productName}`}
                      </span>
                    </div>
                  )}

                  {incomingAiCall && (
                    <div style={{ padding: '8px 11px', borderRadius: 11, background: 'rgba(232,197,104,0.1)', border: '1px solid rgba(232,197,104,0.3)', color: '#f6dc93', fontSize: 11.5 }}>
                      {isBn ? 'আপনার AI কল প্রস্তুত। কল ধরতে নিচের বাটনে চাপুন।' : 'Your AI call is ready. Tap below to answer.'}
                    </div>
                  )}

                  {callErr && (
                    <div style={{ padding: '9px 11px', borderRadius: 12, background: 'rgba(239,68,68,0.12)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5', fontSize: 11.5, display: 'flex', flexDirection: 'column', gap: 7 }}>
                      <span>{callErr}</span>
                      {(aiCfg.supportPhone || num) && (
                        <a
                          data-direct-tel="1"
                          href={`tel:${String(aiCfg.supportPhone || num).replace(/[^\d+]/g, '').replace(/^880/, '+880')}`}
                          style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '8px 11px', borderRadius: 10, background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}
                        >
                          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                          </svg>
                          <span>{isBn ? 'সরাসরি ফোনে কল করুন' : 'Call Phone Directly'} ({aiCfg.supportPhone || num})</span>
                        </a>
                      )}
                    </div>
                  )}

                  {/* 1-Tap Card 1: Saika AI — Obsidian Velvet + Brushed Champagne Gold Luxury */}
                  {canUseAiCall && (
                    <button
                      type="button"
                      className="conc-saika-btn"
                      onClick={startAiVisitorCall}
                      disabled={aiCallStatus === 'connecting'}
                      style={{
                        width: '100%',
                        padding: '14px 14px',
                        borderRadius: 18,
                        border: '1px solid rgba(232, 197, 104, 0.48)',
                        background: 'linear-gradient(135deg, #1d180f 0%, #10121c 48%, #1c160b 100%)',
                        color: '#fefce8',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        textAlign: 'left',
                        boxShadow: '0 14px 34px rgba(0, 0, 0, 0.48), 0 0 26px rgba(212, 175, 55, 0.13), inset 0 1px 0 rgba(255, 234, 173, 0.28)'
                      }}
                    >
                      <div style={{
                        width: 46,
                        height: 46,
                        borderRadius: '50%',
                        padding: 1.5,
                        background: 'linear-gradient(135deg, #f8e2a1 0%, #a98127 52%, #f4d685 100%)',
                        boxShadow: '0 0 20px rgba(232, 197, 104, 0.34)',
                        flexShrink: 0
                      }}>
                        <img
                          src="/saika-crystal-orb.png"
                          alt="Saika"
                          style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover', display: 'block', background: '#090b12' }}
                        />
                      </div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap' }}>
                          <span style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.2, color: '#fefce8', letterSpacing: '0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {aiCallStatus === 'connecting'
                              ? (isBn ? 'সাইকার সাথে যুক্ত হচ্ছে…' : 'Connecting Saika…')
                              : incomingAiCall
                              ? (isBn ? 'সাইকা AI কল ধরুন' : 'Answer Saika AI')
                              : (isBn ? 'সাইকা AI-কে কল করুন' : 'Call Saika AI')}
                          </span>
                          <span style={{
                            fontSize: 9.5,
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: 999,
                            background: 'rgba(232, 197, 104, 0.15)',
                            border: '1px solid rgba(232, 197, 104, 0.38)',
                            color: '#f6dc93',
                            letterSpacing: '0.02em',
                            whiteSpace: 'nowrap',
                            flexShrink: 0
                          }}>
                            {isBn ? '২৪/৭ ফ্রি' : '24/7 FREE'}
                          </span>
                        </div>
                        <div style={{
                          fontSize: 11,
                          fontWeight: 500,
                          color: 'rgba(241, 232, 208, 0.74)',
                          marginTop: 4,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}>
                          {isBn ? 'ফ্রি HD ভয়েস · সাথে সাথে উত্তর ও অর্ডার' : 'Free HD Voice · Instant Answer & Order'}
                        </div>
                      </div>
                      <div style={{
                        width: 38,
                        height: 38,
                        borderRadius: '50%',
                        background: 'linear-gradient(135deg, #f9e4a8 0%, #d9b243 52%, #b0851d 100%)',
                        color: '#090b12',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        boxShadow: '0 6px 18px rgba(212, 175, 55, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.55)'
                      }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                        </svg>
                      </div>
                    </button>
                  )}

                  {/* 1-Tap Card 2: Direct Human Representative — Smoked Emerald-Obsidian Luxury Glass */}
                  <button
                    type="button"
                    className="conc-human-btn"
                    onClick={startLiveCall}
                    style={{
                      width: '100%',
                      padding: '13px 14px',
                      borderRadius: 18,
                      border: '1px solid rgba(52, 211, 153, 0.28)',
                      background: 'linear-gradient(135deg, rgba(11, 33, 28, 0.78) 0%, rgba(10, 14, 21, 0.94) 55%, rgba(9, 26, 23, 0.82) 100%)',
                      color: '#fff',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 12,
                      textAlign: 'left',
                      boxShadow: '0 12px 28px rgba(0, 0, 0, 0.36), inset 0 1px 0 rgba(110, 231, 183, 0.16)'
                    }}
                  >
                    <div style={{
                      width: 44,
                      height: 44,
                      borderRadius: '50%',
                      background: 'radial-gradient(circle at 30% 25%, rgba(52,211,153,0.22), rgba(16,185,129,0.06))',
                      border: '1px solid rgba(52,211,153,0.36)',
                      color: '#6ee7b7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                      boxShadow: '0 0 18px rgba(16,185,129,0.18)'
                    }}>
                      <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.95" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                        <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                      </svg>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13.5, fontWeight: 700, color: '#f1f5f9', letterSpacing: '0.01em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {isBn ? 'সরাসরি প্রতিনিধির সাথে কল' : 'Call Human Agent (Free)'}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: aiCfg.adminOnline ? '#6ee7b7' : '#fcd34d', fontWeight: 600, marginTop: 3.5 }}>
                        <span style={{ position: 'relative', width: 7, height: 7, flexShrink: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                          {aiCfg.adminOnline && (
                            <span style={{ position: 'absolute', inset: -2.5, borderRadius: '50%', background: '#34d399', animation: 'concLivePing 1.9s ease-in-out infinite' }} />
                          )}
                          <span style={{ width: 6.5, height: 6.5, borderRadius: '50%', background: aiCfg.adminOnline ? '#34d399' : '#fbbf24', boxShadow: aiCfg.adminOnline ? '0 0 8px #34d399' : '0 0 6px #fbbf24' }} />
                        </span>
                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {aiCfg.adminOnline
                            ? (isBn ? 'প্রতিনিধি এখন অনলাইনে আছেন' : 'Representative Online Now')
                            : (isBn ? 'ব্যস্ত থাকলে ১৫ সেকেন্ডে সাইকা রিসিভ করবে' : 'Auto-connects Saika in 15s if busy')}
                        </span>
                      </div>
                    </div>
                    <div style={{
                      width: 34,
                      height: 34,
                      borderRadius: '50%',
                      background: 'rgba(52, 211, 153, 0.11)',
                      border: '1px solid rgba(52, 211, 153, 0.28)',
                      color: '#6ee7b7',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <polyline points="9 18 15 12 9 6" />
                      </svg>
                    </div>
                  </button>

                  {/* Minimal Frosted Glass Utility Bar (Crisp Monochrome SVGs — Zero Clutter) */}
                  <div style={{
                    borderRadius: 14,
                    background: 'rgba(255, 255, 255, 0.024)',
                    border: '1px solid rgba(255, 255, 255, 0.075)',
                    overflow: 'hidden'
                  }}>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', borderBottom: (showOptionalCallerFields || cbOpen) ? '1px solid rgba(255,255,255,0.07)' : 'none' }}>
                      <button
                        type="button"
                        className="conc-util-btn"
                        onClick={() => { setShowOptionalCallerFields((v) => !v); setCbOpen(false); }}
                        style={{
                          padding: '10px 8px',
                          background: showOptionalCallerFields ? 'rgba(232,197,104,0.1)' : 'transparent',
                          border: 'none',
                          borderRight: '1px solid rgba(255,255,255,0.07)',
                          color: showOptionalCallerFields ? '#f6dc93' : '#aeb9cc',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6
                        }}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.85, flexShrink: 0 }}>
                          <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                          <circle cx="12" cy="7" r="4" />
                        </svg>
                        <span>{isBn ? 'নাম / নম্বর' : 'Name / Phone'}</span>
                      </button>
                      <button
                        type="button"
                        className="conc-util-btn"
                        onClick={() => { setCbOpen((v) => !v); setShowOptionalCallerFields(false); setCbResult(null); }}
                        style={{
                          padding: '10px 8px',
                          background: cbOpen ? 'rgba(232,197,104,0.1)' : 'transparent',
                          border: 'none',
                          color: cbOpen ? '#f6dc93' : '#aeb9cc',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          gap: 6
                        }}
                      >
                        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.85, flexShrink: 0 }}>
                          <polyline points="16 2 16 8 22 8" />
                          <line x1="23" y1="1" x2="16" y2="8" />
                          <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                        </svg>
                        <span>{isBn ? 'কলব্যাক রিকোয়েস্ট' : 'Request Callback'}</span>
                      </button>
                    </div>

                    {showOptionalCallerFields && (
                      <div style={{ padding: 11, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                          {intentChips.map((chip) => {
                            const sel = callDept === chip.key;
                            return (
                              <button
                                key={chip.key}
                                type="button"
                                onClick={() => setCallDept(chip.key)}
                                style={{
                                  padding: '4.5px 10px',
                                  borderRadius: 999,
                                  fontSize: 10.5,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  border: sel ? '1px solid rgba(232,197,104,0.65)' : '1px solid rgba(255,255,255,0.1)',
                                  background: sel ? 'rgba(232,197,104,0.18)' : 'rgba(255,255,255,0.03)',
                                  color: sel ? '#f6dc93' : '#cbd5e1'
                                }}
                              >
                                {isBn ? chip.bn : chip.en}
                              </button>
                            );
                          })}
                        </div>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                          <input
                            type="text"
                            placeholder={isBn ? 'আপনার নাম' : 'Your Name'}
                            value={callerName}
                            onChange={(e) => setCallerName(e.target.value)}
                            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.11)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, outline: 'none' }}
                          />
                          <input
                            type="tel"
                            placeholder={isBn ? 'মোবাইল নম্বর' : 'Mobile No.'}
                            value={callerPhone}
                            onChange={(e) => setCallerPhone(e.target.value)}
                            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.11)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, outline: 'none' }}
                          />
                        </div>
                      </div>
                    )}

                    {cbOpen && (
                      <div style={{ padding: 11, display: 'flex', flexDirection: 'column', gap: 8 }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                          <input
                            type="text"
                            placeholder={isBn ? 'আপনার নাম' : 'Your Name'}
                            value={callerName}
                            onChange={(e) => setCallerName(e.target.value)}
                            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.11)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, outline: 'none' }}
                          />
                          <input
                            type="tel"
                            placeholder={isBn ? '01XXXXXXXXX' : 'Mobile No.'}
                            value={callerPhone}
                            onChange={(e) => setCallerPhone(e.target.value)}
                            style={{ width: '100%', boxSizing: 'border-box', padding: '8px 10px', borderRadius: 10, border: '1px solid rgba(255,255,255,0.11)', background: 'rgba(255,255,255,0.04)', color: '#fff', fontSize: 12, outline: 'none' }}
                          />
                        </div>
                        <button
                          type="button"
                          disabled={cbBusy}
                          onClick={submitCallbackRequest}
                          style={{
                            width: '100%',
                            padding: '9px 12px',
                            borderRadius: 10,
                            border: '1px solid rgba(232,197,104,0.42)',
                            background: 'linear-gradient(135deg, rgba(232,197,104,0.2), rgba(212,175,55,0.08))',
                            color: '#f6dc93',
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: 'pointer'
                          }}
                        >
                          {cbBusy ? (isBn ? 'পাঠানো হচ্ছে…' : 'Sending…') : (isBn ? 'ফ্রি কলব্যাক পাঠান — আমরাই কল দেব' : 'Request Instant Callback')}
                        </button>
                        {cbResult && (
                          <div style={{ fontSize: 11, color: cbResult.ok ? '#6ee7b7' : '#fca5a5', lineHeight: 1.4 }}>
                            {cbResult.msg}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                /* Active Human SIP Call Screen */
                <div style={{ padding: '8px 4px', textAlign: 'center' }}>
                  <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'radial-gradient(circle, rgba(16,185,129,0.28), rgba(16,185,129,0.06))', border: '2px solid #10b981', boxShadow: '0 0 24px rgba(16,185,129,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 10px', color: '#34d399' }}>
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                      <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                    </svg>
                  </div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#fff' }}>{brand} Support</div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>{callDept} Desk</div>
                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7, margin: '6px 0' }}>
                    <span style={{ fontSize: 14, color: callState === 'connected' ? '#34d399' : '#f5d77b', fontWeight: 800, fontFamily: 'monospace' }}>
                      {callState === 'connecting'
                        ? (isBn ? 'সংযোগ করা হচ্ছে…' : 'Connecting…')
                        : callState === 'ringing'
                        ? (isBn ? 'প্রতিনিধিকে রিং হচ্ছে…' : 'Ringing agent…')
                        : `${String(Math.floor(callSecs / 60)).padStart(2, '0')}:${String(callSecs % 60).padStart(2, '0')}`}
                    </span>
                    {callState === 'connected' && (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: '2.5px 8px',
                          borderRadius: 999,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 5,
                          background: callQuality.reconnecting
                            ? 'rgba(245,158,11,0.18)'
                            : callQuality.level === 'good'
                            ? 'rgba(16,185,129,0.15)'
                            : callQuality.level === 'fair'
                            ? 'rgba(245,158,11,0.15)'
                            : 'rgba(239,68,68,0.18)',
                          color: callQuality.reconnecting
                            ? '#fcd34d'
                            : callQuality.level === 'good'
                            ? '#6ee7b7'
                            : callQuality.level === 'fair'
                            ? '#fcd34d'
                            : '#fca5a5',
                          border: '1px solid rgba(255,255,255,0.1)'
                        }}
                      >
                        <span style={{
                          width: 6,
                          height: 6,
                          borderRadius: '50%',
                          background: callQuality.reconnecting ? '#fbbf24' : callQuality.level === 'good' ? '#34d399' : callQuality.level === 'fair' ? '#fbbf24' : '#f87171'
                        }} />
                        <span>
                          {callQuality.reconnecting
                            ? (isBn ? 'রিকানেক্ট হচ্ছে…' : 'Reconnecting…')
                            : `${callQuality.level === 'good' ? 'HD' : callQuality.level === 'fair' ? 'Fair' : 'Weak'}${callQuality.rttMs != null ? ` · ${callQuality.rttMs}ms` : ''}`}
                        </span>
                      </span>
                    )}
                  </div>

                  {callState === 'ringing' && humanFallbackSecs !== null && (
                    <div style={{ margin: '4px auto 10px', padding: '9px 11px', borderRadius: 13, background: 'rgba(232,197,104,0.09)', border: '1px solid rgba(232,197,104,0.3)', fontSize: 11, color: '#f6dc93', display: 'flex', flexDirection: 'column', gap: 7 }}>
                      <span>
                        {isBn
                          ? `প্রতিনিধি ব্যস্ত থাকলে ${humanFallbackSecs} সেকেন্ড পর সাইকা অটো রিসিভ করবে`
                          : `Saika AI auto-answers in ${humanFallbackSecs}s if agents are busy`}
                      </span>
                      <button
                        type="button"
                        onClick={() => { stopLiveCall(true); setTimeout(() => startAiVisitorCallRef.current?.(), 180); }}
                        style={{ padding: '7px 11px', borderRadius: 9, border: 'none', background: 'linear-gradient(135deg, #f8e2a1, #d4af37)', color: '#090b12', fontWeight: 700, fontSize: 11.5, cursor: 'pointer' }}
                      >
                        {isBn ? 'অপেক্ষা না করে এখনই সাইকার সাথে বলুন' : 'Talk to Saika AI Now'}
                      </button>
                    </div>
                  )}

                  {/* Live In-Call Co-Browsing Cards pushed by Human Representative */}
                  {callState === 'connected' && coBrowseCards.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7, margin: '8px 0 10px', textAlign: 'left', maxHeight: 205, overflowY: 'auto' }}>
                      <div style={{ fontSize: 10, fontWeight: 800, color: '#f5d77b', letterSpacing: '0.03em' }}>
                        ✨ {isBn ? 'প্রতিনিধি আপনার জন্য পাঠিয়েছেন' : 'Shared by Representative'}
                      </div>
                      {coBrowseCards.map((ev: any) => (
                        <div key={ev.id} style={{ padding: '8px 10px', borderRadius: 11, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(212,175,55,0.34)', fontSize: 11.5 }}>
                          {ev.kind === 'product' && ev.product && (
                            <div style={{ display: 'flex', gap: 9, alignItems: 'center' }}>
                              {ev.product.image && (
                                <img src={ev.product.image} alt={ev.product.name} style={{ width: 46, height: 46, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                              )}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{ev.product.name}</div>
                                <div style={{ color: '#f5d77b', fontWeight: 800, fontSize: 12 }}>৳{ev.product.price}</div>
                                <div style={{ display: 'flex', gap: 5, marginTop: 4, flexWrap: 'wrap' }}>
                                  <button type="button" onClick={() => go('/product/' + ev.product.slug)} style={{ padding: '3px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.08)', color: '#fff', fontSize: 10.5, fontWeight: 700, cursor: 'pointer' }}>
                                    {isBn ? 'দেখুন' : 'View'}
                                  </button>
                                  <button type="button" onClick={() => cartCtx?.add?.({ id: ev.product.id, name: ev.product.name, slug: ev.product.slug, price: ev.product.price, image: ev.product.image } as any, 1)} style={{ padding: '3px 8px', borderRadius: 6, border: 'none', background: '#10b981', color: '#fff', fontSize: 10.5, fontWeight: 800, cursor: 'pointer' }}>
                                    {isBn ? '+ কার্ট' : '+ Cart'}
                                  </button>
                                  <button type="button" onClick={() => { cartCtx?.add?.({ id: ev.product.id, name: ev.product.name, slug: ev.product.slug, price: ev.product.price, image: ev.product.image } as any, 1); go('/checkout'); }} style={{ padding: '3px 8px', borderRadius: 6, border: 'none', background: '#e5c158', color: '#0b0d16', fontSize: 10.5, fontWeight: 800, cursor: 'pointer' }}>
                                    {isBn ? '⚡ অর্ডার' : '⚡ Buy'}
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                          {ev.kind === 'coupon' && (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <div>
                                <div style={{ fontSize: 10, color: '#94a3b8' }}>{isBn ? '🎟️ বিশেষ ডিসকাউন্ট কুপন' : '🎟️ Special Coupon'}</div>
                                <div style={{ fontWeight: 900, color: '#f5d77b', fontSize: 13, letterSpacing: '0.06em' }}>{ev.code}</div>
                                {ev.discountText && <div style={{ fontSize: 10.5, color: '#6ee7b7' }}>{ev.discountText}</div>}
                              </div>
                              <button
                                type="button"
                                onClick={() => { try { navigator.clipboard.writeText(ev.code); setCoBrowseCopied(ev.id); setTimeout(() => setCoBrowseCopied(''), 2000); } catch (_) {} }}
                                style={{ padding: '5px 10px', borderRadius: 7, border: 'none', background: '#e5c158', color: '#0b0d16', fontWeight: 800, fontSize: 11, cursor: 'pointer' }}
                              >
                                {coBrowseCopied === ev.id ? '✓ Copied' : (isBn ? 'কপি' : 'Copy')}
                              </button>
                            </div>
                          )}
                          {ev.kind === 'payment' && (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                              <div>
                                <div style={{ fontSize: 10.5, color: '#f9a8d4', fontWeight: 800 }}>💳 {ev.method}{ev.amount ? ` · ৳${ev.amount}` : ''}</div>
                                <div style={{ fontWeight: 900, color: '#fff', fontSize: 13.5, fontFamily: 'monospace' }}>{ev.number}</div>
                                {ev.note && <div style={{ fontSize: 10, color: '#cbd5e1' }}>{ev.note}</div>}
                              </div>
                              <button
                                type="button"
                                onClick={() => { try { navigator.clipboard.writeText(ev.number); setCoBrowseCopied(ev.id); setTimeout(() => setCoBrowseCopied(''), 2000); } catch (_) {} }}
                                style={{ padding: '5px 10px', borderRadius: 7, border: 'none', background: '#ec4899', color: '#fff', fontWeight: 800, fontSize: 11, cursor: 'pointer' }}
                              >
                                {coBrowseCopied === ev.id ? '✓ Copied' : (isBn ? 'নম্বর কপি' : 'Copy No.')}
                              </button>
                            </div>
                          )}
                          {ev.kind === 'order_created' && (
                            <div style={{ color: '#6ee7b7' }}>
                              <div style={{ fontWeight: 800 }}>✅ {isBn ? `অর্ডার কনফার্ম হয়েছে (#${ev.orderId})` : `Order Created (#${ev.orderId})`}</div>
                              <div style={{ fontSize: 11, color: '#e2e8f0', marginTop: 2 }}>{ev.itemsSummary}{ev.total ? ` · মোট ৳${ev.total}` : ''}</div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {audioRouteHint && (
                    <div style={{ margin: '6px 0 10px', padding: '6px 9px', borderRadius: 9, background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.28)', fontSize: 10.5, color: '#fde68a', lineHeight: 1.4 }}>
                      {audioRouteHint}
                    </div>
                  )}

                  {callQueueInfo && callState !== 'connected' && (
                    <div style={{ margin: '0 auto 10px', padding: '8px 11px', borderRadius: 11, background: 'rgba(212,175,55,0.1)', border: '1px solid rgba(212,175,55,0.28)' }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: '#f5d77b' }}>
                        {isBn ? `আপনার সিরিয়াল: #${callQueueInfo.serialNumber}` : `Serial: #${callQueueInfo.serialNumber}`}
                      </div>
                      <div style={{ fontSize: 10.5, color: '#cbd5e1', marginTop: 2 }}>
                        {callQueueInfo.aheadCount > 0
                          ? (isBn ? `আপনার সামনে ${callQueueInfo.aheadCount} জন অপেক্ষায়` : `${callQueueInfo.aheadCount} caller(s) ahead`)
                          : (isBn ? 'প্রতিনিধি এখনই যুক্ত হচ্ছেন' : 'Connecting next available agent')}
                      </div>
                    </div>
                  )}

                  {callState === 'connected' && showKeypad && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7, maxWidth: 210, margin: '0 auto 12px' }}>
                      {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() => { try { sessionRef.current?.sendDTMF(d); } catch (_) {} }}
                          style={{ height: 36, borderRadius: 9, border: '1px solid rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
                        >
                          {d}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Crisp Labeled iOS-Style Control Grid + Full-Width End Call */}
                  {callState === 'connected' && (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6, marginTop: 10, marginBottom: 10 }}>
                      <button
                        type="button"
                        onClick={() => {
                          if (sessionRef.current) {
                            if (callMuted) sessionRef.current.unmute({ audio: true });
                            else sessionRef.current.mute({ audio: true });
                          }
                          setCallMuted(!callMuted);
                        }}
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 4px', borderRadius: 13, border: '1px solid rgba(255,255,255,0.14)', background: callMuted ? 'rgba(239,68,68,0.28)' : 'rgba(255,255,255,0.06)', color: '#fff', cursor: 'pointer' }}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          {callMuted ? (<><line x1="1" y1="1" x2="23" y2="23" /><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V4a3 3 0 0 0-5.94-.6" /></>) : (<><path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" /><path d="M19 10v2a7 7 0 0 1-14 0v-2" /></>)}
                        </svg>
                        <span style={{ fontSize: 10, fontWeight: 700 }}>{callMuted ? (isBn ? 'আনমিউট' : 'Unmute') : (isBn ? 'মিউট' : 'Mute')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={toggleHumanAudioMode}
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 4px', borderRadius: 13, border: humanAudioMode === 'earpiece' ? '1px solid rgba(212,175,55,0.55)' : '1px solid rgba(255,255,255,0.14)', background: humanAudioMode === 'earpiece' ? 'rgba(212,175,55,0.22)' : 'rgba(255,255,255,0.06)', color: humanAudioMode === 'earpiece' ? '#f5d77b' : '#fff', cursor: 'pointer' }}
                      >
                        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                          {humanAudioMode === 'speaker' ? (<><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" /><path d="M15.54 8.46a5 5 0 0 1 0 7.07" /></>) : (<><path d="M3 18v-6a9 9 0 0 1 18 0v6" /><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" /></>)}
                        </svg>
                        <span style={{ fontSize: 10, fontWeight: 700 }}>{humanAudioMode === 'speaker' ? (isBn ? 'স্পিকার' : 'Speaker') : (isBn ? 'ইয়ারপিস' : 'Earpiece')}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowKeypad((v) => !v)}
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 4px', borderRadius: 13, border: '1px solid rgba(255,255,255,0.14)', background: showKeypad ? 'rgba(212,175,55,0.22)' : 'rgba(255,255,255,0.06)', color: '#fff', cursor: 'pointer' }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                          <rect x="4" y="4" width="4" height="4" rx="1" /><rect x="10" y="4" width="4" height="4" rx="1" /><rect x="16" y="4" width="4" height="4" rx="1" />
                          <rect x="4" y="10" width="4" height="4" rx="1" /><rect x="10" y="10" width="4" height="4" rx="1" /><rect x="16" y="10" width="4" height="4" rx="1" />
                        </svg>
                        <span style={{ fontSize: 10, fontWeight: 700 }}>{isBn ? 'কিপ্যাড' : 'Keypad'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpen(false)}
                        style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, padding: '10px 4px', borderRadius: 13, border: '1px solid rgba(16,185,129,0.4)', background: 'rgba(16,185,129,0.14)', color: '#6ee7b7', cursor: 'pointer' }}
                      >
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="4 14 10 14 10 20" /><polyline points="20 10 14 10 14 4" /><line x1="14" y1="10" x2="21" y2="3" /><line x1="3" y1="21" x2="10" y2="14" />
                        </svg>
                        <span style={{ fontSize: 10, fontWeight: 700 }}>{isBn ? 'ব্রাউজ' : 'Browse'}</span>
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => { setAudioRouteHint(''); stopLiveCall(); setShowKeypad(false); }}
                    style={{ width: '100%', padding: '11px', marginTop: callState === 'connected' ? 0 : 10, borderRadius: 999, border: 'none', background: 'linear-gradient(135deg, #ef4444, #b91c1c)', color: '#fff', fontWeight: 800, cursor: 'pointer', fontSize: 13, boxShadow: '0 6px 18px rgba(220,38,38,0.4)' }}
                  >
                    {isBn ? 'কল কাটুন' : 'End Call'}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: BUILT-IN INSTANT ORDER TRACKER */}
          {hubTab === 'track' && !isCallInProgress && (
            <div style={{ padding: '14px 15px 16px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 11 }}>
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#fff' }}>
                  {isBn ? 'ইনস্ট্যান্ট অর্ডার ট্র্যাকার' : 'Instant Order Tracker'}
                </div>
                <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 2 }}>
                  {isBn ? 'আপনার মোবাইল নম্বর অথবা অর্ডার আইডি দিয়ে লাইভ কুরিয়ার স্ট্যাটাস দেখুন' : 'Enter your mobile number or Order ID for live parcel status'}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  type="text"
                  value={trackQuery}
                  onChange={(e) => setTrackQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') runOrderTrack(); }}
                  placeholder={isBn ? '01XXXXXXXXX বা DOT-XXXX' : '01XXXXXXXXX or DOT-XXXX'}
                  style={{ flex: 1, minWidth: 0, padding: '9px 11px', borderRadius: 11, border: '1px solid rgba(255,255,255,0.15)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 12.5, outline: 'none' }}
                />
                <button
                  type="button"
                  disabled={trackBusy}
                  onClick={runOrderTrack}
                  style={{ padding: '0 14px', borderRadius: 11, border: 'none', background: 'linear-gradient(135deg, #e5c158, #c59b27)', color: '#0b0d16', fontWeight: 800, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}
                >
                  {trackBusy ? '…' : (isBn ? 'ট্র্যাক' : 'Track')}
                </button>
              </div>

              {trackErr && (
                <div style={{ padding: '8px 10px', borderRadius: 10, background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.3)', color: '#fca5a5', fontSize: 11.5 }}>
                  {trackErr}
                </div>
              )}

              {trackResults && trackResults.length === 0 && !trackErr && (
                <div style={{ padding: '16px 12px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', textAlign: 'center', fontSize: 12, color: '#94a3b8' }}>
                  {isBn ? 'এই নম্বর বা অর্ডার আইডিতে কোনো অর্ডার পাওয়া যায়নি।' : 'No orders found for this number or ID.'}
                </div>
              )}

              {trackResults && trackResults.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {trackResults.map((ord) => (
                    <div key={ord.id} style={{ padding: '11px 12px', borderRadius: 14, background: 'rgba(255,255,255,0.045)', border: '1px solid rgba(212,175,55,0.28)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <span style={{ fontSize: 12.5, fontWeight: 800, color: '#f5d77b' }}>#{ord.id}</span>
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#fff' }}>৳{ord.total}</span>
                      </div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: ord.stepIndex === -1 ? '#f87171' : '#6ee7b7', marginBottom: 6 }}>
                        {isBn ? ord.statusLabelBn : ord.statusLabelEn}
                      </div>
                      {/* 4-Step Timeline */}
                      {ord.stepIndex >= 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4, marginBottom: 7 }}>
                          {trackSteps.map((st, idx) => {
                            const done = idx <= ord.stepIndex;
                            return (
                              <div key={idx} style={{ textAlign: 'center' }}>
                                <div style={{ height: 4, borderRadius: 4, background: done ? 'linear-gradient(90deg, #e5c158, #10b981)' : 'rgba(255,255,255,0.12)', marginBottom: 4 }} />
                                <span style={{ fontSize: 9.5, fontWeight: done ? 700 : 500, color: done ? '#e2e8f0' : '#64748b' }}>
                                  {isBn ? st.bn : st.en}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {ord.itemsSummary && <div style={{ fontSize: 11, color: '#94a3b8' }}>{ord.itemsSummary}</div>}
                      {(ord.courierName || ord.trackingCode) && (
                        <div style={{ marginTop: 5, fontSize: 10.5, color: '#7dd3fc', fontFamily: 'monospace' }}>
                          {ord.courierName ? `${ord.courierName} ` : ''}{ord.trackingCode ? `· ${ord.trackingCode}` : ''}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: LUXURY WHATSAPP DIRECT */}
          {hubTab === 'whatsapp' && !isCallInProgress && (
            <div style={{ padding: '14px 15px 15px', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ padding: '10px 12px', borderRadius: 13, background: 'rgba(37, 211, 102, 0.1)', border: '1px solid rgba(37, 211, 102, 0.28)', fontSize: 12, color: '#d1fae5', lineHeight: 1.5 }}>
                {isBn
                  ? `সরাসরি আমাদের অফিসিয়াল হোয়াটসঅ্যাপে চ্যাট করতে নিচের যেকোনো অপশনে ট্যাপ করুন অথবা মেসেজ লিখুন:`
                  : `Tap a quick option below or type your message to chat on our official WhatsApp:`}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                {quickOptions.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => { setText(opt.msg); handleSend(opt.msg); }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: '1px solid rgba(255,255,255,0.1)',
                      background: 'rgba(255,255,255,0.045)',
                      color: '#f8fafc',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      textAlign: 'left'
                    }}
                  >
                    <span>{opt.label}</span>
                    <span style={{ color: '#25D366', fontSize: 15, fontWeight: 700 }}>›</span>
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') handleSend(); }}
                  placeholder={isBn ? 'হোয়াটসঅ্যাপ মেসেজ লিখুন…' : 'Type WhatsApp message…'}
                  style={{ flex: 1, minWidth: 0, padding: '9px 11px', borderRadius: 11, border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(255,255,255,0.06)', color: '#fff', fontSize: 12.5, outline: 'none' }}
                />
                <button
                  type="button"
                  onClick={() => handleSend()}
                  style={{ padding: '0 14px', borderRadius: 11, border: 'none', background: '#25D366', color: '#052e16', fontWeight: 800, fontSize: 12, cursor: 'pointer', flexShrink: 0 }}
                >
                  {isBn ? 'পাঠান' : 'Send'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Sleek Luxury Glass Concierge Launcher (Compact Single Orb on Mobile, Luxury Pill on Desktop) */}
      <div className="secrate-wa-trigger-container">
        {open ? (
          <button
            id="secrate-wa-toggle-btn"
            type="button"
            className="secrate-concierge-close-fab"
            onClick={() => { setOpen(false); setShowTooltip(false); }}
            aria-label="Close Concierge"
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              border: '1px solid rgba(212, 175, 55, 0.48)',
              background: 'rgba(11, 13, 22, 0.94)',
              backdropFilter: 'blur(16px)',
              color: '#f5d77b',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              boxShadow: '0 8px 24px rgba(0,0,0,0.45)'
            }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 9 }}>
            {/* Smart 5-Second Auto-Hide Mini Greeting Bubble (only when menu is collapsed) */}
            {showMiniHint && !chatyOpen && (
              <div className="secrate-concierge-mini-bubble">
                <button
                  type="button"
                  onClick={() => {
                    setShowMiniHint(false);
                    setChatyOpen(true);
                  }}
                  style={{ background: 'transparent', border: 'none', color: '#f8fafc', fontSize: 11.5, fontWeight: 700, cursor: 'pointer', padding: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#10b981', flexShrink: 0 }} />
                  <span>{isBn ? 'সাহায্য লাগবে? মেসেজ বা কল করুন' : 'Need help? Chat or Call'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowMiniHint(false)}
                  aria-label="Dismiss hint"
                  style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: 12, cursor: 'pointer', padding: '0 0 0 4px', lineHeight: 1 }}
                >
                  ×
                </button>
              </div>
            )}

            {/* Luxury 3-Channel Vertical Speed-Dial Menu (Call · AI Message · WhatsApp) */}
            {chatyOpen && (
              <div className="secrate-speed-dial-list">
                {/* 1. Free Call */}
                <button
                  id="secrate-free-call-btn"
                  type="button"
                  className="secrate-speed-dial-item"
                  onClick={() => {
                    setChatyOpen(false);
                    setShowMiniHint(false);
                    setHubTab('call');
                    setCallMode(true);
                    setCallState('form');
                    setCallErr('');
                    setOpen(true);
                  }}
                >
                  <span className="secrate-speed-dial-label">
                    {isBn ? 'ফ্রি কল (সাইকা)' : 'Free Call (Saika)'}
                  </span>
                  <span className="secrate-speed-dial-icon secrate-sd-call">
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z" />
                    </svg>
                  </span>
                </button>

                {/* 2. AI Message Chat */}
                <button
                  type="button"
                  className="secrate-speed-dial-item"
                  onClick={() => {
                    setChatyOpen(false);
                    setShowMiniHint(false);
                    setHubTab('chat');
                    setCallMode(false);
                    setOpen(true);
                  }}
                >
                  <span className="secrate-speed-dial-label">
                    {isBn ? 'AI মেসেজ চ্যাট' : 'AI Message Chat'}
                  </span>
                  <span className="secrate-speed-dial-icon secrate-sd-chat">
                    <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                      <circle cx="9.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
                      <circle cx="12.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
                      <circle cx="15.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
                    </svg>
                  </span>
                </button>

                {/* 3. WhatsApp */}
                <button
                  type="button"
                  className="secrate-speed-dial-item"
                  onClick={() => {
                    setChatyOpen(false);
                    setShowMiniHint(false);
                    setHubTab('whatsapp');
                    setCallMode(false);
                    setOpen(true);
                  }}
                >
                  <span className="secrate-speed-dial-label">
                    {isBn ? 'হোয়াটসঅ্যাপ' : 'WhatsApp'}
                  </span>
                  <span className="secrate-speed-dial-icon secrate-sd-wa">
                    <WhatsAppIcon size={21} variant="official" />
                  </span>
                </button>
              </div>
            )}

            {/* Single Clean Primary Launcher Button (Toggles 3-Option Menu) */}
            <button
              id="secrate-wa-toggle-btn"
              type="button"
              className={'secrate-concierge-pill' + (chatyOpen ? ' is-open' : '')}
              onClick={() => {
                setShowMiniHint(false);
                setShowTooltip(false);
                setChatyOpen((v) => !v);
              }}
              aria-label="Open Contact Options"
            >
              {chatyOpen ? (
                <span style={{ width: 34, height: 34, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f5d77b' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </span>
              ) : (
                <>
                  <span className="secrate-concierge-orb">
                    <img
                      src="/saika-crystal-orb.png"
                      alt="Saika"
                      className="secrate-concierge-orb-img"
                    />
                    <span className="secrate-concierge-msg-icon" aria-hidden="true">
                      <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
                        <circle cx="9.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
                        <circle cx="12.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
                        <circle cx="15.5" cy="12" r="0.9" fill="currentColor" stroke="none" />
                      </svg>
                    </span>
                    <span className="secrate-concierge-online-dot" />
                  </span>
                  <span className="secrate-concierge-pill-text">
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: '#fff', letterSpacing: '0.01em' }}>
                      {isBn ? 'সাইকা কেয়ার' : `${brand} Care`}
                    </span>
                    <span style={{ fontSize: 10, fontWeight: 600, color: '#f5d77b' }}>
                      {isBn ? 'কল · মেসেজ · হোয়াটসঅ্যাপ' : 'Call · Message · WhatsApp'}
                    </span>
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function Toast() {
  const { toast } = useCart();
  return <div className={'toast' + (toast ? ' show' : '')} aria-live="polite">{toast}</div>;
}

function CartFab() {
  const { count, total, setOpen } = useCart();
  const route = useRoute();
  if (route.name === 'checkout' || route.name === 'confirm') return null;
  return (
    <button className="tabaya-side-cart" onClick={() => setOpen(true)} aria-label="Open your shopping bag" title="Shopping Bag">
      <div className="side-cart-top">
        <svg className="side-cart-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8h12l-.8 11.6a1 1 0 0 1-1 .9H7.8a1 1 0 0 1-1-.9L6 8z" />
          <path d="M9 8V7a3 3 0 0 1 6 0v1" />
        </svg>
        <span className="side-cart-count">{count}</span>
        <span className="side-cart-label">{count === 1 ? 'ITEMS' : 'ITEMS'}</span>
      </div>
      <div className="side-cart-bot">
        <span className="side-cart-price">{taka(total)}</span>
      </div>
    </button>
  );
}

function Shell() {
  const route = useRoute();
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    getSettings().then((settings: any) => {
      const appearance = settings?.appearance || {};
      const root = document.documentElement;
      if (typeof appearance.accent === 'string' && /^#[0-9a-f]{6}$/i.test(appearance.accent)) root.style.setProperty('--store-accent', appearance.accent);
      if (typeof appearance.font === 'string') root.style.setProperty('--store-font', `'${appearance.font}', Inter, sans-serif`);
      if ([2, 3, 4].includes(Number(appearance.desktopColumns))) root.style.setProperty('--store-columns-desktop', String(appearance.desktopColumns));
      if ([1, 2].includes(Number(appearance.mobileColumns))) root.style.setProperty('--store-columns-mobile', String(appearance.mobileColumns));
      if (['contain', 'cover'].includes(appearance.imageFit)) root.style.setProperty('--store-image-fit', appearance.imageFit);
    }).catch(() => {});
  }, []);
  if (route.name === 'admin') return <Suspense fallback={<StoreLoading admin />}><Admin /></Suspense>;

  // Dedicated Landing Page Funnel — strictly ONLY /page/<slug> or /page/<slug>/thankyou
  const infoSlugs = ['privacy', 'terms', 'about', 'shipping', 'returns', 'contact', 'journal'];
  const isLanding = route.name === 'page' && !!route.param && !infoSlugs.includes(route.param.toLowerCase());

  if (isLanding) {
    const paramLower = (route.param || '').toLowerCase();
    const isThankYou = paramLower.endsWith('/thankyou') || paramLower.includes('/thankyou');
    const landingSlug = (route.param || '').replace(/\/thankyou\/?$/i, '').trim();

    if (isThankYou) {
      return (
        <Suspense fallback={<StoreLoading />}>
          <LandingThankYou slug={landingSlug} />
          <Toast />
        </Suspense>
      );
    }

    return (
      <Suspense fallback={<StoreLoading />}>
        <LoveLockLanding slug={route.param} />
        <SmartWhatsAppChat />
        <Toast />
      </Suspense>
    );
  }

  if (typeof window !== 'undefined' && /^\/review\/?$/i.test(window.location.pathname)) {
    return (
      <Suspense fallback={<StoreLoading />}>
        <PublicReviewPage />
      </Suspense>
    );
  }

  let page;
  if (route.name === 'shop') page = <Shop category={route.param} />;
  else if (route.name === 'product') page = <ProductPage slug={route.param} />;
  else if (route.name === 'checkout') page = <Checkout />;
  else if (route.name === 'track') page = <Track />;
  else if (route.name === 'account') page = <CustomerAccountPage onNavigate={go} />;
  else if (route.name === 'info' || (route.name === 'page' && infoSlugs.includes((route.param || '').toLowerCase()))) page = <InfoPage slug={route.param} />;
  else if (route.name === 'confirm') page = <Confirm id={route.param} />;
  else page = <Home />;
  return (
    <>
      <div className="amb"><span className="orb o1" /><span className="orb o2" /><span className="orb o3" /></div><div className="cursor" id="cur" /><div className="grain" />
      <Effects />
      <Header onSearch={() => setSearchOpen(true)} />
      <main><div className="page-in" key={route.name + ':' + route.param}>{page}</div></main>
      <Footer />
      <CartDrawer />
      <WishlistDrawer />
      <MobileTabs />
      <SmartWhatsAppChat />
      <CartFab />
      <Toast />
      <NotificationWidgets />
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

export default function App() {
  return (
    <CustomerProvider>
      <CartProvider>
        <WishlistProvider>
          <Shell />
        </WishlistProvider>
      </CartProvider>
    </CustomerProvider>
  );
}

