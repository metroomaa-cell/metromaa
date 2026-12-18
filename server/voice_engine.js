import { existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, statSync, renameSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const ALLOWED_VOICES = ['Leda', 'Kore', 'Aoede', 'Zephyr', 'Puck', 'Charon', 'Fenrir'];

function normalizeVoiceName(v) {
  const s = String(v || '').trim().toLowerCase();
  return ALLOWED_VOICES.find((x) => x.toLowerCase() === s) || '';
}

const DEFAULT_VOICE_CONFIG = {
  autoVoiceMode: 'smart', // 'smart' (Auto Brain) | 'always' | 'mirror' | 'off'
  voiceName: '', // '' = always sync live with Saika Calling's exact voice (default Leda)
  style: 'Warm conversational Bangladeshi Bengali; natural rhythm, brief pauses, clear pronunciation, steady friendly tone. Avoid over-enunciation and ad-like delivery.',
  autoPlayOnWeb: true,
  enableWebChat: true,
  enableWhatsApp: true,
  enableOmnichannel: true,
  maxChars: 380,
};

const inFlightTts = new Map(); // cacheKey -> Promise<result>
const inFlightWav = new Map(); // hash -> Promise<{ ok, error? }>
let ffmpegChecked = false;
let ffmpegAvailable = false;

export function hasFfmpeg() {
  if (ffmpegChecked) return ffmpegAvailable;
  ffmpegChecked = true;
  try {
    execFileSync('ffmpeg', ['-version'], { timeout: 4000, stdio: 'ignore' });
    ffmpegAvailable = true;
  } catch (_) {
    ffmpegAvailable = false;
  }
  return ffmpegAvailable;
}

function getVoiceConfigPath(dataDir) {
  if (!existsSync(dataDir)) mkdirSync(dataDir, { recursive: true });
  return join(dataDir, 'voice_config.json');
}

export function loadVoiceConfig(dataDir, getSaikaCallingVoice) {
  let cfg = { ...DEFAULT_VOICE_CONFIG };
  try {
    const fp = getVoiceConfigPath(dataDir);
    if (existsSync(fp)) {
      const parsed = JSON.parse(readFileSync(fp, 'utf8'));
      if (parsed && typeof parsed === 'object') {
        cfg = { ...cfg, ...parsed };
        if (cfg.style === 'warm, polite, friendly, and natural') cfg.style = DEFAULT_VOICE_CONFIG.style;
      }
    }
  } catch (_) {}
  // Resolve effective voice: empty voiceName always tracks Saika Calling's live voice
  const callingVoice = (() => {
    try {
      const v = typeof getSaikaCallingVoice === 'function' ? normalizeVoiceName(getSaikaCallingVoice()) : '';
      return v || 'Leda';
    } catch (_) {
      return 'Leda';
    }
  })();
  cfg.callingVoice = callingVoice;
  const savedVoice = normalizeVoiceName(cfg.voiceName);
  cfg.effectiveVoice = savedVoice || callingVoice;
  return cfg;
}

export function saveVoiceConfig(dataDir, patch = {}, getSaikaCallingVoice) {
  const cur = loadVoiceConfig(dataDir, getSaikaCallingVoice);
  const rawVoice = patch.voiceName !== undefined ? String(patch.voiceName || '').trim() : cur.voiceName;
  const normVoice = normalizeVoiceName(rawVoice);
  const next = {
    autoVoiceMode: ['off', 'mirror', 'smart', 'always'].includes(patch.autoVoiceMode) ? patch.autoVoiceMode : cur.autoVoiceMode,
    voiceName: rawVoice === '' ? '' : (normVoice || cur.voiceName),
    style: typeof patch.style === 'string' && patch.style.trim() ? patch.style.trim().slice(0, 140) : cur.style,
    autoPlayOnWeb: patch.autoPlayOnWeb !== undefined ? Boolean(patch.autoPlayOnWeb) : cur.autoPlayOnWeb,
    enableWebChat: patch.enableWebChat !== undefined ? Boolean(patch.enableWebChat) : cur.enableWebChat,
    enableWhatsApp: patch.enableWhatsApp !== undefined ? Boolean(patch.enableWhatsApp) : cur.enableWhatsApp,
    enableOmnichannel: patch.enableOmnichannel !== undefined ? Boolean(patch.enableOmnichannel) : cur.enableOmnichannel,
    maxChars: Math.max(120, Math.min(700, Number(patch.maxChars || cur.maxChars || 380))),
  };
  writeFileSync(getVoiceConfigPath(dataDir), JSON.stringify(next, null, 2), 'utf8');
  return loadVoiceConfig(dataDir, getSaikaCallingVoice);
}

/**
 * Strip markdown, raw URLs, and emojis so Saika speaks clean, natural Bengali/English
 */
export function cleanTextForSpeech(rawText, maxChars = 380) {
  let s = String(rawText || '')
    // Convert markdown links first so label stays readable
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/[*_`~#>]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/৳\s*([0-9০-৯,.]+)\s*(টাকা)/g, '$1 $2')
    .replace(/৳\s*([0-9০-৯,.]+)/g, '$1 টাকা')
    .replace(/\b(?:tk|taka|bdt)\.?\s*([0-9০-৯,.]+)\s*(টাকা)/gi, '$1 $2')
    .replace(/\b(?:tk|taka|bdt)\.?\s*([0-9০-৯,.]+)/gi, '$1 টাকা')
    .replace(/([0-9০-৯,.]+)\s*(?:tk|bdt)\b/gi, '$1 টাকা')
    .replace(/টাকা\s+টাকা/g, 'টাকা')
    .replace(/[•▪▫▪|]/g, ', ')
    .replace(/\n+/g, '। ')
    .replace(/।\s*।+/g, '। ')
    .replace(/\s+/g, ' ')
    .trim();

  if (s.length > maxChars) {
    const slice = s.slice(0, maxChars);
    const lastStop = Math.max(
      slice.lastIndexOf('।'),
      slice.lastIndexOf('.'),
      slice.lastIndexOf('?'),
      slice.lastIndexOf('!')
    );
    s = lastStop > 80 ? slice.slice(0, lastStop + 1).trim() : slice.trim();
  }
  return s;
}

const TINY_ACK_RE = /^[\s.,!?👍👌🙏❤️🥰😊🔥✨]*(?:ok+|okay|k|hm+|hmm+|hmmm+|yes|yep|yeah|no|nope|thx|thanks|thank you|tnx|ty|good|nice|fine|done|great|ji|jee|acha|accha|achha|thik ache|thik|bujhlam|bujhsi|ধন্যবাদ|জি|জ্বি|জ্বী|আচ্ছা|ওকে|হুম|হুঁ|হ্যাঁ|না|ঠিক আছে|বুঝলাম|বুঝছি)[\s.,!?👍👌🙏❤️🥰😊🔥✨]*$/i;

const OBJECTION_RE = /(?:দাম\s*বেশি|বেশি\s*দাম|কমা|কমাবেন|ডিসকাউন্ট|discount|অফার|offer|আসল|নকল|original|fake|authentic|duplicate|কাজ\s*করবে|ভালো\s*হবে|রেজাল্ট|result|সাইড\s*ইফেক্ট|side\s*effect|ক্ষতি|বিশ্বাস|trust|guarantee|গ্যারান্টি|ওয়ারেন্টি|অগ্রিম|advance|রিটার্ন|return|ক্যান্সেল|cancel|সমস্যা|ভয়|সন্দেহ|doubt|expensive|too\s*high|really\s*work|safe|নিরাপদ)/i;

const PRODUCT_EXPLAIN_RE = /(?:দাম\s*কত|কত\s*টাকা|price|ব্যবহার|কিভাবে\s*(?:ব্যবহার|খাব|লাগাব|অর্ডার)|how\s*to\s*(?:use|order)|ডেলিভারি|delivery|চার্জ|charge|উপকারিতা|benefits|ডিটেইলস|details|বিস্তারিত|অর্ডার\s*কর|কিনতে\s*চাই|নিতে\s*চাই|order|buy|ingredient|উপাদান|কয়\s*দিন|কতদিন|সাইজ|size|রং|color)/i;

/**
 * Saika AI Auto Brain Engine: decides WHEN to send a voice note vs text-only
 * so the customer is warmly convinced without feeling spammed.
 */
export function shouldSendAutoVoice({
  channel = 'web', // 'web' | 'whatsapp' | 'omnichannel'
  userText = '',
  aiText = '',
  isFirstMessage = false,
  customerSentVoice = false,
  orderCreated = false,
  cfg = DEFAULT_VOICE_CONFIG,
}) {
  const mode = cfg?.autoVoiceMode || 'smart';
  if (mode === 'off') return { send: false, reason: 'mode_off', style: cfg.style };

  if (channel === 'web' && !cfg.enableWebChat) return { send: false, reason: 'channel_off', style: cfg.style };
  if (channel === 'whatsapp' && !cfg.enableWhatsApp) return { send: false, reason: 'channel_off', style: cfg.style };
  if (channel === 'omnichannel' && !cfg.enableOmnichannel) return { send: false, reason: 'channel_off', style: cfg.style };

  const cleanAi = cleanTextForSpeech(aiText, cfg.maxChars || 380);
  if (!cleanAi) return { send: false, reason: 'empty_ai_text', style: cfg.style };

  const u = String(userText || '').trim();

  if (mode === 'always') {
    return { send: true, reason: 'always_on', style: cfg.style };
  }

  if (mode === 'mirror') {
    return customerSentVoice
      ? { send: true, reason: 'mirror_voice', style: 'Warm conversational Bangladeshi Bengali; natural rhythm, brief pauses, clear pronunciation, steady friendly tone.' }
      : { send: false, reason: 'mirror_skip_text', style: cfg.style };
  }

  // ---- SMART (Auto Brain Engine) ----
  // 1. Customer sent a voice note -> instant natural mirror!
  if (customerSentVoice) {
    return { send: true, reason: 'mirror_voice', style: 'Warm conversational Bangladeshi Bengali; natural rhythm, brief pauses, clear pronunciation, steady friendly tone.' };
  }

  // Keep short text replies voice-enabled only when mirroring an incoming voice note.
  if (cleanAi.length < 10) return { send: false, reason: 'short_text_only', style: cfg.style };

  // 2. Order confirmed -> warm thank-you + receive reminder (reduces RTO/returns!)
  if (orderCreated) {
    return { send: true, reason: 'order_confirmed', style: 'warm, grateful, reassuring, and cheerful' };
  }

  // 3. Skip tiny acknowledgements ("ok", "hm", "👍", "thanks", "জি") so we never spam
  if (u && TINY_ACK_RE.test(u) && !isFirstMessage) {
    return { send: false, reason: 'tiny_ack_skip', style: cfg.style };
  }

  // 4. First message / welcome hook -> builds instant human trust
  if (isFirstMessage) {
    return { send: true, reason: 'welcome_hook', style: 'warm, welcoming, polite, and smiling' };
  }

  // 5. Objection / doubt / price / safety -> empathetic convincing voice
  if (u && OBJECTION_RE.test(u)) {
    return { send: true, reason: 'objection_convince', style: 'calm, empathetic, confident, and reassuring' };
  }

  // 6. Product details / usage / price / order question OR rich explanation
  if ((u && PRODUCT_EXPLAIN_RE.test(u)) || cleanAi.length >= 140) {
    return { send: true, reason: 'product_explain', style: 'warm, clear, helpful, and enthusiastic' };
  }

  return { send: false, reason: 'short_text_only', style: cfg.style };
}

function getVoiceCacheDir(uploadsDir) {
  const dir = join(uploadsDir, 'voice_cache');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}

function convertAudioWithFfmpeg(inputPath, outputPath, format = 'mp3') {
  if (!hasFfmpeg()) throw new Error('ffmpeg is not installed on this server');
  const args = format === 'ogg'
    ? ['-loglevel', 'error', '-y', '-i', inputPath, '-vn', '-c:a', 'libopus', '-b:a', '32k', '-ar', '48000', '-ac', '1', outputPath]
    : ['-loglevel', 'error', '-y', '-i', inputPath, '-vn', '-c:a', 'libmp3lame', '-b:a', '64k', '-ar', '24000', '-ac', '1', outputPath];
  execFileSync('ffmpeg', args, { timeout: 20000 });
}

function probeDurationSec(filePath) {
  try {
    const out = execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', filePath,
    ], { timeout: 5000, encoding: 'utf8' });
    const n = parseFloat(String(out || '').trim());
    return Number.isFinite(n) ? Math.max(1, Math.round(n)) : null;
  } catch (_) {
    return null;
  }
}

function extractAudioBase64(data) {
  if (!data || typeof data !== 'object') return '';
  if (data.output_audio?.data) return data.output_audio.data;
  if (Array.isArray(data.steps)) {
    for (const step of data.steps) {
      if (Array.isArray(step?.content)) {
        const hit = step.content.find((c) => c && (c.type === 'audio' || String(c.mime_type || '').startsWith('audio/')) && c.data);
        if (hit?.data) return hit.data;
      }
      if (step?.data && String(step.mime_type || '').startsWith('audio/')) return step.data;
    }
  }
  if (Array.isArray(data.outputs)) {
    const hit = data.outputs.find((o) => o && o.data);
    if (hit?.data) return hit.data;
  }
  return '';
}

async function fetchGeminiTtsWav({ clean, apiKey, apiKeys = [], voice, style }) {
  const keys = [...new Set([
    ...(Array.isArray(apiKeys) ? apiKeys : []),
    apiKey,
  ].map((k) => String(k || '').trim()).filter(Boolean))];
  if (!keys.length) return { ok: false, status: 0, error: 'Gemini API key missing' };

  // Primary high-quality model + fast Lite failover on 503/high-demand (both use exact same Leda voice!)
  const models = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'];
  let lastErr = 'TTS synthesis failed';
  let lastStatus = 0;

  for (const model of models) {
    for (let ki = 0; ki < Math.min(keys.length, 3); ki++) {
      const k = keys[ki];
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 14000);
      try {
        const res = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': k,
          },
          signal: ctrl.signal,
          body: JSON.stringify({
            model,
            input: [{
              type: 'user_input',
              content: [{
                type: 'text',
                text: clean,
                annotations: [{
                  type: 'speech_metadata',
                  style: style || 'warm, polite, friendly, and natural',
                }],
              }],
            }],
            response_format: { type: 'audio', mime_type: 'audio/wav' },
            generation_config: {
              speech_config: [{ voice: voice || 'Leda' }],
            },
          }),
        });
        const data = await res.json().catch(() => ({}));
        const b64 = extractAudioBase64(data);
        if (res.ok && b64) {
          return { ok: true, buffer: Buffer.from(b64, 'base64'), model };
        }
        lastStatus = res.status;
        lastErr = data?.error?.message || `TTS failed (${res.status})`;
        // If 503/overloaded, move directly to the faster fallback model (unless another key may help on 429)
        if (res.status === 503 || /high demand|unavailable|overloaded/i.test(lastErr)) {
          break;
        }
        if (res.status !== 429 && res.status !== 403 && res.status !== 401) {
          break;
        }
      } catch (err) {
        lastErr = String(err?.message || err);
        lastStatus = 0;
      } finally {
        clearTimeout(timer);
      }
    }
  }
  return { ok: false, status: lastStatus, error: lastErr };
}

async function ensureCachedWav({ hash, wavPath, clean, apiKey, apiKeys, voice, style }) {
  if (existsSync(wavPath) && statSync(wavPath).size >= 1000) return { ok: true };
  if (inFlightWav.has(hash)) return inFlightWav.get(hash);
  const p = (async () => {
    try {
      const tts = await fetchGeminiTtsWav({ clean, apiKey, apiKeys, voice, style });
      if (!tts.ok || !tts.buffer) return { ok: false, error: tts.error || 'TTS synthesis failed' };
      const tmpWav = `${wavPath}.tmp.${process.pid}.${Math.random().toString(36).slice(2, 6)}`;
      writeFileSync(tmpWav, tts.buffer);
      try {
        renameSync(tmpWav, wavPath);
      } catch (_) {
        try { unlinkSync(tmpWav); } catch (__) {}
      }
      return { ok: true, model: tts.model };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    } finally {
      inFlightWav.delete(hash);
    }
  })();
  inFlightWav.set(hash, p);
  return p;
}

/**
 * Generate natural human-sounding Bengali/English voice message via Gemini 3.8 Flash TTS
 * with SHA-256 disk caching + in-flight deduplication.
 */
export async function synthesizeSaikaVoice({
  text,
  apiKey,
  apiKeys = [],
  voice = 'Leda',
  style = 'Warm conversational Bangladeshi Bengali; natural rhythm, brief pauses, clear pronunciation, steady friendly tone. Avoid over-enunciation and ad-like delivery.',
  format = 'mp3', // 'mp3' (Web Chat / Messenger / IG) | 'ogg' (WhatsApp PTT)
  uploadsDir,
  maxChars = 380,
}) {
  const clean = cleanTextForSpeech(text, maxChars);
  if (!clean || clean.length < 2) return { ok: false, error: 'Empty text for speech' };
  const hasAnyKey = Boolean(apiKey || (Array.isArray(apiKeys) && apiKeys.some(Boolean)));
  if (!hasAnyKey) return { ok: false, error: 'Gemini API key missing' };
  if (!uploadsDir) return { ok: false, error: 'uploadsDir missing' };
  if (!hasFfmpeg()) return { ok: false, error: 'ffmpeg unavailable' };

  const safeVoice = normalizeVoiceName(voice) || 'Leda';
  const safeStyle = String(style || DEFAULT_VOICE_CONFIG.style).trim();
  const cacheDir = getVoiceCacheDir(uploadsDir);
  const hash = createHash('sha256').update(`${safeVoice}|${safeStyle}|${clean}`).digest('hex').slice(0, 20);
  const ext = format === 'ogg' ? 'ogg' : 'mp3';
  const outName = `tts_${hash}.${ext}`;
  const outPath = join(cacheDir, outName);
  const wavPath = join(cacheDir, `tts_${hash}.wav`);

  if (existsSync(outPath) && statSync(outPath).size > 400) {
    return {
      ok: true,
      cached: true,
      voice: safeVoice,
      url: `/uploads/voice_cache/${outName}`,
      filePath: outPath,
      mimeType: ext === 'ogg' ? 'audio/ogg; codecs=opus' : 'audio/mpeg',
      spokenText: clean,
      durationSec: probeDurationSec(outPath),
    };
  }

  const dedupeKey = `${hash}:${ext}`;
  if (inFlightTts.has(dedupeKey)) {
    return inFlightTts.get(dedupeKey);
  }

  const job = (async () => {
    try {
      // Reuse cached WAV atomically if we already synthesized this phrase for another format (e.g. mp3 -> ogg)
      const wavRes = await ensureCachedWav({ hash, wavPath, clean, apiKey, apiKeys, voice: safeVoice, style: safeStyle });
      if (!wavRes.ok) {
        return { ok: false, error: wavRes.error || 'TTS synthesis failed' };
      }

      convertAudioWithFfmpeg(wavPath, outPath, ext);
      if (!existsSync(outPath) || statSync(outPath).size < 400) {
        return { ok: false, error: 'Audio conversion failed' };
      }
      return {
        ok: true,
        cached: false,
        voice: safeVoice,
        url: `/uploads/voice_cache/${outName}`,
        filePath: outPath,
        mimeType: ext === 'ogg' ? 'audio/ogg; codecs=opus' : 'audio/mpeg',
        spokenText: clean,
        durationSec: probeDurationSec(outPath),
      };
    } catch (err) {
      return { ok: false, error: String(err?.message || err) };
    } finally {
      inFlightTts.delete(dedupeKey);
    }
  })();

  inFlightTts.set(dedupeKey, job);
  return job;
}

/**
 * 1-line helper used by Web Chat, WhatsApp, and Omnichannel AI replies.
 * Never throws; returns null if Auto Brain skips or TTS fails.
 */
export async function generateAutoVoiceIfEligible({
  dataDir,
  uploadsDir,
  apiKey,
  apiKeys = [],
  getSaikaCallingVoice,
  channel = 'web',
  format = 'mp3',
  userText = '',
  aiText = '',
  isFirstMessage = false,
  customerSentVoice = false,
  orderCreated = false,
}) {
  try {
    const cfg = loadVoiceConfig(dataDir, getSaikaCallingVoice);
    const decision = shouldSendAutoVoice({
      channel,
      userText,
      aiText,
      isFirstMessage,
      customerSentVoice,
      orderCreated,
      cfg,
    });
    if (!decision.send) return null;

    const out = await synthesizeSaikaVoice({
      text: aiText,
      apiKey,
      apiKeys,
      voice: cfg.effectiveVoice,
      style: decision.style || cfg.style,
      format,
      uploadsDir,
      maxChars: cfg.maxChars,
    });
    if (!out.ok) {
      console.warn(`[Saika Voice][${channel}] Skipped (${decision.reason}):`, out.error);
      return null;
    }
    return {
      ...out,
      reason: decision.reason,
      autoPlayOnWeb: Boolean(cfg.autoPlayOnWeb),
    };
  } catch (err) {
    console.warn(`[Saika Voice][${channel}] Unexpected error:`, err?.message || err);
    return null;
  }
}

/**
 * Save a browser-recorded voice note (webm/ogg/mp4/wav) and convert cleanly via ffmpeg
 */
export function saveRecordedVoice({ dataUrl, format = 'mp3', uploadsDir, prefix = 'rec' }) {
  try {
    if (!hasFfmpeg()) return { ok: false, error: 'ffmpeg is not installed on this server' };
    const match = String(dataUrl || '').match(/^data:(audio\/[a-zA-Z0-9.+-]+|video\/webm)(?:;[^,]*)?;base64,(.+)$/i);
    if (!match) return { ok: false, error: 'Invalid audio data' };
    const buf = Buffer.from(match[2], 'base64');
    if (buf.length < 200) return { ok: false, error: 'Recording too short' };
    if (buf.length > 5 * 1024 * 1024) return { ok: false, error: 'Recording exceeds 5MB limit' };

    const cacheDir = getVoiceCacheDir(uploadsDir);
    const stamp = `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const tmpIn = join(cacheDir, `${stamp}.tmp`);
    const ext = format === 'ogg' ? 'ogg' : 'mp3';
    const outName = `${stamp}.${ext}`;
    const outPath = join(cacheDir, outName);

    writeFileSync(tmpIn, buf);
    try {
      convertAudioWithFfmpeg(tmpIn, outPath, ext);
    } finally {
      try { unlinkSync(tmpIn); } catch (_) {}
    }

    if (!existsSync(outPath) || statSync(outPath).size < 200) {
      return { ok: false, error: 'Failed to encode recording' };
    }
    return {
      ok: true,
      url: `/uploads/voice_cache/${outName}`,
      filePath: outPath,
      mimeType: ext === 'ogg' ? 'audio/ogg; codecs=opus' : 'audio/mpeg',
      size: statSync(outPath).size,
      durationSec: probeDurationSec(outPath),
    };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

export function registerVoiceRoutes(app, {
  adminAuth,
  getPersistentDataDirectory,
  getGeminiApiKey,
  getGeminiApiKeys,
  getSaikaCallingVoice,
  uploadsDir,
}) {
  const resolveKeys = () => {
    const list = typeof getGeminiApiKeys === 'function' ? getGeminiApiKeys() : [];
    const one = typeof getGeminiApiKey === 'function' ? getGeminiApiKey() : '';
    return { apiKey: one, apiKeys: Array.isArray(list) ? list : [] };
  };
  // Public voice config for storefront chat widget
  app.get('/api/voice/config', (_req, res) => {
    const cfg = loadVoiceConfig(getPersistentDataDirectory(), getSaikaCallingVoice);
    res.json({
      ok: true,
      autoVoiceMode: cfg.enableWebChat ? cfg.autoVoiceMode : 'off',
      autoPlayOnWeb: cfg.autoPlayOnWeb,
      voiceName: cfg.effectiveVoice,
    });
  });

  // Admin full voice config read/write
  app.get('/api/admin/voice/config', adminAuth, (_req, res) => {
    const cfg = loadVoiceConfig(getPersistentDataDirectory(), getSaikaCallingVoice);
    res.json({ ok: true, config: cfg, ffmpegAvailable: hasFfmpeg(), allowedVoices: ALLOWED_VOICES });
  });

  app.post('/api/admin/voice/config', adminAuth, (req, res) => {
    const saved = saveVoiceConfig(getPersistentDataDirectory(), req.body || {}, getSaikaCallingVoice);
    res.json({ ok: true, config: saved });
  });

  // Admin: 1-click Test Voice using Saika Calling's exact voice
  app.post('/api/admin/voice/test', adminAuth, async (req, res) => {
    try {
      const cfg = loadVoiceConfig(getPersistentDataDirectory(), getSaikaCallingVoice);
      const sample = String(req.body?.text || '').trim()
        || 'আসসালামু আলাইকুম! আমি সাইকা বলছি। আপনি কোন প্রোডাক্টটি সম্পর্কে জানতে বা অর্ডার করতে চাচ্ছেন বলুন, আমি এখনই সাহায্য করছি।';
      const voice = String(req.body?.voice || cfg.effectiveVoice || 'Leda');
      const { apiKey, apiKeys } = resolveKeys();
      const out = await synthesizeSaikaVoice({
        text: sample,
        apiKey,
        apiKeys,
        voice,
        style: 'warm, welcoming, polite, and smiling',
        format: req.body?.format === 'ogg' ? 'ogg' : 'mp3',
        uploadsDir,
        maxChars: cfg.maxChars,
      });
      if (!out.ok) return res.status(400).json(out);
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: err?.message || 'Test TTS error' });
    }
  });

  // Admin: generate Saika AI voice message from text (1-click TTS)
  app.post('/api/admin/voice/tts', adminAuth, async (req, res) => {
    try {
      const text = String(req.body?.text || '').trim();
      const format = req.body?.format === 'ogg' ? 'ogg' : 'mp3';
      const cfg = loadVoiceConfig(getPersistentDataDirectory(), getSaikaCallingVoice);
      const voice = String(req.body?.voice || cfg.effectiveVoice || 'Leda');
      const style = String(req.body?.style || cfg.style);
      const { apiKey, apiKeys } = resolveKeys();
      const out = await synthesizeSaikaVoice({ text, apiKey, apiKeys, voice, style, format, uploadsDir, maxChars: cfg.maxChars });
      if (!out.ok) return res.status(400).json(out);
      res.json(out);
    } catch (err) {
      res.status(500).json({ ok: false, error: err?.message || 'TTS error' });
    }
  });

  // Admin: upload staff-recorded mic voice note
  app.post('/api/admin/voice/upload', adminAuth, (req, res) => {
    const format = req.body?.format === 'ogg' ? 'ogg' : 'mp3';
    const out = saveRecordedVoice({ dataUrl: req.body?.dataUrl, format, uploadsDir, prefix: 'staff' });
    if (!out.ok) return res.status(400).json(out);
    res.json(out);
  });

  // Public (storefront visitor): upload visitor-recorded mic voice note
  app.post('/api/voice/upload-public', (req, res) => {
    const out = saveRecordedVoice({ dataUrl: req.body?.dataUrl, format: 'mp3', uploadsDir, prefix: 'vis' });
    if (!out.ok) return res.status(400).json(out);
    res.json({ ok: true, url: out.url, durationSec: out.durationSec, mimeType: out.mimeType });
  });
}
