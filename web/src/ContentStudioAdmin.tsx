import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useStoreLanguage } from './language';

interface StylePreset {
  id: string;
  label: string;
  emoji: string;
}

interface StudioConfig {
  enabled: boolean;
  publishMode: 'review_queue' | 'autopilot';
  dailyPostsTarget: number;
  dailyVideoTarget: number;
  dailyReviewTarget: number;
  repeatSmallCatalogCount: number;
  scheduleTimesDhaka: string[];
  imageModel: string;
  videoModel: string;
  aspectRatio: string;
  visualEngine?: 'free_studio' | 'gemini_ai';
  defaultStylePreset: string;
  brandWatermarkEnabled: boolean;
  showPriceBadge: boolean;
  separateGeminiApiKey: string;
  hasSeparateKey?: boolean;
  dailyQuotaCap: number;
  excludedProductIds: string[];
  priorityVideoProductIds: string[];
  publishFacebook: boolean;
  publishInstagram: boolean;
  publishTikTok?: boolean;
  tiktokPostMode?: 'inbox_draft' | 'direct_public';
  tiktokClientKey?: string;
  tiktokClientSecret?: string;
  hasTiktokSecret?: boolean;
  autoPinCommentProduct: boolean;
  brandVoice?: string;
  lastQuotaError?: string;
  lastQuotaErrorAt?: string | null;
}

interface RankedProd {
  id: string;
  name: string;
  price: number;
  image: string;
  category: string;
  demandScore: number;
  orders30d: number;
  inquiries14d: number;
  reviews5Star: number;
  excluded: boolean;
  priorityVideo: boolean;
  totalPosts: number;
  postsLast7d: number;
  videosLast7d?: number;
}

interface StudioItem {
  id: string;
  type: 'poster' | 'combo_poster' | 'video' | 'review_card' | 'review_screenshot';
  status: 'draft' | 'published' | 'failed' | 'partial' | 'scheduled';
  platformResults?: Record<string, { state: string; id?: string; error?: string }>;
  archived?: boolean;
  productId: string;
  productIds?: string[];
  productName: string;
  productPrice: number;
  comboOfferNote?: string;
  angleId?: string;
  angleLabel: string;
  modelUsed: string;
  mediaType: 'image' | 'video';
  mediaUrl: string;
  caption: string;
  scheduledFor?: string;
  fbPostId?: string;
  igMediaId?: string;
  tiktokPublishId?: string;
  tiktokPostMode?: string;
  metrics?: { likes: number; comments: number; shares: number; syncedAt: string } | null;
  commentLeads?: { comments: number; privateDms: number; phoneLeads: number };
  publishError?: string;
  createdAt: string;
  publishedAt?: string | null;
}

interface BatchJob {
  running: boolean;
  done: number;
  total: number;
  currentLabel: string;
  startedAt: string | null;
  finishedAt: string | null;
  lastError: string;
}

interface CalendarSlot {
  time: string;
  slotType: 'poster' | 'video' | 'review_card';
  stylePresetId?: string;
  styleEmoji?: string;
  styleLabel: string;
  plannedProductId: string;
  plannedProductName: string;
  plannedProductImage: string;
  existingItemId: string;
  status: 'planned' | 'draft' | 'published' | 'failed';
}

interface CalendarDay {
  dateKey: string;
  weekday: string;
  isToday: boolean;
  slots: CalendarSlot[];
}

const PRESET_SWATCHES: Record<string, { bg: string; border: string; accent: string }> = {
  luxury_marble: {
    bg: 'linear-gradient(135deg, rgba(245,215,142,0.22) 0%, rgba(161,123,55,0.12) 100%)',
    border: 'rgba(245,215,142,0.55)',
    accent: '#f5d78e',
  },
  korean_glow: {
    bg: 'linear-gradient(135deg, rgba(244,114,182,0.22) 0%, rgba(192,132,252,0.14) 100%)',
    border: 'rgba(244,114,182,0.55)',
    accent: '#f472b6',
  },
  flash_offer: {
    bg: 'linear-gradient(135deg, rgba(251,146,60,0.24) 0%, rgba(239,68,68,0.14) 100%)',
    border: 'rgba(251,146,60,0.55)',
    accent: '#fb923c',
  },
  minimal_editorial: {
    bg: 'linear-gradient(135deg, rgba(226,232,240,0.18) 0%, rgba(148,163,184,0.10) 100%)',
    border: 'rgba(226,232,240,0.45)',
    accent: '#e2e8f0',
  },
  festive_glam: {
    bg: 'linear-gradient(135deg, rgba(16,185,129,0.22) 0%, rgba(234,179,8,0.16) 100%)',
    border: 'rgba(52,211,153,0.5)',
    accent: '#34d399',
  },
};

function getTok() {
  return localStorage.getItem('dot_admin') || '';
}

async function studioFetch(path: string, opts: RequestInit = {}) {
  const res = await fetch(path, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': getTok(),
      ...(opts.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function formatTimeAgo(iso?: string | null) {
  if (!iso) return 'Just now';
  const diff = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return new Date(iso).toLocaleDateString();
}

export const ContentStudioAdmin: React.FC = () => {
  const { isBengali } = useStoreLanguage();
  const L = (en: string, bn: string) => (isBengali ? bn : en);

  const [tab, setTab] = useState<'studio' | 'combo' | 'calendar' | 'products' | 'settings'>('studio');
  const [loading, setLoading] = useState(true);
  const [busyMsg, setBusyMsg] = useState('');
  const [itemBusy, setItemBusy] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [storeName, setStoreName] = useState('Store');
  const [fbPageName, setFbPageName] = useState('Facebook Page');
  const [igUsername, setIgUsername] = useState('');
  const [tiktokConnected, setTiktokConnected] = useState(false);
  const [tiktokUsername, setTiktokUsername] = useState('');
  const [tiktokRedirectUri, setTiktokRedirectUri] = useState('');
  const [geminiConnected, setGeminiConnected] = useState(false);
  const [fbConnected, setFbConnected] = useState(false);
  const [igConnected, setIgConnected] = useState(false);
  const [dhakaNow, setDhakaNow] = useState('');
  const [reviewsCount, setReviewsCount] = useState(0);

  const [cfg, setCfgState] = useState<StudioConfig>({
    enabled: false,
    publishMode: 'review_queue',
    dailyPostsTarget: 5,
    dailyVideoTarget: 1,
    dailyReviewTarget: 1,
    repeatSmallCatalogCount: 2,
    scheduleTimesDhaka: ['10:30', '13:30', '16:30', '19:30', '21:30'],
    imageModel: 'gemini-3.1-flash-lite-image',
    videoModel: 'gemini-omni-1.2-flash',
    aspectRatio: '4:5',
    visualEngine: 'free_studio',
    defaultStylePreset: 'luxury_marble',
    brandWatermarkEnabled: true,
    showPriceBadge: true,
    separateGeminiApiKey: '',
    dailyQuotaCap: 12,
    excludedProductIds: [],
    priorityVideoProductIds: [],
    publishFacebook: true,
    publishInstagram: false,
    publishTikTok: false,
    tiktokPostMode: 'inbox_draft',
    tiktokClientKey: '',
    tiktokClientSecret: '',
    autoPinCommentProduct: true,
  });
  const configDirty = useRef(false);
  const setCfg: typeof setCfgState = (next) => { configDirty.current = true; setCfgState(next); };
  const [stylePresets, setStylePresets] = useState<StylePreset[]>([
    { id: 'luxury_marble', label: 'Luxury Gold & Marble', emoji: '✨' },
    { id: 'korean_glow', label: 'Korean Glass-Skin Glow', emoji: '🌸' },
    { id: 'flash_offer', label: 'High-Converting Offer Ad', emoji: '🔥' },
    { id: 'minimal_editorial', label: 'Minimalist Editorial', emoji: '🤍' },
    { id: 'festive_glam', label: 'Festive Royal Glam', emoji: '👑' },
  ]);
  const [timesInput, setTimesInput] = useState('10:30, 13:30, 16:30, 19:30, 21:30');
  const [showArchived, setShowArchived] = useState(false);
  const [scheduleInputs, setScheduleInputs] = useState<Record<string, string>>({});
  const [todayUsage, setTodayUsage] = useState({ images: 0, videos: 0, reviews: 0, published: 0, totalGenerated: 0 });
  const [batchJob, setBatchJob] = useState<BatchJob>({
    running: false, done: 0, total: 0, currentLabel: '', startedAt: null, finishedAt: null, lastError: '',
  });
  const [calendar7d, setCalendar7d] = useState<CalendarDay[]>([]);
  const [products, setProducts] = useState<RankedProd[]>([]);
  const [queue, setQueue] = useState<StudioItem[]>([]);

  // Studio workbench controls
  const [selectedProdId, setSelectedProdId] = useState('');
  const [selectedStyleId, setSelectedStyleId] = useState('luxury_marble');
  const [studioProdSearch, setStudioProdSearch] = useState('');
  const [feedFilter, setFeedFilter] = useState<'all' | 'draft' | 'published' | 'video' | 'combo_poster'>('all');
  const [editingCaptions, setEditingCaptions] = useState<Record<string, string>>({});
  const [lightboxItem, setLightboxItem] = useState<StudioItem | null>(null);

  // Combo studio state
  const [comboProdA, setComboProdA] = useState('');
  const [comboProdB, setComboProdB] = useState('');
  const [comboOfferNote, setComboOfferNote] = useState('');
  const [comboStyleId, setComboStyleId] = useState('luxury_marble');
  const [comboSearch, setComboSearch] = useState('');

  // Products demand tab controls
  const [prodSearch, setProdSearch] = useState('');
  const [prodFilter, setProdFilter] = useState<'all' | 'eligible' | 'priority' | 'excluded'>('all');

  // Review screenshot upload
  const [ssProductId, setSsProductId] = useState('');
  const [ssUploading, setSsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const showToast = (type: 'ok' | 'err', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => setToast(null), 5000);
  };

  const loadOverview = useCallback(async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const data = await studioFetch('/api/admin/content-studio/overview');
      if (data.storeName) setStoreName(data.storeName);
      if (data.fbPageName) setFbPageName(data.fbPageName);
      setIgUsername(data.igUsername || '');
      setTiktokConnected(Boolean(data.tiktokConnected));
      setTiktokUsername(data.tiktokUsername || '');
      setTiktokRedirectUri(data.tiktokRedirectUri || '');
      setGeminiConnected(Boolean(data.geminiConnected));
      setFbConnected(Boolean(data.fbConnected));
      setIgConnected(Boolean(data.igConnected));
      setDhakaNow(data.dhakaNow || '');
      setReviewsCount(Number(data.reviewsCount || 0));
      if (data.config && !configDirty.current) {
        setCfgState(data.config);
        setTimesInput((data.config.scheduleTimesDhaka || []).join(', '));
        if (!silent && data.config.defaultStylePreset) {
          setSelectedStyleId(data.config.defaultStylePreset);
          setComboStyleId(data.config.defaultStylePreset);
        }
      }
      if (Array.isArray(data.stylePresets) && data.stylePresets.length > 0) {
        setStylePresets(data.stylePresets);
      }
      if (data.todayUsage) setTodayUsage(data.todayUsage);
      if (data.batchJob) setBatchJob(data.batchJob);
      if (Array.isArray(data.calendar7d)) setCalendar7d(data.calendar7d);
      const prods: RankedProd[] = Array.isArray(data.products) ? data.products : [];
      setProducts(prods);
      const eligibleProds = prods.filter((p) => !p.excluded);
      if (eligibleProds.length >= 2) {
        setComboProdA((prev) => prev || eligibleProds[0].id);
        setComboProdB((prev) => prev || eligibleProds[1].id);
      } else if (eligibleProds.length === 1) {
        setComboProdA((prev) => prev || eligibleProds[0].id);
      }
      const q: StudioItem[] = Array.isArray(data.queue) ? data.queue : [];
      setQueue(q);
      setEditingCaptions((prev) => {
        const next = { ...prev };
        for (const it of q) {
          if (next[it.id] === undefined) next[it.id] = it.caption || '';
        }
        return next;
      });
    } catch (e: any) {
      if (!silent) showToast('err', e?.message || 'Failed to load Content Studio');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  // Auto-poll live progress whenever a batch generation is running!
  useEffect(() => {
    if (!batchJob.running) return;
    const t = window.setInterval(() => {
      loadOverview(true);
    }, 2500);
    return () => window.clearInterval(t);
  }, [batchJob.running, loadOverview]);

  const saveConfigPatch = async (patch: Partial<StudioConfig> & { clearQuotaError?: boolean }, successText?: string) => {
    try {
      const res = await studioFetch('/api/admin/content-studio/config', {
        method: 'PUT',
        body: JSON.stringify(patch),
      });
      if (res.config) {
        configDirty.current = false;
        setCfgState(res.config);
        setTimesInput((res.config.scheduleTimesDhaka || []).join(', '));
      }
      showToast('ok', successText || L('Settings saved!', 'সেটিংস সেভ হয়েছে!'));
      loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Save failed');
    }
  };

  const handleConnectTikTok = async () => {
    try {
      await studioFetch('/api/admin/content-studio/config', {
        method: 'PUT',
        body: JSON.stringify({
          tiktokClientKey: cfg.tiktokClientKey || '',
          tiktokClientSecret: cfg.tiktokClientSecret || '',
          tiktokPostMode: cfg.tiktokPostMode || 'inbox_draft',
        }),
      });
      const res = await studioFetch('/api/admin/content-studio/tiktok/auth-url');
      if (res.url) {
        window.open(res.url, '_blank', 'noopener,noreferrer');
        showToast('ok', L('🎵 TikTok login opened — approve to finish connecting!', '🎵 TikTok লগইন ওপেন হয়েছে — অ্যাপ্রুভ করলেই কানেক্ট হয়ে যাবে!'));
      }
    } catch (e: any) {
      showToast('err', e?.message || 'TikTok auth error');
    }
  };

  const handleDisconnectTikTok = async () => {
    try {
      await studioFetch('/api/admin/content-studio/tiktok/disconnect', { method: 'POST' });
      showToast('ok', L('TikTok disconnected', 'TikTok ডিসকানেক্ট করা হয়েছে'));
      loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Disconnect failed');
    }
  };

  const handleGenerate = async (
    type: 'poster' | 'combo_poster' | 'video' | 'review_card',
    opts: { productId?: string; productIds?: string[]; comboOfferNote?: string; stylePresetId?: string; scheduledFor?: string } = {}
  ) => {
    const labelMap = {
      poster: L('Crafting luxury 4K studio poster… (~8–15s)', 'লাক্সারি প্রো পোস্টার তৈরি হচ্ছে… (~৮–১৫ সেকেন্ড)'),
      combo_poster: L('Designing 2-Product Duo Combo Poster… (~10–18s)', '২-প্রোডাক্ট কম্বো পোস্টার তৈরি হচ্ছে… (~১০–১৮ সেকেন্ড)'),
      video: L('Rendering commercial AI Video Reel… (~30–60s)', 'AI কমার্শিয়াল ভিডিও রিল তৈরি হচ্ছে… (~৩০–৬০ সেকেন্ড)'),
      review_card: L('Designing 5★ Customer Social-Proof Card… (~10s)', '৫★ রিভিউ সোশ্যাল-প্রুফ পোস্টার তৈরি হচ্ছে… (~১০ সেকেন্ড)'),
    };
    setBusyMsg(labelMap[type]);
    try {
      const out = await studioFetch('/api/admin/content-studio/generate', {
        method: 'POST',
        body: JSON.stringify({
          type,
          productId: opts.productId ?? selectedProdId,
          productIds: opts.productIds || [],
          comboOfferNote: opts.comboOfferNote || '',
          stylePresetId: opts.stylePresetId || selectedStyleId,
          scheduledFor: opts.scheduledFor || '',
        }),
      });
      if (out?.item?.id) {
        setEditingCaptions((prev) => ({ ...prev, [out.item.id]: out.item.caption || '' }));
      }
      showToast('ok', L('✨ Studio content generated & ready to preview!', '✨ নতুন প্রিমিয়াম কনটেন্ট তৈরি হয়েছে! নিচে প্রিভিউ দেখুন।'));
      setTab('studio');
      await loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Generation failed');
    } finally {
      setBusyMsg('');
    }
  };

  const handleGenerateBatch = async () => {
    try {
      const res = await studioFetch('/api/admin/content-studio/generate-batch', {
        method: 'POST',
        body: JSON.stringify({ count: cfg.dailyPostsTarget }),
      });
      if (res.batchJob) setBatchJob(res.batchJob);
      showToast('ok', L(`⚡ Started generating today's ${cfg.dailyPostsTarget}-post batch!`, `⚡ আজকের ${cfg.dailyPostsTarget}টি পোস্টের ফুল ব্যাচ তৈরি শুরু হয়েছে!`));
    } catch (e: any) {
      showToast('err', e?.message || 'Batch start failed');
    }
  };

  const handleRegenerateImage = async (item: StudioItem) => {
    setItemBusy((p) => ({ ...p, [item.id]: 'img' }));
    try {
      await studioFetch(`/api/admin/content-studio/queue/${item.id}/regenerate-image`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      showToast('ok', L('🔄 Fresh studio visual generated!', '🔄 নতুন স্টাইলে ছবি রিজেনারেট হয়েছে!'));
      await loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Regenerate failed');
    } finally {
      setItemBusy((p) => { const n = { ...p }; delete n[item.id]; return n; });
    }
  };

  const handleRewriteCaption = async (item: StudioItem) => {
    setItemBusy((p) => ({ ...p, [item.id]: 'cap' }));
    try {
      const out = await studioFetch(`/api/admin/content-studio/queue/${item.id}/rewrite-caption`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      if (out?.item?.caption !== undefined) {
        setEditingCaptions((prev) => ({ ...prev, [item.id]: out.item.caption }));
      }
      showToast('ok', L('✍️ Fresh Bengali caption written!', '✍️ নতুন আকর্ষণীয় বাংলা ক্যাপশন লেখা হয়েছে!'));
      await loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Caption rewrite failed');
    } finally {
      setItemBusy((p) => { const n = { ...p }; delete n[item.id]; return n; });
    }
  };

  const handleSyncMetrics = async (item: StudioItem) => {
    setItemBusy((p) => ({ ...p, [item.id]: 'sync' }));
    try {
      await studioFetch(`/api/admin/content-studio/queue/${item.id}/sync-metrics`, { method: 'POST' });
      showToast('ok', L('📊 Live Facebook engagement synced!', '📊 ফেসবুক পোস্টের লাইক/কমেন্ট সিঙ্ক হয়েছে!'));
      await loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Sync metrics failed');
    } finally {
      setItemBusy((p) => { const n = { ...p }; delete n[item.id]; return n; });
    }
  };

  const toggleArchived = async () => {
    const next = !showArchived;
    try {
      const data = await studioFetch(`/api/admin/content-studio/queue?archived=${next ? 1 : 0}`);
      setQueue(Array.isArray(data.items) ? data.items : []);
      setShowArchived(next);
    } catch (e: any) { showToast('err', e?.message || 'Queue load failed'); }
  };
  const archiveItem = async (id: string, archived: boolean) => {
    try {
      await studioFetch(`/api/admin/content-studio/queue/${id}/archive`, { method: 'POST', body: JSON.stringify({ archived }) });
      await toggleArchived();
      showToast('ok', archived ? L('Moved to archive', 'আর্কাইভে সরানো হয়েছে') : L('Restored from archive', 'আর্কাইভ থেকে ফিরেছে'));
    } catch (e: any) { showToast('err', e?.message || 'Archive update failed'); }
  };
  const handleSchedule = async (id: string) => {
    try {
      await studioFetch(`/api/admin/content-studio/queue/${id}/schedule`, { method: 'POST', body: JSON.stringify({ scheduledFor: scheduleInputs[id] }) });
      showToast('ok', L('Publication scheduled', 'প্রকাশের সময় নির্ধারণ হয়েছে'));
      await loadOverview(true);
    } catch (e: any) { showToast('err', e?.message || 'Schedule failed'); }
  };

  const handleUnschedule = async (id: string) => {
    try {
      await studioFetch(`/api/admin/content-studio/queue/${id}/unschedule`, { method: 'POST' });
      showToast('ok', L('Schedule cancelled', 'নির্ধারিত প্রকাশ বাতিল হয়েছে'));
      await loadOverview(true);
    } catch (e: any) { showToast('err', e?.message || 'Cancel failed'); }
  };
  const handlePublish = async (id: string) => {
    setItemBusy((p) => ({ ...p, [id]: 'pub' }));
    try {
      const caption = editingCaptions[id];
      if (caption !== undefined) {
        await studioFetch(`/api/admin/content-studio/queue/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ caption }),
        });
      }
      const out = await studioFetch(`/api/admin/content-studio/queue/${id}/publish`, { method: 'POST' });
      if (out.ok && out.item?.status === 'published') {
        showToast('ok', L('Published to all selected channels', 'নির্বাচিত সব চ্যানেলে প্রকাশ হয়েছে'));
      } else {
        showToast('err', (out.errors || []).join(' | ') || (out.item?.status === 'partial' ? 'কিছু চ্যানেলে প্রকাশ হয়েছে, বাকিগুলো পুনরায় চেষ্টা করুন' : 'Publish failed'));
      }
      await loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Publish error');
    } finally {
      setItemBusy((p) => { const n = { ...p }; delete n[id]; return n; });
    }
  };

  const handleSaveCaption = async (id: string) => {
    try {
      await studioFetch(`/api/admin/content-studio/queue/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ caption: editingCaptions[id] || '' }),
      });
      showToast('ok', L('Caption saved', 'ক্যাপশন সেভ হয়েছে'));
      await loadOverview(true);
    } catch (e: any) {
      showToast('err', e?.message || 'Save failed');
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await studioFetch(`/api/admin/content-studio/queue/${id}`, { method: 'DELETE' });
      setQueue((prev) => prev.filter((x) => x.id !== id));
      showToast('ok', L('Removed from studio queue', 'কিউ থেকে মুছে ফেলা হয়েছে'));
    } catch (e: any) {
      showToast('err', e?.message || 'Delete failed');
    }
  };

  const handleUploadScreenshot = (file: File) => {
    if (!file) return;
    if (file.size > 7_500_000) {
      showToast('err', L('Max image size is 7.5MB', 'সর্বোচ্চ ৭.৫ এমবি ছবি আপলোড করা যাবে'));
      return;
    }
    setSsUploading(true);
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const out = await studioFetch('/api/admin/content-studio/upload-review-screenshot', {
          method: 'POST',
          body: JSON.stringify({ imageDataUrl: String(reader.result || ''), productId: ssProductId }),
        });
        if (out?.item?.id) {
          setEditingCaptions((prev) => ({ ...prev, [out.item.id]: out.item.caption || '' }));
        }
        showToast('ok', L('⭐ Screenshot uploaded & AI Bengali caption ready!', '⭐ রিভিউ স্ক্রিনশট আপলোড হয়েছে ও বাংলা ক্যাপশন তৈরি!'));
        await loadOverview(true);
      } catch (e: any) {
        showToast('err', e?.message || 'Upload failed');
      } finally {
        setSsUploading(false);
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    };
    reader.readAsDataURL(file);
  };

  const toggleExcluded = (pid: string) => {
    const cur = new Set(cfg.excludedProductIds || []);
    if (cur.has(pid)) cur.delete(pid);
    else cur.add(pid);
    saveConfigPatch({ excludedProductIds: Array.from(cur) }, L('Product exclusion updated', 'প্রোডাক্ট বাদ/যুক্ত আপডেট হয়েছে'));
  };

  const togglePriorityVideo = (pid: string) => {
    const cur = new Set(cfg.priorityVideoProductIds || []);
    if (cur.has(pid)) cur.delete(pid);
    else cur.add(pid);
    saveConfigPatch({ priorityVideoProductIds: Array.from(cur) }, L('Video priority updated', 'ভিডিও প্রায়োরিটি আপডেট হয়েছে'));
  };

  const eligibleProducts = products.filter((p) => !p.excluded);
  const studioStripProducts = eligibleProducts.filter(
    (p) => !studioProdSearch.trim() || p.name.toLowerCase().includes(studioProdSearch.toLowerCase())
  );
  const filteredQueue = queue.filter((it) => {
    if (feedFilter === 'all') return true;
    if (feedFilter === 'draft') return it.status === 'draft' || it.status === 'failed';
    if (feedFilter === 'published') return it.status === 'published';
    if (feedFilter === 'video') return it.type === 'video';
    if (feedFilter === 'combo_poster') return it.type === 'combo_poster';
    return true;
  });
  const filteredDemandProducts = products.filter((p) => {
    const matchesSearch = !prodSearch.trim()
      || p.name.toLowerCase().includes(prodSearch.toLowerCase())
      || p.category.toLowerCase().includes(prodSearch.toLowerCase());
    if (!matchesSearch) return false;
    if (prodFilter === 'eligible') return !p.excluded;
    if (prodFilter === 'priority') return p.priorityVideo;
    if (prodFilter === 'excluded') return p.excluded;
    return true;
  });

  const todayCalendar = calendar7d.find((d) => d.isToday) || calendar7d[0];
  const draftCount = queue.filter((i) => i.status === 'draft').length;
  const totalLeads = queue.reduce((acc, it) => acc + (it.commentLeads?.privateDms || 0) + (it.commentLeads?.phoneLeads || 0), 0);
  const quotaPct = Math.min(100, Math.round((todayUsage.totalGenerated / Math.max(1, cfg.dailyQuotaCap)) * 100));

  const prodObjA = products.find((p) => p.id === comboProdA) || eligibleProducts[0] || null;
  const prodObjB = products.find((p) => p.id === comboProdB) || eligibleProducts[1] || eligibleProducts[0] || null;
  const comboFilteredProds = eligibleProducts.filter(
    (p) => !comboSearch.trim() || p.name.toLowerCase().includes(comboSearch.toLowerCase())
  );

  // Styling tokens — Luxury Obsidian + Champagne Gold + Electric Violet
  const surfaceGlass: React.CSSProperties = {
    background: 'linear-gradient(180deg, rgba(18, 21, 35, 0.92) 0%, rgba(12, 14, 24, 0.96) 100%)',
    border: '1px solid rgba(255, 255, 255, 0.08)',
    borderRadius: 16,
    boxShadow: '0 10px 34px rgba(0, 0, 0, 0.35)',
  };

  const inputLuxury: React.CSSProperties = {
    background: 'rgba(8, 10, 18, 0.85)',
    border: '1px solid rgba(255, 255, 255, 0.12)',
    borderRadius: 10,
    color: '#f8fafc',
    padding: '9px 12px',
    fontSize: 13,
    outline: 'none',
    width: '100%',
  };

  return (
    <div style={{ padding: '20px 24px 56px', maxWidth: 1420, margin: '0 auto', color: '#f1f5f9', fontFamily: 'inherit' }}>
      {/* Keyframes for live pulse & shimmer */}
      <style>{`
        @keyframes csPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: 0.45; transform: scale(0.92); } }
        @keyframes csShimmer { 0% { background-position: -200% 0; } 100% { background-position: 200% 0; } }
        .cs-card-hover { transition: transform 0.2s ease, border-color 0.2s ease, box-shadow 0.2s ease; }
        .cs-card-hover:hover { transform: translateY(-2px); border-color: rgba(245, 215, 142, 0.35) !important; box-shadow: 0 14px 36px rgba(0,0,0,0.45) !important; }
        .cs-scroll::-webkit-scrollbar { height: 6px; width: 6px; }
        .cs-scroll::-webkit-scrollbar-track { background: rgba(255,255,255,0.03); border-radius: 99px; }
        .cs-scroll::-webkit-scrollbar-thumb { background: rgba(245,215,142,0.28); border-radius: 99px; }
      `}</style>

      {/* =====================================================================
          HERO CREATIVE STUDIO BANNER
         ===================================================================== */}
      <div style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 20,
        padding: '22px 26px',
        marginBottom: 18,
        background: 'radial-gradient(circle at 12% 0%, rgba(245, 215, 142, 0.16) 0%, transparent 45%), radial-gradient(circle at 88% 10%, rgba(168, 85, 247, 0.18) 0%, transparent 48%), linear-gradient(135deg, #101220 0%, #0a0c16 100%)',
        border: '1px solid rgba(245, 215, 142, 0.22)',
        boxShadow: '0 18px 48px rgba(0, 0, 0, 0.45)',
      }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 18 }}>
          <div style={{ maxWidth: 740 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={{
                padding: '3px 10px', borderRadius: 99, fontSize: 10, fontWeight: 800, letterSpacing: '0.09em',
                background: 'linear-gradient(90deg, rgba(245,215,142,0.2), rgba(168,85,247,0.2))',
                border: '1px solid rgba(245,215,142,0.38)', color: '#f5d78e', textTransform: 'uppercase',
              }}>
                ✦ SAIKA CREATIVE ENGINE · 4K STUDIO
              </span>
              {dhakaNow && (
                <span style={{ fontSize: 11, color: '#94a3b8', background: 'rgba(255,255,255,0.04)', padding: '3px 9px', borderRadius: 99, border: '1px solid rgba(255,255,255,0.07)' }}>
                  🕐 Dhaka {dhakaNow}
                </span>
              )}
            </div>
            <h1 style={{
              margin: 0, fontSize: 26, fontWeight: 900, letterSpacing: '-0.02em',
              background: 'linear-gradient(90deg, #ffffff 0%, #f5d78e 55%, #e879f9 100%)',
              WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent',
            }}>
              {L('AI Content Studio & Social Autopilot', 'AI কনটেন্ট স্টুডিও ও অটো-পাবলিশার')}
            </h1>
            <p style={{ margin: '6px 0 0', fontSize: 13, color: '#a5b4cf', lineHeight: 1.55 }}>
              {L(
                `Transform ${storeName}'s real product catalog into luxury studio posters, 2-product combo ads, commercial video reels & 5★ review cards — auto-scheduled for Facebook & Instagram.`,
                `${storeName}-এর আসল প্রোডাক্ট থেকে প্রিমিয়াম স্টুডিও পোস্টার, ২-প্রোডাক্ট কম্বো অ্যাড, কমার্শিয়াল ভিডিও রিল ও ৫★ রিভিউ পোস্ট তৈরি ও অটো-আপলোড করুন।`
              )}
            </p>
          </div>

          {/* Right Action Cluster + Live Status Pills */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <span style={{
                padding: '5px 11px', borderRadius: 99, fontSize: 11, fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 6,
                background: cfg.visualEngine !== 'gemini_ai' ? 'rgba(16,185,129,0.14)' : 'rgba(168,85,247,0.16)',
                border: `1px solid ${cfg.visualEngine !== 'gemini_ai' ? 'rgba(16,185,129,0.4)' : 'rgba(168,85,247,0.45)'}`,
                color: cfg.visualEngine !== 'gemini_ai' ? '#34d399' : '#e9d5ff',
              }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: cfg.visualEngine !== 'gemini_ai' ? '#10b981' : '#a855f7', animation: 'csPulse 2s infinite' }} />
                {cfg.visualEngine !== 'gemini_ai'
                  ? L('৳0 Free Luxury Studio', '৳০ ফ্রি লাক্সারি স্টুডিও')
                  : (geminiConnected ? 'Paid Gemini AI' : 'Gemini Key Needed')}
              </span>

              <span style={{
                padding: '5px 11px', borderRadius: 99, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6,
                background: fbConnected ? 'rgba(59,130,246,0.14)' : 'rgba(239,68,68,0.12)',
                border: `1px solid ${fbConnected ? 'rgba(59,130,246,0.38)' : 'rgba(239,68,68,0.35)'}`,
                color: fbConnected ? '#60a5fa' : '#f87171',
              }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: fbConnected ? '#3b82f6' : '#ef4444' }} />
                {fbConnected ? `FB: ${fbPageName}` : L('FB Not Connected', 'FB কানেক্ট নেই')}
              </span>

              {igConnected && (
                <span style={{
                  padding: '5px 11px', borderRadius: 99, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: 'rgba(236,72,153,0.14)', border: '1px solid rgba(236,72,153,0.38)', color: '#f472b6',
                }}>
                  📸 {igUsername ? `@${igUsername}` : 'Instagram Live'}
                </span>
              )}

              {tiktokConnected && (
                <span style={{
                  padding: '5px 11px', borderRadius: 99, fontSize: 11, fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 6,
                  background: 'rgba(0,242,234,0.12)', border: '1px solid rgba(0,242,234,0.4)', color: '#2dd4bf',
                }}>
                  🎵 {tiktokUsername ? `@${tiktokUsername}` : 'TikTok Live'}
                </span>
              )}

              <button
                onClick={() => saveConfigPatch({ enabled: !cfg.enabled }, cfg.enabled ? L('Auto-Schedule paused', 'অটো-সিডিউল পজ করা হয়েছে') : L('⚡ Auto-Schedule activated!', '⚡ অটো-সিডিউল চালু হয়েছে!'))}
                style={{
                  padding: '5px 12px', borderRadius: 99, fontSize: 11, fontWeight: 800, cursor: 'pointer',
                  background: cfg.enabled ? 'rgba(16,185,129,0.18)' : 'rgba(255,255,255,0.06)',
                  border: `1px solid ${cfg.enabled ? 'rgba(16,185,129,0.48)' : 'rgba(255,255,255,0.16)'}`,
                  color: cfg.enabled ? '#34d399' : '#cbd5e1',
                }}
              >
                {cfg.enabled ? `⚡ ${L('Auto-Schedule ON', 'অটো-সিডিউল চালু')}` : `⏸ ${L('Enable Auto-Schedule', 'অটো-সিডিউল চালু করুন')}`}
              </button>
            </div>

            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                disabled={batchJob.running || Boolean(busyMsg)}
                onClick={handleGenerateBatch}
                style={{
                  padding: '10px 18px', borderRadius: 12, fontSize: 13, fontWeight: 800, cursor: batchJob.running ? 'wait' : 'pointer',
                  background: 'linear-gradient(135deg, #f5d78e 0%, #d4a442 50%, #c084fc 100%)',
                  color: '#09090f', border: 'none',
                  boxShadow: '0 8px 24px rgba(212, 164, 66, 0.35)',
                  opacity: batchJob.running || busyMsg ? 0.65 : 1,
                }}
              >
                {batchJob.running
                  ? `⏳ ${L('Generating Batch', 'ব্যাচ তৈরি হচ্ছে')} (${batchJob.done}/${batchJob.total})…`
                  : `⚡ ${L(`Generate Today's Full Batch (${cfg.dailyPostsTarget})`, `আজকের ফুল ব্যাচ তৈরি (${cfg.dailyPostsTarget}টি পোস্ট)`)}`}
              </button>
            </div>
          </div>
        </div>

        {/* Today's Visual Slot Timeline Bar */}
        {todayCalendar && todayCalendar.slots.length > 0 && (
          <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid rgba(255,255,255,0.07)' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.05em', textTransform: 'uppercase' }}>
                📅 {L("Today's Dhaka Posting Timeline", 'আজকের অটো-পোস্ট টাইমলাইন (ঢাকা সময়)')}
              </span>
              <span style={{ fontSize: 11, color: '#64748b' }}>
                {L(`${todayUsage.published} Published · ${draftCount} Ready in Draft`, `${todayUsage.published}টি পাবলিশড · ${draftCount}টি ড্রাফট রেডি`)}
              </span>
            </div>
            <div className="cs-scroll" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
              {todayCalendar.slots.map((sl, i) => {
                const isDone = sl.status === 'published';
                const isDraft = sl.status === 'draft';
                const typeIcon = sl.slotType === 'video' ? '🎬' : sl.slotType === 'review_card' ? '⭐' : '🖼️';
                return (
                  <div
                    key={`${sl.time}-${i}`}
                    style={{
                      flex: '0 0 auto',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      padding: '6px 12px',
                      borderRadius: 11,
                      background: isDone ? 'rgba(16,185,129,0.12)' : isDraft ? 'rgba(245,215,142,0.12)' : 'rgba(255,255,255,0.04)',
                      border: `1px solid ${isDone ? 'rgba(16,185,129,0.38)' : isDraft ? 'rgba(245,215,142,0.35)' : 'rgba(255,255,255,0.08)'}`,
                    }}
                  >
                    <span style={{ fontSize: 12, fontWeight: 800, color: isDone ? '#34d399' : isDraft ? '#f5d78e' : '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                      {sl.time}
                    </span>
                    <span style={{ fontSize: 12 }}>{typeIcon}</span>
                    <span style={{ fontSize: 11, color: '#cbd5e1', maxWidth: 125, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {sl.plannedProductName}
                    </span>
                    <span style={{
                      fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 99, textTransform: 'uppercase',
                      background: isDone ? 'rgba(16,185,129,0.22)' : isDraft ? 'rgba(245,215,142,0.22)' : 'rgba(255,255,255,0.07)',
                      color: isDone ? '#34d399' : isDraft ? '#f5d78e' : '#94a3b8',
                    }}>
                      {isDone ? 'LIVE' : isDraft ? 'READY' : 'PLAN'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Live Batch Progress Bar */}
      {batchJob.running && (
        <div style={{
          ...surfaceGlass,
          padding: '14px 18px',
          marginBottom: 16,
          borderColor: 'rgba(245, 215, 142, 0.4)',
          background: 'linear-gradient(90deg, rgba(245,215,142,0.10) 0%, rgba(168,85,247,0.12) 100%)',
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: 13, fontWeight: 800, color: '#f5d78e' }}>
              ⚡ {batchJob.currentLabel || L('Generating studio batch…', 'স্টুডিও ব্যাচ তৈরি হচ্ছে…')}
            </span>
            <span style={{ fontSize: 12, fontWeight: 800, color: '#e2e8f0', fontVariantNumeric: 'tabular-nums' }}>
              {batchJob.done} / {batchJob.total}
            </span>
          </div>
          <div style={{ height: 7, borderRadius: 99, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
            <div style={{
              height: '100%',
              width: `${Math.max(8, Math.round((batchJob.done / Math.max(1, batchJob.total)) * 100))}%`,
              borderRadius: 99,
              background: 'linear-gradient(90deg, #f5d78e, #c084fc, #f5d78e)',
              backgroundSize: '200% 100%',
              animation: 'csShimmer 1.8s linear infinite',
              transition: 'width 0.4s ease',
            }} />
          </div>
        </div>
      )}

      {/* Alerts: Quota Safety / Busy / Toast */}
      {cfg.lastQuotaError && (
        <div style={{
          background: 'rgba(239,68,68,0.10)', border: '1px solid rgba(239,68,68,0.4)', borderRadius: 14,
          padding: '12px 16px', marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap',
        }}>
          <div style={{ fontSize: 12.5, color: '#fca5a5' }}>
            ⚠️ <strong>{L('API Quota Shield Auto-Paused:', 'API কোটা নিরাপত্তার জন্য অটো-পজ হয়েছে:')}</strong> {cfg.lastQuotaError}
          </div>
          <button
            onClick={() => saveConfigPatch({ clearQuotaError: true }, L('Quota alert cleared', 'অ্যালার্ট ক্লিয়ার হয়েছে'))}
            style={{ padding: '6px 12px', borderRadius: 8, background: 'rgba(239,68,68,0.2)', border: '1px solid rgba(239,68,68,0.45)', color: '#fecaca', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
          >
            {L('Clear Alert', 'ক্লিয়ার করুন')}
          </button>
        </div>
      )}

      {toast && (
        <div style={{
          padding: '11px 16px', borderRadius: 12, marginBottom: 14, fontSize: 13, fontWeight: 700,
          background: toast.type === 'ok' ? 'rgba(16,185,129,0.14)' : 'rgba(239,68,68,0.14)',
          border: `1px solid ${toast.type === 'ok' ? 'rgba(16,185,129,0.42)' : 'rgba(239,68,68,0.42)'}`,
          color: toast.type === 'ok' ? '#6ee7b7' : '#fca5a5',
        }}>
          {toast.text}
        </div>
      )}

      {busyMsg && (
        <div style={{
          padding: '13px 18px', borderRadius: 14, marginBottom: 14, fontSize: 13, fontWeight: 700,
          background: 'linear-gradient(90deg, rgba(168,85,247,0.18) 0%, rgba(245,215,142,0.15) 100%)',
          border: '1px solid rgba(192,132,252,0.45)', color: '#f3e8ff',
          display: 'flex', alignItems: 'center', gap: 10,
        }}>
          <span style={{ animation: 'csPulse 1s infinite' }}>✨</span> {busyMsg}
        </div>
      )}

      {/* =====================================================================
          5 LUXURY KPI GLASS CARDS
         ===================================================================== */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: 12, marginBottom: 18 }}>
        {[
          {
            label: L('Today Quota Used', 'আজকের API কোটা'),
            value: `${todayUsage.totalGenerated} / ${cfg.dailyQuotaCap}`,
            sub: `${todayUsage.images} Img · ${todayUsage.videos} Vid · ${todayUsage.reviews} Rev`,
            accent: '#f5d78e',
            barPct: quotaPct,
          },
          {
            label: L('Published Today', 'আজ পাবলিশ হয়েছে'),
            value: String(todayUsage.published),
            sub: L(`Target: ${cfg.dailyPostsTarget} posts/day`, `টার্গেট: দিনে ${cfg.dailyPostsTarget}টি পোস্ট`),
            accent: '#34d399',
          },
          {
            label: L('Active Catalog Pool', 'পোস্টযোগ্য প্রোডাক্ট'),
            value: `${eligibleProducts.length} / ${products.length}`,
            sub: L(`${cfg.excludedProductIds.length} excluded · ${reviewsCount} 5★ reviews`, `${cfg.excludedProductIds.length}টি বাদ · ${reviewsCount}টি ৫★ রিভিউ`),
            accent: '#60a5fa',
          },
          {
            label: L('Ready in Draft Queue', 'প্রিভিউ ড্রাফট রেডি'),
            value: String(draftCount),
            sub: cfg.publishMode === 'autopilot' ? L('Mode: Full Autopilot', 'মোড: ফুল অটোপাইলট') : L('Mode: Admin Review', 'মোড: অ্যাডমিন অ্যাপ্রুভ'),
            accent: '#c084fc',
          },
          {
            label: L('Comment-to-DM Leads', 'কমেন্ট → ইনবক্স লিড'),
            value: String(totalLeads),
            sub: L('Auto-pinned to Comment AI', 'Comment AI-তে অটো-পিন যুক্ত'),
            accent: '#f472b6',
          },
        ].map((k, idx) => (
          <div key={idx} style={{
            ...surfaceGlass,
            padding: '15px 17px',
            borderTop: `2px solid ${k.accent}`,
          }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', letterSpacing: '0.03em' }}>{k.label}</div>
            <div style={{ fontSize: 24, fontWeight: 900, color: k.accent, marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{k.value}</div>
            <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{k.sub}</div>
            {typeof k.barPct === 'number' && (
              <div style={{ marginTop: 8, height: 4, borderRadius: 99, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                <div style={{ width: `${k.barPct}%`, height: '100%', background: k.barPct > 85 ? '#f87171' : '#f5d78e', borderRadius: 99 }} />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* =====================================================================
          SEGMENTED LUXURY NAVIGATION BAR
         ===================================================================== */}
      <div style={{
        display: 'flex', gap: 6, flexWrap: 'wrap', padding: 6, borderRadius: 14,
        background: 'rgba(13, 16, 28, 0.9)', border: '1px solid rgba(255,255,255,0.08)',
        marginBottom: 20, width: 'fit-content', maxWidth: '100%',
      }}>
        {([
          ['studio', `✨ ${L('Studio & Mockup Feed', 'স্টুডিও ও প্রিভিউ ফিড')}`, queue.length],
          ['combo', `🔥 ${L('2-Product Combo Studio', 'কম্বো পোস্টার স্টুডিও')}`, null],
          ['calendar', `📅 ${L('7-Day Calendar', '৭-দিনের ক্যালেন্ডার')}`, null],
          ['products', `📦 ${L('Demand & Exclude', 'চাহিদা ও বাদ দিন')}`, products.length],
          ['settings', `⚙️ ${L('Schedule & Branding', 'সিডিউল ও ব্র্যান্ডিং')}`, null],
        ] as const).map(([key, label, count]) => {
          const active = tab === key;
          return (
            <button
              key={key}
              onClick={() => setTab(key)}
              style={{
                padding: '9px 15px',
                borderRadius: 10,
                fontSize: 12.5,
                fontWeight: 800,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                transition: 'all 0.18s ease',
                background: active ? 'linear-gradient(135deg, rgba(245,215,142,0.22), rgba(168,85,247,0.22))' : 'transparent',
                color: active ? '#f5d78e' : '#94a3b8',
                border: active ? '1px solid rgba(245,215,142,0.45)' : '1px solid transparent',
              }}
            >
              {label}
              {count !== null && (
                <span style={{
                  fontSize: 10, padding: '1px 7px', borderRadius: 99,
                  background: active ? 'rgba(245,215,142,0.2)' : 'rgba(255,255,255,0.06)',
                  color: active ? '#fef08a' : '#cbd5e1',
                }}>
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* =====================================================================
          TAB 1: STUDIO WORKBENCH & AUTHENTIC FACEBOOK/IG MOCKUP FEED
         ===================================================================== */}
      {tab === 'studio' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Creative Workbench Split */}
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.85fr) minmax(290px, 1fr)', gap: 16 }}>
            {/* Left: Visual Product Strip + Style Presets + Generate Triggers */}
            <div style={{ ...surfaceGlass, padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>
                    🎨 {L('1. Choose Product & Visual Aesthetic', '১. প্রোডাক্ট ও স্টুডিও ডিজাইন স্টাইল বেছে নিন')}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#94a3b8', marginTop: 2 }}>
                    {L('Uses your real product packaging photo so 100% authentic details stay intact.', 'আপনার আসল প্রোডাক্টের ছবি রেফারেন্স নিয়ে ১০০% অরিজিনাল প্রিমিয়াম ডিজাইন তৈরি হয়।')}
                  </div>
                </div>
                <input
                  value={studioProdSearch}
                  onChange={(e) => setStudioProdSearch(e.target.value)}
                  placeholder={L('🔍 Search product…', '🔍 প্রোডাক্ট খুঁজুন…')}
                  style={{ ...inputLuxury, width: 190, padding: '6px 11px', fontSize: 12 }}
                />
              </div>

              {/* Visual Thumbnail Product Strip */}
              <div className="cs-scroll" style={{ display: 'flex', gap: 10, overflowX: 'auto', paddingBottom: 10, marginBottom: 16 }}>
                {/* Smart Auto-Pick Card */}
                <button
                  type="button"
                  onClick={() => setSelectedProdId('')}
                  style={{
                    flex: '0 0 128px', padding: 10, borderRadius: 13, cursor: 'pointer', textAlign: 'left',
                    background: selectedProdId === '' ? 'linear-gradient(135deg, rgba(245,215,142,0.20), rgba(168,85,247,0.18))' : 'rgba(255,255,255,0.03)',
                    border: selectedProdId === '' ? '1.5px solid #f5d78e' : '1px solid rgba(255,255,255,0.08)',
                    display: 'flex', flexDirection: 'column', justifyContent: 'space-between', minHeight: 116,
                  }}
                >
                  <div style={{
                    width: 44, height: 44, borderRadius: 11, display: 'grid', placeItems: 'center', fontSize: 20,
                    background: 'rgba(245,215,142,0.16)', border: '1px solid rgba(245,215,142,0.35)',
                  }}>✨</div>
                  <div>
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#f5d78e' }}>{L('Smart Auto-Pick', 'স্মার্ট অটো-পিক')}</div>
                    <div style={{ fontSize: 10.5, color: '#94a3b8', marginTop: 2 }}>{L('Highest demand / least posted', 'চাহিদা অনুযায়ী সেরাটা')}</div>
                  </div>
                </button>

                {studioStripProducts.slice(0, 30).map((p) => {
                  const sel = selectedProdId === p.id;
                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => setSelectedProdId(p.id)}
                      style={{
                        flex: '0 0 132px', padding: 8, borderRadius: 13, cursor: 'pointer', textAlign: 'left',
                        background: sel ? 'rgba(245,215,142,0.14)' : 'rgba(255,255,255,0.03)',
                        border: sel ? '1.5px solid #f5d78e' : '1px solid rgba(255,255,255,0.08)',
                        display: 'flex', flexDirection: 'column', gap: 6,
                      }}
                    >
                      <div style={{ position: 'relative', width: '100%', height: 64, borderRadius: 9, overflow: 'hidden', background: '#090b12' }}>
                        {p.image ? (
                          <img src={p.image} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center', fontSize: 18 }}>📦</div>
                        )}
                        {p.priorityVideo && (
                          <span style={{ position: 'absolute', top: 4, right: 4, fontSize: 9, fontWeight: 800, background: 'rgba(168,85,247,0.9)', color: '#fff', padding: '1px 5px', borderRadius: 6 }}>
                            ★ HOT
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#f1f5f9', lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 10.5 }}>
                        <span style={{ color: '#f5d78e', fontWeight: 800 }}>৳{p.price}</span>
                        <span style={{ color: '#64748b' }}>🔥{p.demandScore}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 5 Visual Style Preset Cards */}
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#94a3b8', letterSpacing: '0.04em', textTransform: 'uppercase', marginBottom: 8 }}>
                {L('2. Studio Visual Theme', '২. স্টুডিও ভিজুয়াল থিম')}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8, marginBottom: 16 }}>
                {stylePresets.map((st) => {
                  const sw = PRESET_SWATCHES[st.id] || PRESET_SWATCHES.luxury_marble;
                  const active = selectedStyleId === st.id;
                  return (
                    <button
                      type="button"
                      key={st.id}
                      onClick={() => setSelectedStyleId(st.id)}
                      style={{
                        padding: '10px 11px', borderRadius: 12, cursor: 'pointer', textAlign: 'left',
                        background: active ? sw.bg : 'rgba(255,255,255,0.03)',
                        border: active ? `1.5px solid ${sw.border}` : '1px solid rgba(255,255,255,0.08)',
                        color: active ? sw.accent : '#cbd5e1',
                        display: 'flex', alignItems: 'center', gap: 8,
                      }}
                    >
                      <span style={{ fontSize: 16 }}>{st.emoji}</span>
                      <span style={{ fontSize: 11.5, fontWeight: 800, lineHeight: 1.2 }}>{st.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Quick Branding Toggles + 3 Primary Generation Buttons */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 14, fontSize: 12, color: '#cbd5e1' }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={cfg.brandWatermarkEnabled}
                    onChange={(e) => saveConfigPatch({ brandWatermarkEnabled: e.target.checked })}
                  />
                  🛡️ {L(`Brand Watermark (${storeName})`, `ব্র্যান্ড ওয়াটারমার্ক (${storeName})`)}
                </label>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={cfg.showPriceBadge}
                    onChange={(e) => saveConfigPatch({ showPriceBadge: e.target.checked })}
                  />
                  🏷️ {L('Gold Price Badge (৳)', 'গোল্ড প্রাইস ব্যাজ (৳)')}
                </label>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
                <button
                  disabled={Boolean(busyMsg)}
                  onClick={() => handleGenerate('poster')}
                  style={{
                    padding: '12px 14px', borderRadius: 12, border: 'none', cursor: busyMsg ? 'wait' : 'pointer',
                    background: 'linear-gradient(135deg, #f5d78e 0%, #c8963e 100%)', color: '#09090f',
                    fontWeight: 900, fontSize: 13, boxShadow: '0 8px 20px rgba(212,164,66,0.28)',
                    opacity: busyMsg ? 0.6 : 1,
                  }}
                >
                  🖼️ {L('Generate Pro Poster', 'প্রো পোস্টার তৈরি')}
                </button>
                <button
                  disabled={Boolean(busyMsg)}
                  onClick={() => handleGenerate('video')}
                  style={{
                    padding: '12px 14px', borderRadius: 12, border: 'none', cursor: busyMsg ? 'wait' : 'pointer',
                    background: 'linear-gradient(135deg, #a855f7 0%, #ec4899 100%)', color: '#fff',
                    fontWeight: 900, fontSize: 13, boxShadow: '0 8px 20px rgba(168,85,247,0.28)',
                    opacity: busyMsg ? 0.6 : 1,
                  }}
                >
                  🎬 {L('Generate AI Video Reel', 'AI ভিডিও রিল তৈরি')}
                </button>
                <button
                  disabled={Boolean(busyMsg)}
                  onClick={() => handleGenerate('review_card')}
                  style={{
                    padding: '12px 14px', borderRadius: 12, border: 'none', cursor: busyMsg ? 'wait' : 'pointer',
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: '#fff',
                    fontWeight: 900, fontSize: 13, boxShadow: '0 8px 20px rgba(16,185,129,0.26)',
                    opacity: busyMsg ? 0.6 : 1,
                  }}
                >
                  ⭐ {L('5★ Review Card', '৫★ রিভিউ পোস্টার')}
                </button>
              </div>
            </div>

            {/* Right: Real Review Screenshot Dropzone */}
            <div style={{ ...surfaceGlass, padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#60a5fa', marginBottom: 4 }}>
                  📸 {L('Best Review Screenshot Studio', 'বেস্ট রিভিউ স্ক্রিনশট পোস্ট')}
                </div>
                <p style={{ fontSize: 12, color: '#94a3b8', margin: '0 0 12px', lineHeight: 1.5 }}>
                  {L(
                    'Upload any real WhatsApp or Messenger customer review screenshot — Saika reads it with Vision AI and crafts a high-trust Bengali testimonial post.',
                    'হোয়াটসঅ্যাপ বা মেসেঞ্জারের যেকোনো আসল কাস্টমার রিভিউ স্ক্রিনশট আপলোড করুন — Saika নিজে পড়ে হাই-ট্রাস্ট বাংলা ক্যাপশন লিখে দেবে।'
                  )}
                </p>

                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: '#94a3b8', marginBottom: 5 }}>
                  {L('Link Product (Auto-Pins Comment AI)', 'প্রোডাক্ট ট্যাগ (Comment AI-তে অটো-পিন)')}
                </label>
                <select
                  value={ssProductId}
                  onChange={(e) => setSsProductId(e.target.value)}
                  style={{ ...inputLuxury, marginBottom: 12 }}
                >
                  <option value="">{L('— Optional Product Tag —', '— প্রোডাক্ট সিলেক্ট করুন (অপশনাল) —')}</option>
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} (৳{p.price})</option>
                  ))}
                </select>
              </div>

              <label style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8,
                padding: '22px 14px', borderRadius: 14, cursor: ssUploading ? 'wait' : 'pointer',
                border: '1.5px dashed rgba(96, 165, 250, 0.45)',
                background: 'radial-gradient(circle at center, rgba(59,130,246,0.10) 0%, rgba(15,23,42,0.4) 100%)',
                textAlign: 'center',
              }}>
                <span style={{ fontSize: 28 }}>{ssUploading ? '⏳' : '☁️'}</span>
                <span style={{ fontSize: 13, fontWeight: 800, color: '#93c5fd' }}>
                  {ssUploading ? L('Reading screenshot & writing caption…', 'স্ক্রিনশট পড়ে ক্যাপশন লেখা হচ্ছে…') : L('Click to Upload Review Screenshot', 'রিভিউ স্ক্রিনশট আপলোড করুন')}
                </span>
                <span style={{ fontSize: 11, color: '#64748b' }}>PNG · JPG · WEBP (Max 7.5MB)</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  disabled={ssUploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadScreenshot(f);
                  }}
                />
              </label>
            </div>
          </div>

          {/* =================================================================
              AUTHENTIC SOCIAL POST MOCKUP PREVIEW FEED
             ================================================================= */}
          <div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
              <div style={{ fontSize: 16, fontWeight: 900, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 8 }}>
                📱 {showArchived ? L('Archived Content', 'আর্কাইভ কনটেন্ট') : L('Live Facebook & Instagram Post Preview Feed', 'ফেসবুক ও ইনস্টাগ্রাম পোস্ট প্রিভিউ ফিড')}
                <span style={{ fontSize: 11, padding: '2px 9px', borderRadius: 99, background: 'rgba(255,255,255,0.07)', color: '#cbd5e1' }}>
                  {filteredQueue.length}
                </span>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button onClick={toggleArchived} style={{ padding: '5px 12px', borderRadius: 99, border: '1px solid rgba(245,215,142,.35)', background: 'rgba(245,215,142,.08)', color: '#f5d78e', cursor: 'pointer' }}>{showArchived ? '← Active queue' : 'Archive'}</button>
                {!showArchived && ([
                  ['all', L('All', 'সব')],
                  ['draft', L('Drafts', 'ড্রাফট')],
                  ['published', L('Published', 'পাবলিশড')],
                  ['video', L('🎬 Videos', '🎬 ভিডিও')],
                  ['combo_poster', L('🔥 Combos', '🔥 কম্বো')],
                ] as const).map(([fKey, fLabel]) => (
                  <button
                    key={fKey}
                    onClick={() => setFeedFilter(fKey)}
                    style={{
                      padding: '5px 12px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
                      background: feedFilter === fKey ? 'rgba(245,215,142,0.18)' : 'rgba(255,255,255,0.04)',
                      border: `1px solid ${feedFilter === fKey ? 'rgba(245,215,142,0.5)' : 'rgba(255,255,255,0.08)'}`,
                      color: feedFilter === fKey ? '#f5d78e' : '#94a3b8',
                    }}
                  >
                    {fLabel}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <div style={{ ...surfaceGlass, padding: 40, textAlign: 'center', color: '#94a3b8' }}>
                ✨ {L('Loading Creative Studio…', 'কনটেন্ট স্টুডিও লোড হচ্ছে…')}
              </div>
            ) : filteredQueue.length === 0 ? (
              <div style={{
                ...surfaceGlass, padding: '44px 24px', textAlign: 'center',
                background: 'radial-gradient(circle at top, rgba(245,215,142,0.08) 0%, rgba(12,14,24,0.95) 60%)',
              }}>
                <div style={{ fontSize: 38, marginBottom: 10 }}>🎬</div>
                <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc', marginBottom: 6 }}>
                  {L('Your Creative Studio Feed is Ready', 'আপনার ক্রিয়েটিভ স্টুডিও রেডি!')}
                </div>
                <div style={{ fontSize: 13, color: '#94a3b8', maxWidth: 460, margin: '0 auto 16px' }}>
                  {L(
                    'Click "Generate Pro Poster", "AI Video Reel", or "Generate Today\'s Full Batch" above to see photorealistic Facebook post previews here.',
                    'উপর থেকে "প্রো পোস্টার তৈরি", "AI ভিডিও রিল" বা "আজকের ফুল ব্যাচ" বাটনে ক্লিক করলেই এখানে আসল ফেসবুক পোস্ট প্রিভিউ দেখতে পাবেন।'
                  )}
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 360px), 1fr))', gap: 18 }}>
                {filteredQueue.map((it) => {
                  const busyAction = itemBusy[it.id];
                  const captionVal = editingCaptions[it.id] ?? it.caption;
                  const captionDirty = captionVal !== it.caption;
                  const typeMeta: Record<string, { label: string; color: string; bg: string }> = {
                    poster: { label: '🖼️ PRO POSTER', color: '#f5d78e', bg: 'rgba(245,215,142,0.16)' },
                    combo_poster: { label: '🔥 DUO COMBO', color: '#fb923c', bg: 'rgba(251,146,60,0.18)' },
                    video: { label: '🎬 VIDEO REEL', color: '#e879f9', bg: 'rgba(217,70,239,0.18)' },
                    review_card: { label: '⭐ 5★ REVIEW', color: '#34d399', bg: 'rgba(16,185,129,0.18)' },
                    review_screenshot: { label: '📸 REAL REVIEW', color: '#60a5fa', bg: 'rgba(59,130,246,0.18)' },
                  };
                  const tm = typeMeta[it.type] || typeMeta.poster;
                  const initials = (fbPageName || storeName || 'S').slice(0, 1).toUpperCase();

                  return (
                    <div key={it.id} className="cs-card-hover" style={{
                      ...surfaceGlass,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                    }}>
                      {/* Authentic Facebook Page Header */}
                      <div style={{ padding: '13px 15px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                          <div style={{
                            width: 38, height: 38, borderRadius: '50%', flexShrink: 0,
                            background: 'linear-gradient(135deg, #f5d78e 0%, #a855f7 100%)',
                            display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 15, color: '#09090f',
                            boxShadow: '0 0 0 2px rgba(245,215,142,0.35)',
                          }}>
                            {initials}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                              <span style={{ fontSize: 13.5, fontWeight: 800, color: '#f8fafc', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {fbPageName}
                              </span>
                              <span title="Verified Brand Page" style={{ color: '#3b82f6', fontSize: 12 }}>✔</span>
                            </div>
                            <div style={{ fontSize: 11, color: '#94a3b8', display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span>{it.scheduledFor ? `📅 ${it.scheduledFor}` : formatTimeAgo(it.createdAt)}</span>
                              <span>· 🌐</span>
                            </div>
                          </div>
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                          <span style={{
                            fontSize: 9.5, fontWeight: 900, padding: '2px 8px', borderRadius: 99,
                            background: it.status === 'published' ? 'rgba(16,185,129,0.2)' : it.status === 'failed' ? 'rgba(239,68,68,0.2)' : 'rgba(245,215,142,0.18)',
                            color: it.status === 'published' ? '#34d399' : it.status === 'failed' ? '#f87171' : '#f5d78e',
                            border: `1px solid ${it.status === 'published' ? 'rgba(16,185,129,0.4)' : it.status === 'failed' ? 'rgba(239,68,68,0.4)' : 'rgba(245,215,142,0.35)'}`,
                          }}>
                            {it.status === 'published' ? '● LIVE' : it.status === 'failed' ? '● FAILED' : '● DRAFT'}
                          </span>
                          <span style={{ fontSize: 9.5, fontWeight: 800, padding: '2px 7px', borderRadius: 6, background: tm.bg, color: tm.color }}>
                            {tm.label}
                          </span>
                        </div>
                      </div>

                      {/* Inline Editable Bengali Caption (Just like a real FB post above the photo!) */}
                      <div style={{ padding: '0 15px 10px' }}>
                        <textarea
                          rows={4}
                          value={captionVal}
                          onChange={(e) => setEditingCaptions((prev) => ({ ...prev, [it.id]: e.target.value }))}
                          style={{
                            width: '100%', background: 'rgba(7, 9, 16, 0.72)', border: '1px solid rgba(255,255,255,0.08)',
                            borderRadius: 10, padding: '9px 11px', color: '#e2e8f0', fontSize: 12.5, lineHeight: 1.5,
                            resize: 'vertical', outline: 'none',
                          }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, gap: 6 }}>
                          <span style={{ fontSize: 11, color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            🏷️ {it.productName} {it.productPrice > 0 ? `· ৳${it.productPrice}` : ''}
                          </span>
                          <div style={{ display: 'flex', gap: 5, flexShrink: 0 }}>
                            {captionDirty && (
                              <button
                                onClick={() => handleSaveCaption(it.id)}
                                style={{ padding: '3px 9px', borderRadius: 7, background: 'rgba(16,185,129,0.2)', border: '1px solid rgba(16,185,129,0.45)', color: '#6ee7b7', fontSize: 10.5, fontWeight: 800, cursor: 'pointer' }}
                              >
                                💾 {L('Save', 'সেভ')}
                              </button>
                            )}
                            <button
                              disabled={Boolean(busyAction)}
                              onClick={() => handleRewriteCaption(it)}
                              style={{ padding: '3px 9px', borderRadius: 7, background: 'rgba(168,85,247,0.16)', border: '1px solid rgba(168,85,247,0.38)', color: '#d8b4fe', fontSize: 10.5, fontWeight: 800, cursor: 'pointer' }}
                            >
                              {busyAction === 'cap' ? '⏳…' : `✍️ ${L('Rewrite', 'নতুন ক্যাপশন')}`}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Edge-to-Edge Studio Media Frame */}
                      <div style={{ position: 'relative', background: '#070810', aspectRatio: '4 / 5', overflow: 'hidden' }}>
                        {it.mediaType === 'video' ? (
                          <video src={it.mediaUrl} controls style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                        ) : (
                          <img
                            src={it.mediaUrl}
                            alt={it.productName}
                            onClick={() => setLightboxItem(it)}
                            style={{ width: '100%', height: '100%', objectFit: 'contain', cursor: 'zoom-in', display: 'block' }}
                          />
                        )}

                        {/* Style Pill Overlay */}
                        <div style={{
                          position: 'absolute', bottom: 10, left: 10, right: 10,
                          display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, pointerEvents: 'none',
                        }}>
                          <span style={{
                            fontSize: 10.5, fontWeight: 700, padding: '4px 9px', borderRadius: 8,
                            background: 'rgba(9, 10, 18, 0.78)', backdropFilter: 'blur(8px)',
                            border: '1px solid rgba(255,255,255,0.14)', color: '#f1f5f9',
                          }}>
                            ✨ {it.angleLabel}
                          </span>
                          {it.mediaType === 'image' && (
                            <span style={{
                              fontSize: 10, fontWeight: 700, padding: '4px 8px', borderRadius: 8,
                              background: 'rgba(9, 10, 18, 0.78)', border: '1px solid rgba(255,255,255,0.14)', color: '#cbd5e1',
                            }}>
                              🔍 Zoom
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Live Engagement & Comment-to-DM ROI Strip */}
                      <div style={{
                        padding: '9px 15px',
                        borderTop: '1px solid rgba(255,255,255,0.06)',
                        borderBottom: '1px solid rgba(255,255,255,0.06)',
                        background: 'rgba(255,255,255,0.02)',
                        display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5, color: '#94a3b8',
                      }}>
                        <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                          <span>👍 <strong style={{ color: '#e2e8f0' }}>{it.metrics?.likes ?? 0}</strong></span>
                          <span>💬 <strong style={{ color: '#e2e8f0' }}>{it.metrics?.comments ?? it.commentLeads?.comments ?? 0}</strong></span>
                          <span>🔁 <strong style={{ color: '#e2e8f0' }}>{it.metrics?.shares ?? 0}</strong></span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          <span title="Auto-Replied DMs from Comments" style={{ color: '#f472b6', fontWeight: 700 }}>
                            📩 {it.commentLeads?.privateDms ?? 0} DMs
                          </span>
                          {it.fbPostId && (
                            <button
                              disabled={Boolean(busyAction)}
                              onClick={() => handleSyncMetrics(it)}
                              style={{
                                padding: '2px 7px', borderRadius: 6, background: 'rgba(59,130,246,0.15)',
                                border: '1px solid rgba(59,130,246,0.35)', color: '#93c5fd', fontSize: 10, fontWeight: 700, cursor: 'pointer',
                              }}
                            >
                              {busyAction === 'sync' ? '⏳' : '📊 Sync'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Error Banner if Failed */}
                      {it.publishError && (
                        <div style={{ padding: '8px 15px', background: 'rgba(239,68,68,0.10)', color: '#fca5a5', fontSize: 11, lineHeight: 1.4 }}>
                          ⚠️ {it.publishError}
                        </div>
                      )}

                      {it.status === 'scheduled' ? (
                        <div style={{ padding: '8px 15px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, color: '#f5d78e', fontSize: 12 }}>
                          <span>🕒 {it.scheduledFor}</span>
                          <button onClick={() => handleUnschedule(it.id)} style={{ padding: '6px 9px', borderRadius: 8, cursor: 'pointer', background: 'rgba(239,68,68,.1)', border: '1px solid rgba(239,68,68,.28)', color: '#fca5a5' }}>{L('Cancel schedule', 'সময় বাতিল')}</button>
                        </div>
                      ) : !showArchived && it.status !== 'published' && it.status !== 'partial' && (
                        <div style={{ padding: '6px 15px', display: 'flex', gap: 7 }}>
                          <input type="datetime-local" value={scheduleInputs[it.id] || ''} onChange={(e) => setScheduleInputs((prev) => ({ ...prev, [it.id]: e.target.value }))} style={{ ...inputLuxury, flex: 1, minWidth: 0 }} aria-label={L('Schedule in Dhaka time', 'ঢাকার সময় অনুযায়ী প্রকাশের সময়')} />
                          <button onClick={() => handleSchedule(it.id)} disabled={!scheduleInputs[it.id]} style={{ padding: '6px 10px', borderRadius: 8, cursor: scheduleInputs[it.id] ? 'pointer' : 'not-allowed', background: 'rgba(245,215,142,.1)', border: '1px solid rgba(245,215,142,.35)', color: '#f5d78e' }}>{L('Schedule', 'সময় দিন')}</button>
                        </div>
                      )}

                      {/* Action Footer */}
                      <div style={{ padding: '11px 15px', display: 'flex', gap: 8, alignItems: 'center' }}>
                        {it.status !== 'published' ? (
                          <button
                            disabled={Boolean(busyAction)}
                            onClick={() => handlePublish(it.id)}
                            style={{
                              flex: 1, padding: '9px 12px', borderRadius: 10, border: 'none', cursor: 'pointer',
                              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', color: '#fff',
                              fontWeight: 800, fontSize: 12.5, opacity: busyAction ? 0.6 : 1,
                            }}
                          >
                            {busyAction === 'pub' ? '⏳ Publishing…' : `🚀 ${L('Publish to Page', 'পেইজে পাবলিশ করুন')}`}
                          </button>
                        ) : (
                          <div style={{
                            flex: 1, padding: '8px 10px', borderRadius: 10, textAlign: 'center',
                            background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.3)',
                            color: '#6ee7b7', fontSize: 12, fontWeight: 800,
                          }}>
                            ✅ {[
                              it.fbPostId ? L('Facebook', 'ফেসবুক') : '',
                              it.igMediaId ? 'Instagram' : '',
                              it.tiktokPublishId ? (it.tiktokPostMode === 'direct_public' ? 'TikTok Live' : 'TikTok Draft') : '',
                            ].filter(Boolean).join(' · ') || L('Published', 'পাবলিশড')}
                          </div>
                        )}

                        {it.type !== 'review_screenshot' && (
                          <button
                            disabled={Boolean(busyAction)}
                            onClick={() => handleRegenerateImage(it)}
                            title={L('Regenerate visual in next studio style', 'নতুন স্টাইলে আবার ছবি বানান')}
                            style={{
                              padding: '9px 11px', borderRadius: 10, cursor: 'pointer',
                              background: 'rgba(245,215,142,0.12)', border: '1px solid rgba(245,215,142,0.32)',
                              color: '#f5d78e', fontSize: 12, fontWeight: 800,
                            }}
                          >
                            {busyAction === 'img' ? '⏳' : '🔄'}
                          </button>
                        )}

                        {showArchived ? (
                          <button onClick={() => archiveItem(it.id, false)} title="Restore from archive" style={{ padding: '9px 11px', borderRadius: 10, cursor: 'pointer', background: 'rgba(16,185,129,.12)', border: '1px solid rgba(16,185,129,.28)', color: '#6ee7b7', fontSize: 12 }}>↩</button>
                        ) : it.status !== 'scheduled' && (
                          <button onClick={() => archiveItem(it.id, true)} title="Archive" style={{ padding: '9px 11px', borderRadius: 10, cursor: 'pointer', background: 'rgba(255,255,255,.06)', border: '1px solid rgba(255,255,255,.15)', color: '#cbd5e1', fontSize: 12 }}>▣</button>
                        )}
                        <button
                          onClick={() => handleDeleteItem(it.id)}
                          title={L('Delete', 'মুছুন')}
                          style={{
                            padding: '9px 11px', borderRadius: 10, cursor: 'pointer',
                            background: 'rgba(239,68,68,0.10)', border: '1px solid rgba(239,68,68,0.28)',
                            color: '#fca5a5', fontSize: 12,
                          }}
                        >
                          🗑️
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 2: 2-PRODUCT DUO COMBO POSTER STUDIO
         ===================================================================== */}
      {tab === 'combo' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.3fr) minmax(300px, 1fr)', gap: 18 }}>
          <div style={{ ...surfaceGlass, padding: 22 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: '#fb923c' }}>
                  🔥 {L('2-Product Duo Combo Poster Studio', '২-প্রোডাক্ট ডুয়ো কম্বো পোস্টার স্টুডিও')}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#94a3b8' }}>
                  {L('Combine any 2 products into 1 luxury studio poster — boosts average order value & auto-pins BOTH products in Comment AI!', 'যেকোনো ২টি প্রোডাক্ট একসাথে করে লাক্সারি কম্বো পোস্টার বানান — সেল ও অর্ডার ভ্যালু ডাবল হয়!')}
                </p>
              </div>
              <input
                value={comboSearch}
                onChange={(e) => setComboSearch(e.target.value)}
                placeholder={L('🔍 Filter products…', '🔍 প্রোডাক্ট খুঁজুন…')}
                style={{ ...inputLuxury, width: 190, padding: '7px 11px' }}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
              {[
                { label: L('Product A (Left)', 'প্রোডাক্ট ১ (বাম পাশে)'), val: comboProdA, setter: setComboProdA, badgeColor: '#f5d78e' },
                { label: L('Product B (Right)', 'প্রোডাক্ট ২ (ডান পাশে)'), val: comboProdB, setter: setComboProdB, badgeColor: '#c084fc' },
              ].map((col, ci) => (
                <div key={ci}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: col.badgeColor, marginBottom: 8 }}>{col.label}</div>
                  <div className="cs-scroll" style={{ maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 7, paddingRight: 4 }}>
                    {comboFilteredProds.map((p) => {
                      const active = col.val === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => col.setter(p.id)}
                          style={{
                            display: 'flex', alignItems: 'center', gap: 10, padding: 8, borderRadius: 11, cursor: 'pointer', textAlign: 'left',
                            background: active ? 'rgba(245,215,142,0.14)' : 'rgba(255,255,255,0.03)',
                            border: active ? `1.5px solid ${col.badgeColor}` : '1px solid rgba(255,255,255,0.07)',
                          }}
                        >
                          {p.image ? (
                            <img src={p.image} alt="" style={{ width: 42, height: 42, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                          ) : (
                            <div style={{ width: 42, height: 42, borderRadius: 8, background: '#1e293b', display: 'grid', placeItems: 'center' }}>📦</div>
                          )}
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 12, fontWeight: 700, color: '#f1f5f9', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                              {p.name}
                            </div>
                            <div style={{ fontSize: 11, color: col.badgeColor, fontWeight: 800 }}>৳{p.price}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Live Duo Preview & Generate Stage */}
          <div style={{ ...surfaceGlass, padding: 22, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 16 }}>
            <div>
              <div style={{ fontSize: 14, fontWeight: 800, color: '#f8fafc', marginBottom: 12 }}>
                ✨ {L('Live Duo Combo Stage', 'লাইভ ডুয়ো কম্বো প্রিভিউ')}
              </div>
              <div style={{
                padding: 18, borderRadius: 16,
                background: 'radial-gradient(circle at center, rgba(245,215,142,0.14) 0%, rgba(10,12,22,0.95) 75%)',
                border: '1px solid rgba(245,215,142,0.28)',
                display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 14,
              }}>
                {[prodObjA, prodObjB].map((po, i) => (
                  <React.Fragment key={i}>
                    {i === 1 && (
                      <div style={{
                        width: 34, height: 34, borderRadius: '50%', flexShrink: 0,
                        background: 'linear-gradient(135deg, #f5d78e, #fb923c)', color: '#09090f',
                        display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 18,
                      }}>+</div>
                    )}
                    <div style={{ textAlign: 'center', width: 120 }}>
                      <div style={{ width: 108, height: 108, margin: '0 auto 8px', borderRadius: 14, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.16)', background: '#090b12' }}>
                        {po?.image ? <img src={po.image} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <div style={{ width: '100%', height: '100%', display: 'grid', placeItems: 'center' }}>📦</div>}
                      </div>
                      <div style={{ fontSize: 11.5, fontWeight: 700, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {po?.name || 'Select'}
                      </div>
                      <div style={{ fontSize: 11, color: '#f5d78e', fontWeight: 800 }}>৳{po?.price || 0}</div>
                    </div>
                  </React.Fragment>
                ))}
              </div>

              <div style={{ marginTop: 14, display: 'flex', justifyContent: 'space-between', padding: '10px 14px', borderRadius: 10, background: 'rgba(255,255,255,0.04)', fontSize: 13 }}>
                <span style={{ color: '#94a3b8' }}>{L('Combined Combo Value', 'মোট কম্বো মূল্য')}</span>
                <strong style={{ color: '#f5d78e', fontSize: 15 }}>৳{(prodObjA?.price || 0) + (prodObjB?.price || 0)}</strong>
              </div>

              <div style={{ marginTop: 14 }}>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#94a3b8', marginBottom: 6 }}>
                  {L('Optional Combo Offer Note (Included in Caption)', 'কম্বো অফার নোট (ক্যাপশনে যুক্ত হবে — অপশনাল)')}
                </label>
                <input
                  value={comboOfferNote}
                  onChange={(e) => setComboOfferNote(e.target.value)}
                  placeholder={L('e.g. Free delivery on combo / Save ৳150 today!', 'যেমন: একসাথে ২টি নিলে ডেলিভারি চার্জ ফ্রি!')}
                  style={inputLuxury}
                />
              </div>

              <div style={{ marginTop: 14 }}>
                <label style={{ display: 'block', fontSize: 11.5, fontWeight: 700, color: '#94a3b8', marginBottom: 6 }}>
                  {L('Studio Visual Style', 'স্টুডিও স্টাইল')}
                </label>
                <select value={comboStyleId} onChange={(e) => setComboStyleId(e.target.value)} style={inputLuxury}>
                  {stylePresets.map((s) => (
                    <option key={s.id} value={s.id}>{s.emoji} {s.label}</option>
                  ))}
                </select>
              </div>
            </div>

            <button
              disabled={Boolean(busyMsg) || !prodObjA || !prodObjB}
              onClick={() => handleGenerate('combo_poster', {
                productIds: [prodObjA!.id, prodObjB!.id],
                comboOfferNote,
                stylePresetId: comboStyleId,
              })}
              style={{
                width: '100%', padding: '13px 16px', borderRadius: 12, border: 'none', cursor: 'pointer',
                background: 'linear-gradient(135deg, #fb923c 0%, #f5d78e 55%, #ec4899 100%)',
                color: '#09090f', fontWeight: 900, fontSize: 14,
                boxShadow: '0 10px 26px rgba(251,146,60,0.32)',
                opacity: busyMsg ? 0.6 : 1,
              }}
            >
              🔥 {L('Generate 2-Product Luxury Combo Poster', '২-প্রোডাক্ট লাক্সারি কম্বো পোস্টার তৈরি করুন')}
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 3: 7-DAY VISUAL CONTENT CALENDAR
         ===================================================================== */}
      {tab === 'calendar' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 900, color: '#f8fafc' }}>
                📅 {L('7-Day Smart Visual Content Calendar', '৭-দিনের স্মার্ট ভিজুয়াল কনটেন্ট ক্যালেন্ডার')}
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: 12.5, color: '#94a3b8' }}>
                {L('Smart rotation ensures every eligible product gets fresh styles, top-demand items get videos, and small catalogs never repeat the same look.', 'স্মার্ট রোটেশন প্রতিদিন প্রতিটি প্রোডাক্টকে নতুন স্টাইলে কভার করে এবং চাহিদা বেশি প্রোডাক্টের ভিডিও সিডিউল করে।')}
              </p>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(295px, 1fr))', gap: 14 }}>
            {calendar7d.map((day) => (
              <div key={day.dateKey} style={{
                ...surfaceGlass,
                padding: 16,
                border: day.isToday ? '1.5px solid rgba(245,215,142,0.55)' : '1px solid rgba(255,255,255,0.08)',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, paddingBottom: 8, borderBottom: '1px solid rgba(255,255,255,0.07)' }}>
                  <div>
                    <span style={{ fontSize: 14, fontWeight: 900, color: day.isToday ? '#f5d78e' : '#f8fafc' }}>{day.weekday}</span>
                    <span style={{ fontSize: 11.5, color: '#94a3b8', marginLeft: 8 }}>{day.dateKey}</span>
                  </div>
                  {day.isToday && (
                    <span style={{ fontSize: 10, fontWeight: 900, padding: '2px 8px', borderRadius: 99, background: 'rgba(245,215,142,0.2)', color: '#f5d78e' }}>
                      TODAY
                    </span>
                  )}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {day.slots.map((sl, si) => {
                    const statusColor = sl.status === 'published' ? '#34d399' : sl.status === 'draft' ? '#f5d78e' : '#94a3b8';
                    return (
                      <div key={`${day.dateKey}-${sl.time}-${si}`} style={{
                        padding: '9px 10px', borderRadius: 11,
                        background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)',
                        display: 'flex', alignItems: 'center', gap: 10,
                      }}>
                        {sl.plannedProductImage ? (
                          <img src={sl.plannedProductImage} alt="" style={{ width: 38, height: 38, borderRadius: 8, objectFit: 'cover', flexShrink: 0 }} />
                        ) : (
                          <div style={{ width: 38, height: 38, borderRadius: 8, background: '#1e293b', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
                            {sl.slotType === 'video' ? '🎬' : sl.slotType === 'review_card' ? '⭐' : '🖼️'}
                          </div>
                        )}
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11 }}>
                            <strong style={{ color: '#e2e8f0' }}>{sl.time}</strong>
                            <span style={{ color: sl.slotType === 'video' ? '#e879f9' : sl.slotType === 'review_card' ? '#34d399' : '#f5d78e', fontWeight: 800 }}>
                              {sl.slotType === 'video' ? 'VIDEO' : sl.slotType === 'review_card' ? '5★ REV' : 'POSTER'}
                            </span>
                            <span style={{ color: statusColor, fontSize: 9.5, fontWeight: 800, marginLeft: 'auto' }}>
                              {sl.status.toUpperCase()}
                            </span>
                          </div>
                          <div style={{ fontSize: 12, fontWeight: 700, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 2 }}>
                            {sl.plannedProductName}
                          </div>
                          <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 1 }}>
                            {sl.styleEmoji || '✨'} {sl.styleLabel}
                          </div>
                        </div>
                        {sl.status === 'planned' && (
                          <button
                            disabled={Boolean(busyMsg)}
                            onClick={() => handleGenerate(sl.slotType, {
                              productId: sl.plannedProductId,
                              stylePresetId: sl.stylePresetId || selectedStyleId,
                              scheduledFor: `${day.dateKey} ${sl.time}`,
                            })}
                            title={L('Generate this slot now', 'এই স্লটটি এখনই জেনারেট করুন')}
                            style={{
                              padding: '5px 8px', borderRadius: 8, border: '1px solid rgba(245,215,142,0.38)',
                              background: 'rgba(245,215,142,0.12)', color: '#f5d78e', fontSize: 11, fontWeight: 800, cursor: 'pointer', flexShrink: 0,
                            }}
                          >
                            ⚡
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 4: PRODUCT DEMAND RANKING & EXCLUDE MANAGER
         ===================================================================== */}
      {tab === 'products' && (
        <div style={{ ...surfaceGlass, padding: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: '#f8fafc' }}>
                📦 {L('Demand-Ranked Products & Exclude Control', 'চাহিদা র‍্যাংকিং ও প্রোডাক্ট বাদ দেওয়ার কন্ট্রোল')}
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94a3b8' }}>
                {L('High-demand products automatically get AI Video Reels. Exclude any product anytime with 1 click.', 'যে প্রোডাক্টের চাহিদা বেশি সেটি অটোমেটিক ভিডিও পাবে। যেকোনো প্রোডাক্ট ১ ক্লিকে বাদ দিতে পারবেন।')}
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              {([
                ['all', L('All', 'সব')],
                ['eligible', L('Active', 'চালু')],
                ['priority', L('★ Video Priority', '★ ভিডিও প্রায়োরিটি')],
                ['excluded', L('🚫 Excluded', '🚫 বাদ দেওয়া')],
              ] as const).map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setProdFilter(k)}
                  style={{
                    padding: '6px 11px', borderRadius: 99, fontSize: 11.5, fontWeight: 700, cursor: 'pointer',
                    background: prodFilter === k ? 'rgba(245,215,142,0.18)' : 'rgba(255,255,255,0.04)',
                    border: `1px solid ${prodFilter === k ? 'rgba(245,215,142,0.48)' : 'rgba(255,255,255,0.08)'}`,
                    color: prodFilter === k ? '#f5d78e' : '#94a3b8',
                  }}
                >
                  {lbl}
                </button>
              ))}
              <input
                value={prodSearch}
                onChange={(e) => setProdSearch(e.target.value)}
                placeholder={L('🔍 Search product…', '🔍 প্রোডাক্ট খুঁজুন…')}
                style={{ ...inputLuxury, width: 200, padding: '7px 12px' }}
              />
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
              <thead>
                <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.09)', color: '#94a3b8', textAlign: 'left' }}>
                  <th style={{ padding: '10px 8px' }}>{L('Product', 'প্রোডাক্ট')}</th>
                  <th style={{ padding: '10px 8px' }}>{L('Demand Score', 'চাহিদা স্কোর')}</th>
                  <th style={{ padding: '10px 8px' }}>{L('30d Orders / Inq / 5★', 'অর্ডার / ইনবক্স / ৫★')}</th>
                  <th style={{ padding: '10px 8px' }}>{L('7d Posts', '৭ দিনে পোস্ট')}</th>
                  <th style={{ padding: '10px 8px' }}>{L('Video Priority', 'ভিডিও প্রায়োরিটি')}</th>
                  <th style={{ padding: '10px 8px' }}>{L('Exclude', 'বাদ দিন')}</th>
                  <th style={{ padding: '10px 8px', textAlign: 'right' }}>{L('Instant Create', 'তৎক্ষণাৎ তৈরি')}</th>
                </tr>
              </thead>
              <tbody>
                {filteredDemandProducts.map((p, idx) => (
                  <tr key={p.id} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)', opacity: p.excluded ? 0.5 : 1 }}>
                    <td style={{ padding: '10px 8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span style={{ fontSize: 11, fontWeight: 800, color: '#64748b', width: 22 }}>#{idx + 1}</span>
                        {p.image ? (
                          <img src={p.image} alt="" style={{ width: 40, height: 40, borderRadius: 9, objectFit: 'cover' }} />
                        ) : (
                          <div style={{ width: 40, height: 40, borderRadius: 9, background: '#1e293b', display: 'grid', placeItems: 'center' }}>📦</div>
                        )}
                        <div>
                          <div style={{ fontWeight: 700, color: '#f1f5f9' }}>{p.name}</div>
                          <div style={{ fontSize: 11, color: '#f5d78e', fontWeight: 700 }}>৳{p.price} {p.category ? `· ${p.category}` : ''}</div>
                        </div>
                      </div>
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <span style={{
                        padding: '4px 10px', borderRadius: 99, fontWeight: 900, fontSize: 12,
                        background: p.demandScore >= 40 ? 'rgba(245,215,142,0.18)' : 'rgba(255,255,255,0.06)',
                        color: p.demandScore >= 40 ? '#f5d78e' : '#cbd5e1',
                      }}>
                        🔥 {p.demandScore}
                      </span>
                    </td>
                    <td style={{ padding: '10px 8px', color: '#cbd5e1', fontVariantNumeric: 'tabular-nums' }}>
                      {p.orders30d} / {p.inquiries14d} / {p.reviews5Star}
                    </td>
                    <td style={{ padding: '10px 8px', color: '#94a3b8' }}>
                      {p.postsLast7d} ({p.totalPosts} total)
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <button
                        onClick={() => togglePriorityVideo(p.id)}
                        style={{
                          padding: '5px 11px', borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: 'pointer',
                          background: p.priorityVideo ? 'rgba(168,85,247,0.24)' : 'rgba(255,255,255,0.05)',
                          border: `1px solid ${p.priorityVideo ? 'rgba(168,85,247,0.6)' : 'rgba(255,255,255,0.12)'}`,
                          color: p.priorityVideo ? '#e9d5ff' : '#94a3b8',
                        }}
                      >
                        {p.priorityVideo ? '★ Video Priority' : '☆ Normal'}
                      </button>
                    </td>
                    <td style={{ padding: '10px 8px' }}>
                      <button
                        onClick={() => toggleExcluded(p.id)}
                        style={{
                          padding: '5px 11px', borderRadius: 8, fontSize: 11, fontWeight: 800, cursor: 'pointer',
                          background: p.excluded ? 'rgba(239,68,68,0.22)' : 'rgba(16,185,129,0.12)',
                          border: `1px solid ${p.excluded ? 'rgba(239,68,68,0.5)' : 'rgba(16,185,129,0.35)'}`,
                          color: p.excluded ? '#fca5a5' : '#6ee7b7',
                        }}
                      >
                        {p.excluded ? L('🚫 Excluded', '🚫 বাদ আছে') : L('✅ Included', '✅ চালু আছে')}
                      </button>
                    </td>
                    <td style={{ padding: '10px 8px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        disabled={Boolean(busyMsg)}
                        onClick={() => handleGenerate('poster', { productId: p.id })}
                        style={{ padding: '5px 10px', borderRadius: 8, background: 'rgba(245,215,142,0.16)', border: '1px solid rgba(245,215,142,0.35)', color: '#f5d78e', fontSize: 11, fontWeight: 800, cursor: 'pointer', marginRight: 6 }}
                      >
                        🖼️ Poster
                      </button>
                      <button
                        disabled={Boolean(busyMsg)}
                        onClick={() => handleGenerate('video', { productId: p.id })}
                        style={{ padding: '5px 10px', borderRadius: 8, background: 'rgba(168,85,247,0.18)', border: '1px solid rgba(168,85,247,0.38)', color: '#e9d5ff', fontSize: 11, fontWeight: 800, cursor: 'pointer' }}
                      >
                        🎬 Video
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* =====================================================================
          TAB 5: SCHEDULE, BRANDING & API QUOTA SAFETY
         ===================================================================== */}
      {tab === 'settings' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 18 }}>
          {/* Column 1: Schedule & Autopilot */}
          <div style={{ ...surfaceGlass, padding: 22 }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 900, color: '#f5d78e' }}>
              ⏰ {L('Daily Auto-Schedule & Cadence', 'দৈনিক অটো-সিডিউল ও পোস্ট সংখ্যা')}
            </h3>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '11px 14px', borderRadius: 12, background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', marginBottom: 14, cursor: 'pointer' }}>
              <input type="checkbox" checked={cfg.enabled} onChange={(e) => setCfg({ ...cfg, enabled: e.target.checked })} />
              <div>
                <div style={{ fontSize: 13.5, fontWeight: 800, color: '#f8fafc' }}>{L('Enable Daily Auto-Scheduler', 'দৈনিক অটো-সিডিউলার চালু করুন')}</div>
                <div style={{ fontSize: 11, color: '#94a3b8' }}>{L('Automatically generates & queues content on Dhaka schedule times.', 'ঢাকা সময় অনুযায়ী প্রতিদিন অটোমেটিক কনটেন্ট তৈরি হবে।')}</div>
              </div>
            </label>

            {/* Mode Cards */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              {([
                ['review_queue', '🛡️', L('Review Queue', 'অ্যাডমিন অ্যাপ্রুভ'), L('Generates drafts — you approve with 1 click.', 'ড্রাফট হয়ে থাকবে — আপনি ১ ক্লিকে পাবলিশ করবেন।')],
                ['autopilot', '🚀', L('Full Autopilot', 'ফুল অটোপাইলট'), L('Auto-generates & publishes straight to FB/IG.', 'অটোমেটিক বানিয়ে সরাসরি পেজে আপলোড করবে।')],
              ] as const).map(([mKey, ic, title, desc]) => (
                <button
                  type="button"
                  key={mKey}
                  onClick={() => setCfg({ ...cfg, publishMode: mKey })}
                  style={{
                    padding: 12, borderRadius: 12, textAlign: 'left', cursor: 'pointer',
                    background: cfg.publishMode === mKey ? 'rgba(245,215,142,0.14)' : 'rgba(255,255,255,0.03)',
                    border: cfg.publishMode === mKey ? '1.5px solid rgba(245,215,142,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 800, color: cfg.publishMode === mKey ? '#f5d78e' : '#e2e8f0' }}>{ic} {title}</div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3, lineHeight: 1.4 }}>{desc}</div>
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Daily Total Posts (4–7)', 'দিনে মোট পোস্ট (৪–৭)')}
                </label>
                <input type="number" min={1} max={10} value={cfg.dailyPostsTarget} onChange={(e) => setCfg({ ...cfg, dailyPostsTarget: Number(e.target.value) })} style={inputLuxury} />
              </div>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Daily Video Reels (0–3)', 'দিনে হাই-ডিমান্ড ভিডিও')}
                </label>
                <input type="number" min={0} max={3} value={cfg.dailyVideoTarget} onChange={(e) => setCfg({ ...cfg, dailyVideoTarget: Number(e.target.value) })} style={inputLuxury} />
              </div>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Daily 5★ Review Posts', 'দিনে ৫★ রিভিউ পোস্ট')}
                </label>
                <input type="number" min={0} max={3} value={cfg.dailyReviewTarget} onChange={(e) => setCfg({ ...cfg, dailyReviewTarget: Number(e.target.value) })} style={inputLuxury} />
              </div>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Small-Catalog Fresh Repeats', 'কম প্রোডাক্ট হলে রিপিট (২×)')}
                </label>
                <input type="number" min={1} max={3} value={cfg.repeatSmallCatalogCount} onChange={(e) => setCfg({ ...cfg, repeatSmallCatalogCount: Number(e.target.value) })} style={inputLuxury} />
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 5 }}>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700 }}>
                  {L('Dhaka Schedule Times (HH:MM)', 'পোস্টের সময় (ঢাকা টাইম)')}
                </label>
                <div style={{ display: 'flex', gap: 5 }}>
                  {[
                    ['4/day', '11:00, 14:30, 18:30, 21:30', 4],
                    ['5/day', '10:30, 13:30, 16:30, 19:30, 21:30', 5],
                    ['7/day', '10:00, 12:00, 14:30, 17:00, 19:00, 21:00, 22:30', 7],
                  ].map(([lbl, tm, cnt]) => (
                    <button
                      type="button"
                      key={lbl as string}
                      onClick={() => { setTimesInput(tm as string); setCfg({ ...cfg, dailyPostsTarget: cnt as number }); }}
                      style={{ fontSize: 10, padding: '2px 7px', borderRadius: 6, background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.1)', color: '#cbd5e1', cursor: 'pointer' }}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>
              </div>
              <input value={timesInput} onChange={(e) => { configDirty.current = true; setTimesInput(e.target.value); }} style={inputLuxury} />
            </div>
          </div>

          {/* Column 2: Branding, AI Models & Quota Shield */}
          <div style={{ ...surfaceGlass, padding: 22 }}>
            <h3 style={{ margin: '0 0 16px', fontSize: 16, fontWeight: 900, color: '#c084fc' }}>
              🎨 {L('Visual Engine, Branding & API Safety', 'ভিজুয়াল ইঞ্জিন, ব্র্যান্ডিং ও নিরাপত্তা')}
            </h3>

            {/* Visual Engine Selector: ৳0 Free Luxury Studio vs Paid Gemini AI */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 14 }}>
              {([
                ['free_studio', '💎', L('৳0 Free Luxury Studio', '৳০ ফ্রি লাক্সারি স্টুডিও'), L('Unlimited HD posters, combos & FFmpeg video reels on your VPS — ৳0 cost + Free Gemini Bengali captions!', 'নিজস্ব সার্ভারে আনলিমিটেড HD পোস্টার, কম্বো ও ভিডিও রিল — একদম ৳০ খরচ + ফ্রি বাংলা ক্যাপশন!')],
                ['gemini_ai', '✨', L('Paid Gemini AI Studio', 'পেইড Gemini AI স্টুডিও'), L('Uses Paid Tier Google Gemini Image & Video API (requires Billing on AI Studio).', 'Google AI Studio-র পেইড (Billing চালু) Gemini API দিয়ে ছবি ও ভিডিও বানাবে।')],
              ] as const).map(([vKey, ic, title, desc]) => (
                <button
                  type="button"
                  key={vKey}
                  onClick={() => setCfg({ ...cfg, visualEngine: vKey })}
                  style={{
                    padding: 12, borderRadius: 12, textAlign: 'left', cursor: 'pointer',
                    background: (cfg.visualEngine || 'free_studio') === vKey ? 'rgba(16,185,129,0.14)' : 'rgba(255,255,255,0.03)',
                    border: (cfg.visualEngine || 'free_studio') === vKey ? '1.5px solid rgba(52,211,153,0.55)' : '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 800, color: (cfg.visualEngine || 'free_studio') === vKey ? '#34d399' : '#e2e8f0' }}>{ic} {title}</div>
                  <div style={{ fontSize: 11, color: '#94a3b8', marginTop: 3, lineHeight: 1.4 }}>{desc}</div>
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 14 }}>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Image AI Model', 'ইমেজ AI মডেল')}
                </label>
                <select value={cfg.imageModel} onChange={(e) => setCfg({ ...cfg, imageModel: e.target.value })} style={inputLuxury}>
                  <option value="gemini-3.1-flash-lite-image">Gemini 3.1 Flash Lite (Fast & Low Cost)</option>
                  <option value="gemini-3-pro-image">Gemini 3 Pro Image (Ultra Studio HD)</option>
                  <option value="gemini-nano-banana-2.1">Nano Banana 2.1 (Creative Ad Pro)</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Poster Aspect Ratio', 'পোস্টার সাইজ')}
                </label>
                <select value={cfg.aspectRatio} onChange={(e) => setCfg({ ...cfg, aspectRatio: e.target.value })} style={inputLuxury}>
                  <option value="4:5">4:5 Portrait (Best for FB/IG Feed)</option>
                  <option value="1:1">1:1 Square Classic</option>
                  <option value="9:16">9:16 Reels / Story Vertical</option>
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Default Visual Theme', 'ডিফল্ট স্টুডিও থিম')}
                </label>
                <select value={cfg.defaultStylePreset} onChange={(e) => setCfg({ ...cfg, defaultStylePreset: e.target.value })} style={inputLuxury}>
                  {stylePresets.map((s) => (
                    <option key={s.id} value={s.id}>{s.emoji} {s.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                  {L('Daily API Quota Cap (Safety Brake)', 'দৈনিক API লিমিট ক্যাপ')}
                </label>
                <input type="number" min={1} max={20} value={cfg.dailyQuotaCap} onChange={(e) => setCfg({ ...cfg, dailyQuotaCap: Number(e.target.value) })} style={inputLuxury} />
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11.5, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 5 }}>
                🔑 {L('Separate Gemini API Key for Content Studio (Optional — Protects Auto-Reply)', 'আলাদা Gemini API Key (অপশনাল — অটো-রিপ্লাই ১০০% নিরাপদ রাখবে)')}
              </label>
              <input
                type="password"
                value={cfg.separateGeminiApiKey}
                onChange={(e) => setCfg({ ...cfg, separateGeminiApiKey: e.target.value })}
                placeholder={cfg.hasSeparateKey ? '•••••• (Saved — enter new to replace)' : L('Leave blank to use main Store Gemini Key', 'খালি রাখলে মেইন Gemini Key ব্যবহার করবে')}
                style={inputLuxury}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9, fontSize: 12.5, color: '#cbd5e1', marginBottom: 18 }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={cfg.brandWatermarkEnabled} onChange={(e) => setCfg({ ...cfg, brandWatermarkEnabled: e.target.checked })} />
                🛡️ {L('Brand Watermark', 'ব্র্যান্ড ওয়াটারমার্ক')}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={cfg.showPriceBadge} onChange={(e) => setCfg({ ...cfg, showPriceBadge: e.target.checked })} />
                🏷️ {L('Gold Price Badge', 'গোল্ড প্রাইস ব্যাজ')}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={cfg.publishFacebook} onChange={(e) => setCfg({ ...cfg, publishFacebook: e.target.checked })} />
                📘 {L('Publish to Facebook', 'ফেসবুকে পাবলিশ')}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={cfg.publishInstagram} onChange={(e) => setCfg({ ...cfg, publishInstagram: e.target.checked })} />
                📸 {L('Publish to Instagram', 'ইনস্টাগ্রামে পাবলিশ')}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer' }}>
                <input type="checkbox" checked={Boolean(cfg.publishTikTok)} onChange={(e) => setCfg({ ...cfg, publishTikTok: e.target.checked })} />
                🎵 {L('Publish to TikTok', 'TikTok-এ পাবলিশ')}
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 7, cursor: 'pointer', gridColumn: '1 / -1' }}>
                <input type="checkbox" checked={cfg.autoPinCommentProduct} onChange={(e) => setCfg({ ...cfg, autoPinCommentProduct: e.target.checked })} />
                📌 {L('Auto-Pin Published Post Products to Comment AI (Instant Comment-to-DM Sales!)', 'পাবলিশ হওয়ার সাথে সাথে Comment AI-তে অটো-পিন করুন (কমেন্ট করলেই অটো-ইনবক্স!)')}
              </label>
            </div>

            {/* TikTok Content Posting API v2 Card */}
            <div style={{
              padding: 14, borderRadius: 12, marginBottom: 16,
              background: 'linear-gradient(135deg, rgba(0,242,234,0.07) 0%, rgba(255,0,80,0.07) 100%)',
              border: '1px solid rgba(45, 212, 191, 0.3)',
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10, gap: 8, flexWrap: 'wrap' }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#2dd4bf' }}>
                  🎵 {L('TikTok Auto-Publisher (Content Posting API v2)', 'TikTok অটো-ভিডিও ও পোস্টার পাবলিশার')}
                </div>
                <span style={{
                  fontSize: 10.5, fontWeight: 800, padding: '2px 9px', borderRadius: 99,
                  background: tiktokConnected ? 'rgba(16,185,129,0.2)' : 'rgba(255,255,255,0.06)',
                  color: tiktokConnected ? '#34d399' : '#94a3b8',
                }}>
                  {tiktokConnected ? `● Connected${tiktokUsername ? ` (@${tiktokUsername})` : ''}` : L('Not Connected', 'কানেক্ট নেই')}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                <div>
                  <label style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 4 }}>TikTok Client Key</label>
                  <input
                    value={cfg.tiktokClientKey || ''}
                    onChange={(e) => setCfg({ ...cfg, tiktokClientKey: e.target.value })}
                    placeholder="awxxxxxxxxxxxx"
                    style={inputLuxury}
                  />
                </div>
                <div>
                  <label style={{ fontSize: 11, color: '#94a3b8', fontWeight: 700, display: 'block', marginBottom: 4 }}>TikTok Client Secret</label>
                  <input
                    type="password"
                    value={cfg.tiktokClientSecret || ''}
                    onChange={(e) => setCfg({ ...cfg, tiktokClientSecret: e.target.value })}
                    placeholder={cfg.hasTiktokSecret ? '•••••• (Saved)' : 'Paste Client Secret'}
                    style={inputLuxury}
                  />
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 10 }}>
                {([
                  ['inbox_draft', '📥 Draft / Inbox Mode (Works Day 1 — No Audit)'],
                  ['direct_public', '🚀 Direct Public Post (After TikTok Audit)'],
                ] as const).map(([mKey, mLbl]) => (
                  <button
                    type="button"
                    key={mKey}
                    onClick={() => setCfg({ ...cfg, tiktokPostMode: mKey })}
                    style={{
                      padding: '8px 10px', borderRadius: 9, fontSize: 11, fontWeight: 700, cursor: 'pointer', textAlign: 'left',
                      background: (cfg.tiktokPostMode || 'inbox_draft') === mKey ? 'rgba(45,212,191,0.16)' : 'rgba(0,0,0,0.28)',
                      border: (cfg.tiktokPostMode || 'inbox_draft') === mKey ? '1px solid rgba(45,212,191,0.55)' : '1px solid rgba(255,255,255,0.08)',
                      color: (cfg.tiktokPostMode || 'inbox_draft') === mKey ? '#5eead4' : '#94a3b8',
                    }}
                  >
                    {mLbl}
                  </button>
                ))}
              </div>

              {tiktokRedirectUri && (
                <div style={{ fontSize: 11, color: '#94a3b8', marginBottom: 10, wordBreak: 'break-all' }}>
                  Redirect URI (paste in <code style={{ color: '#cbd5e1' }}>developers.tiktok.com</code>): <code style={{ color: '#5eead4' }}>{tiktokRedirectUri}</code>
                </div>
              )}

              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={handleConnectTikTok}
                  style={{
                    flex: 1, padding: '9px 12px', borderRadius: 10, border: 'none', cursor: 'pointer',
                    background: 'linear-gradient(135deg, #00f2ea 0%, #ff0050 100%)', color: '#09090f',
                    fontWeight: 900, fontSize: 12,
                  }}
                >
                  🎵 {tiktokConnected ? L('Reconnect TikTok Account', 'আবার TikTok কানেক্ট করুন') : L('Connect TikTok Account (OAuth)', 'TikTok অ্যাকাউন্ট কানেক্ট করুন')}
                </button>
                {tiktokConnected && (
                  <button
                    type="button"
                    onClick={handleDisconnectTikTok}
                    style={{
                      padding: '9px 12px', borderRadius: 10, cursor: 'pointer',
                      background: 'rgba(239,68,68,0.14)', border: '1px solid rgba(239,68,68,0.4)', color: '#fca5a5',
                      fontWeight: 800, fontSize: 12,
                    }}
                  >
                    {L('Disconnect', 'ডিসকানেক্ট')}
                  </button>
                )}
              </div>
            </div>

            <button
              onClick={() => {
                const parsedTimes = timesInput.split(',').map((s) => s.trim());
                if (parsedTimes.some((t) => !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(t)) || new Set(parsedTimes).size !== parsedTimes.length) { showToast('err', L('Use unique valid 24-hour times', 'সঠিক এবং আলাদা ২৪-ঘণ্টার সময় দিন')); return; }
                saveConfigPatch({
                  ...cfg,
                  scheduleTimesDhaka: parsedTimes.length > 0 ? parsedTimes : cfg.scheduleTimesDhaka,
                }, L('✅ All Content Studio settings saved!', '✅ Content Studio-এর সব সেটিংস সেভ হয়েছে!'));
              }}
              style={{
                width: '100%', padding: '12px 16px', borderRadius: 12, border: 'none', cursor: 'pointer',
                background: 'linear-gradient(135deg, #f5d78e 0%, #c084fc 100%)', color: '#09090f',
                fontWeight: 900, fontSize: 13.5, boxShadow: '0 8px 22px rgba(192,132,252,0.28)',
              }}
            >
              💾 {L('Save All Studio Settings', 'সব সেটিংস সেভ করুন')}
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          FULL-SIZE LIGHTBOX PREVIEW MODAL
         ===================================================================== */}
      {lightboxItem && (
        <div
          onClick={() => setLightboxItem(null)}
          style={{
            position: 'fixed', inset: 0, zIndex: 9999,
            background: 'rgba(5, 6, 12, 0.88)', backdropFilter: 'blur(10px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              maxWidth: 880, width: '100%', borderRadius: 18, overflow: 'hidden',
              background: '#0e101c', border: '1px solid rgba(245,215,142,0.35)',
              display: 'grid', gridTemplateColumns: 'minmax(260px, 1.15fr) minmax(240px, 1fr)',
            }}
          >
            <div style={{ background: '#05060b', display: 'grid', placeItems: 'center', maxHeight: '82vh' }}>
              <img src={lightboxItem.mediaUrl} alt={lightboxItem.productName} style={{ width: '100%', height: '100%', maxHeight: '82vh', objectFit: 'contain' }} />
            </div>
            <div style={{ padding: 20, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 12 }}>
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <span style={{ fontSize: 13, fontWeight: 900, color: '#f5d78e' }}>✨ {lightboxItem.angleLabel}</span>
                  <button
                    onClick={() => setLightboxItem(null)}
                    style={{ background: 'rgba(255,255,255,0.08)', border: 'none', color: '#fff', borderRadius: 8, padding: '4px 10px', cursor: 'pointer', fontWeight: 800 }}
                  >✕</button>
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginBottom: 10 }}>
                  {lightboxItem.productName} {lightboxItem.productPrice > 0 ? `· ৳${lightboxItem.productPrice}` : ''}
                </div>
                <div style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.6, whiteSpace: 'pre-wrap', maxHeight: '50vh', overflowY: 'auto' }}>
                  {editingCaptions[lightboxItem.id] ?? lightboxItem.caption}
                </div>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {lightboxItem.status !== 'published' && (
                  <button
                    onClick={() => { setLightboxItem(null); handlePublish(lightboxItem.id); }}
                    style={{ flex: 1, padding: '10px 14px', borderRadius: 10, border: 'none', background: 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
                  >
                    🚀 {L('Publish Now', 'এখনই পাবলিশ করুন')}
                  </button>
                )}
                <a
                  href={lightboxItem.mediaUrl}
                  download
                  style={{ padding: '10px 14px', borderRadius: 10, background: 'rgba(245,215,142,0.16)', border: '1px solid rgba(245,215,142,0.4)', color: '#f5d78e', fontWeight: 800, textDecoration: 'none', fontSize: 12.5 }}
                >
                  ⬇️ Download
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ContentStudioAdmin;
