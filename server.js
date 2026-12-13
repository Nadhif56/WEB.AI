require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');
const auth = require('./auth');
const adminApi = require('./admin-api');
const accountApi = require('./account-api');
const { AppsScriptError, callAppsScript } = require('./apps-script-client');
const { filterModels, hasFeature, modelAllowed, normalizePlan } = require('./plans');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = __dirname;
const PUBLIC_FILES = new Set([
  'auth.css',
  'auth-client.js',
  'admin.css',
  'admin.js',
  'admin.html',
  'change-password.html',
  'change-password.js',
  'home.html',
  'index.html',
  'landing.css',
  'landing.js',
  'login.html',
  'login.js',
  'site-config.js',
  'script.js',
  'style.css',
  'public/images/coding.svg',
  'public/images/favicon.svg',
  'public/images/hero-chat.svg',
  'public/images/ideas.svg',
  'public/images/writing.svg'
]);
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-lite-image';
const GEMINI_MAX_OUTPUT_TOKENS = Number(process.env.GEMINI_MAX_OUTPUT_TOKENS) || 65536;
const MAX_REQUEST_BYTES = 50 * 1024 * 1024;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'openai/gpt-oss-120b';
const GROQ_MAX_OUTPUT_TOKENS = Number(process.env.GROQ_MAX_OUTPUT_TOKENS) || 32768;

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(JSON.stringify(payload));
}

function requestJson(requestUrl, headers = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(requestUrl);
    const transport = url.protocol === 'https:' ? https : http;
    const req = transport.request(url, { method: 'GET', headers }, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        let data;
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          reject(new Error('Provider mengembalikan respons model yang tidak valid.'));
          return;
        }

        if (res.statusCode >= 400) {
          const message = data?.error?.message || data?.error || `HTTP ${res.statusCode}`;
          const error = new Error(typeof message === 'string' ? message : `HTTP ${res.statusCode}`);
          error.statusCode = res.statusCode;
          reject(error);
          return;
        }
        resolve(data);
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error('Waktu tunggu untuk mengambil daftar model habis.')));
    req.on('error', reject);
    req.end();
  });
}

function postGeminiJson(requestUrl, payload) {
  return new Promise((resolve, reject) => {
    if (!GEMINI_API_KEY) {
      reject(new Error('GEMINI_API_KEY belum diatur di environment.'));
      return;
    }

    const body = JSON.stringify(payload);
    const req = https.request(new URL(requestUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        'x-goog-api-key': GEMINI_API_KEY
      }
    }, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        let data;
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          reject(new Error('Gemini mengembalikan respons JSON yang tidak valid.'));
          return;
        }

        if (res.statusCode >= 400) {
          const error = new Error(data?.error?.message || `HTTP ${res.statusCode}`);
          error.statusCode = res.statusCode;
          reject(error);
          return;
        }
        resolve(data);
      });
    });

    req.setTimeout(120000, () => req.destroy(new Error('Permintaan Gemini kehabisan waktu.')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function getAvailableModels(provider) {
  if (provider === 'groq') {
    if (!GROQ_API_KEY) throw new Error('GROQ_API_KEY belum diatur di .env.');
    let models = [];
    try {
      const data = await requestJson('https://api.groq.com/openai/v1/models', {
        Authorization: `Bearer ${GROQ_API_KEY}`
      });
      models = (data.data || [])
        .map((model) => ({ id: String(model.id || ''), name: String(model.id || '') }))
        .filter((model) => model.id && !/whisper|tts|guard|safeguard/i.test(model.id));
    } catch {
      models = [];
    }
    if (!models.some((model) => model.id === GROQ_MODEL)) {
      models.unshift({ id: GROQ_MODEL, name: GROQ_MODEL });
    }
    models.sort((a, b) => a.name.localeCompare(b.name));
    return { models, defaultModel: GROQ_MODEL };
  }

  if (provider !== 'gemini') throw new Error('Provider hanya mendukung Gemini atau Groq.');
  if (!GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum diatur di .env.');

  const data = await requestJson('https://generativelanguage.googleapis.com/v1beta/models', {
    'x-goog-api-key': GEMINI_API_KEY
  });
  const models = (data.models || [])
    .filter((model) => (model.supportedGenerationMethods || []).includes('generateContent'))
    .map((model) => {
      const id = String(model.name || '').replace(/^models\//, '');
      return { id, name: model.displayName || id };
    })
    .filter((model) => model.id && /gemini/i.test(model.id));

  models.sort((a, b) => a.name.localeCompare(b.name));
  const defaultModel = models.some((model) => model.id === GEMINI_MODEL)
    ? GEMINI_MODEL
    : (models[0]?.id || '');
  return { models, defaultModel };
}

function isTransientProviderError(error) {
  const statusCode = Number(error?.statusCode);
  if (/quota exceeded|billing|limit:\s*0/i.test(error?.message || '')) return false;
  return [408, 429, 502, 503, 504].includes(statusCode) ||
    /high demand|temporar(?:y|ily)|overload(?:ed)?|rate.?limit|capacity|resource_exhausted/i.test(error?.message || '');
}

async function retryTransientRequest(request, attempts = 3) {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await request();
    } catch (error) {
      if (!isTransientProviderError(error) || attempt === attempts - 1) {
        if (isTransientProviderError(error)) {
          const busyError = new Error('AI sedang sibuk karena permintaan tinggi. Coba lagi sebentar.');
          busyError.statusCode = 503;
          throw busyError;
        }
        throw error;
      }

      await new Promise((resolve) => setTimeout(resolve, 700 * (attempt + 1)));
    }
  }

  throw new Error('Gagal menghubungi AI provider.');
}

function serveStaticFile(res, filePath) {
  const safePath = path.normalize(filePath).replace(/\\/g, '/').replace(/^\.(?:\/|\\)?/, '');
  const isUpload = /^public\/uploads\/[a-f0-9-]{36}\.(?:jpg|png|webp)$/.test(safePath);
  if (!PUBLIC_FILES.has(safePath) && !isUpload) {
    sendJson(res, 404, { error: 'File not found' });
    return;
  }
  const finalPath = path.join(PUBLIC_DIR, safePath);

  fs.readFile(finalPath, (err, data) => {
    if (err) {
      sendJson(res, 404, { error: 'File not found' });
      return;
    }

    const ext = path.extname(finalPath).toLowerCase();
    const mimeTypes = {
      '.html': 'text/html; charset=utf-8',
      '.css': 'text/css; charset=utf-8',
      '.js': 'application/javascript; charset=utf-8',
      '.json': 'application/json; charset=utf-8',
      '.svg': 'image/svg+xml',
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.ico': 'image/x-icon'
    };

    res.writeHead(200, {
      'Content-Type': mimeTypes[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin'
    });
    res.end(data);
  });
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_REQUEST_BYTES) {
        reject(new Error('Request too large'));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });

    req.on('error', reject);
  });
}

const AI_LEVEL_CONFIG = {
  low: {
    temperature: 0.4,
    instruction: 'Level AI: Low (Cepat & Ringkas). Jawab langsung ke inti permasalahan secara singkat, padat, dan jelas tanpa bertele-tele.'
  },
  medium: {
    temperature: 0.7,
    instruction: 'Level AI: Medium (Seimbang). Berikan jawaban yang terstruktur, jelas, dan cukup detail sesuai kebutuhan pengguna.'
  },
  high: {
    temperature: 0.75,
    instruction: 'Level AI: High (Mendalam). Berikan analisis mendalam, pertimbangkan berbagai sudut pandang, serta sertakan langkah atau contoh konkret yang lengkap.'
  },
  ultra: {
    temperature: 0.85,
    instruction: 'Level AI: Ultra (Maksimal & Komprehensif). Berikan penalaran paling mendalam, arsitektur menyeluruh, penanganan edge-case, dan solusi tingkat lanjut yang tuntas.'
  }
};

function normalizeAiLevel(level) {
  const key = String(level || '').toLowerCase();
  return Object.prototype.hasOwnProperty.call(AI_LEVEL_CONFIG, key) ? key : 'medium';
}

async function makeGeminiRequest(messages, model = GEMINI_MODEL, aiLevel = 'medium') {
  if (!GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum diatur di environment.');

  const levelConfig = AI_LEVEL_CONFIG[normalizeAiLevel(aiLevel)];
  const systemInstruction = messages
    .filter((message) => message.role === 'system')
    .map((message) => String(message.content || ''))
    .filter(Boolean)
    .join('\n\n');
  const contents = messages
    .filter((message) => message.role !== 'system')
    .map((message) => {
      const parts = [];
      let textContent = message.content ? String(message.content) : '';
      if (message.file?.textContent) {
        const fileName = message.file.name || 'lampiran.txt';
        textContent = `${textContent ? `${textContent}\n\n` : ''}[Lampiran File: ${fileName}]\n\`\`\`\n${String(message.file.textContent)}\n\`\`\``;
      }
      if (textContent) parts.push({ text: textContent });
      if (message.image?.data) {
        const match = String(message.image.data).match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          parts.push({
            inline_data: {
              mime_type: message.image.mimeType || match[1],
              data: match[2]
            }
          });
        }
      }
      if (message.file?.data) {
        const match = String(message.file.data).match(/^data:([^;]+);base64,(.+)$/);
        if (match) {
          parts.push({
            inline_data: {
              mime_type: message.file.mimeType || match[1],
              data: match[2]
            }
          });
        }
      }
      return {
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: parts.length ? parts : [{ text: 'Halo' }]
      };
    });

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let maxTokens = GEMINI_MAX_OUTPUT_TOKENS;
  let fullText = '';
  let firstImage = null;

  for (let turn = 0; turn < 4; turn += 1) {
    let data;
    try {
      data = await postGeminiJson(endpoint, {
        systemInstruction: { parts: systemInstruction ? [{ text: systemInstruction }] : [] },
        contents,
        generationConfig: {
          temperature: levelConfig.temperature,
          maxOutputTokens: maxTokens
        }
      });
    } catch (error) {
      if (error.statusCode === 400 && /maxOutputTokens|token/i.test(error.message || '') && maxTokens > 8192) {
        maxTokens = 8192;
        data = await postGeminiJson(endpoint, {
          systemInstruction: { parts: systemInstruction ? [{ text: systemInstruction }] : [] },
          contents,
          generationConfig: {
            temperature: levelConfig.temperature,
            maxOutputTokens: maxTokens
          }
        });
      } else {
        throw error;
      }
    }

    const candidate = data?.candidates?.[0];
    const parts = candidate?.content?.parts || [];
    const chunkText = parts.filter((part) => part.text).map((part) => part.text).join('\n');
    if (!firstImage) {
      const inlineData = parts.find((part) => part.inlineData || part.inline_data);
      const image = inlineData?.inlineData || inlineData?.inline_data;
      if (image?.data) {
        firstImage = {
          data: `data:${image.mimeType || image.mime_type || 'image/png'};base64,${image.data}`,
          mimeType: image.mimeType || image.mime_type || 'image/png',
          name: 'gambar-dari-gemini'
        };
      }
    }

    fullText += chunkText;
    if (candidate?.finishReason !== 'MAX_TOKENS' || !chunkText.trim()) break;

    contents.push(
      { role: 'model', parts: [{ text: chunkText }] },
      { role: 'user', parts: [{ text: 'Lanjutkan persis dari karakter terakhir yang terpotong tanpa mengulang bagian sebelumnya, dan tutup blok kode jika masih terbuka.' }] }
    );
  }

  return {
    text: fullText.trim() || 'Tidak ada jawaban dari model.',
    image: firstImage
  };
}

function postGroqJson(requestUrl, payload) {
  return new Promise((resolve, reject) => {
    if (!GROQ_API_KEY) {
      reject(new Error('GROQ_API_KEY belum diatur di environment.'));
      return;
    }

    const body = JSON.stringify(payload);
    const req = https.request(new URL(requestUrl), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body),
        Authorization: `Bearer ${GROQ_API_KEY}`
      }
    }, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        let data;
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          reject(new Error('Groq mengembalikan respons JSON yang tidak valid.'));
          return;
        }

        if (res.statusCode >= 400) {
          const error = new Error(data?.error?.message || `HTTP ${res.statusCode}`);
          error.statusCode = res.statusCode;
          reject(error);
          return;
        }
        resolve(data);
      });
    });

    req.setTimeout(120000, () => req.destroy(new Error('Permintaan Groq kehabisan waktu.')));
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function makeGroqRequest(messages, model = GROQ_MODEL, aiLevel = 'medium') {
  if (!GROQ_API_KEY) throw new Error('GROQ_API_KEY belum diatur di environment.');

  const levelConfig = AI_LEVEL_CONFIG[normalizeAiLevel(aiLevel)];
  const buildGroqMessages = (allowImageUrl) => messages.map((message) => {
    const role = message.role === 'assistant' ? 'assistant' : (message.role === 'system' ? 'system' : 'user');
    let textContent = message.content ? String(message.content) : '';
    if (message.file?.textContent) {
      const fileName = message.file.name || 'lampiran.txt';
      textContent = `${textContent ? `${textContent}\n\n` : ''}[Lampiran File: ${fileName}]\n\`\`\`\n${String(message.file.textContent)}\n\`\`\``;
    } else if (message.file?.data) {
      textContent = `${textContent ? `${textContent}\n\n` : ''}[Dokumen terlampir: ${message.file.name || 'dokumen.pdf'} — gunakan provider Gemini untuk membaca PDF biner secara langsung]`;
    }
    if (allowImageUrl && role === 'user' && message.image?.data) {
      return {
        role,
        content: [
          { type: 'text', text: textContent || 'Tolong baca dan jelaskan gambar ini.' },
          { type: 'image_url', image_url: { url: message.image.data } }
        ]
      };
    }
    return {
      role,
      content: textContent || (message.image ? '[Pengguna melampirkan gambar]' : 'Halo')
    };
  });

  const hasImages = messages.some((m) => m.role !== 'system' && m.image?.data);
  let allowImageUrl = hasImages;
  let formattedMessages = buildGroqMessages(allowImageUrl);

  const endpoint = 'https://api.groq.com/openai/v1/chat/completions';
  let includeMaxTokens = true;
  let fullText = '';

  for (let turn = 0; turn < 4; turn += 1) {
    const payload = {
      model,
      messages: formattedMessages,
      temperature: levelConfig.temperature,
      ...(includeMaxTokens ? { max_tokens: GROQ_MAX_OUTPUT_TOKENS } : {})
    };

    let data;
    try {
      data = await postGroqJson(endpoint, payload);
    } catch (error) {
      if (allowImageUrl && error.statusCode === 400 && /image_url|vision|multimodal|content/i.test(error.message || '')) {
        allowImageUrl = false;
        formattedMessages = buildGroqMessages(false);
        data = await postGroqJson(endpoint, {
          model,
          messages: formattedMessages,
          temperature: levelConfig.temperature,
          ...(includeMaxTokens ? { max_tokens: GROQ_MAX_OUTPUT_TOKENS } : {})
        });
      } else if (includeMaxTokens && error.statusCode === 400 && /max_tokens|max_completion_tokens|token/i.test(error.message || '')) {
        includeMaxTokens = false;
        data = await postGroqJson(endpoint, {
          model,
          messages: formattedMessages,
          temperature: levelConfig.temperature
        });
      } else {
        throw error;
      }
    }

    const choice = data?.choices?.[0];
    const chunkText = String(choice?.message?.content || '');
    fullText += chunkText;
    if (choice?.finish_reason !== 'length' || !chunkText.trim()) break;

    formattedMessages.push(
      { role: 'assistant', content: chunkText },
      { role: 'user', content: 'Lanjutkan persis dari karakter terakhir yang terpotong tanpa mengulang bagian sebelumnya, dan tutup blok kode jika masih terbuka.' }
    );
  }

  return {
    text: fullText.trim() || 'Tidak ada jawaban dari model.',
    image: null
  };
}

function makeGeminiImageRequest(prompt, aspectRatio, referenceImage) {
  const parts = [{ text: String(prompt) }];
  if (referenceImage) {
    parts.push({
      inline_data: {
        mime_type: referenceImage.mimeType,
        data: referenceImage.data
      }
    });
  }

  return postGeminiJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_IMAGE_MODEL)}:generateContent`,
    {
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio }
      }
    }
  ).then((data) => {
    const responseParts = data?.candidates?.[0]?.content?.parts || [];
    const text = responseParts.filter((part) => part.text).map((part) => part.text).join('\n').trim();
    const responseImage = responseParts.find((part) => part.inlineData || part.inline_data);
    const inlineData = responseImage?.inlineData || responseImage?.inline_data;
    if (!inlineData?.data) {
      throw new Error(text || 'Model gambar Gemini tidak mengembalikan gambar.');
    }

    const mimeType = inlineData.mimeType || inlineData.mime_type || 'image/png';
    return {
      text,
      image: {
        data: `data:${mimeType};base64,${inlineData.data}`,
        mimeType,
        name: mimeType === 'image/webp' ? 'ai-gen.webp' : (mimeType === 'image/jpeg' ? 'ai-gen.jpg' : 'ai-gen.png')
      }
    };
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (await auth.handleAuthRequest(req, res, url)) return;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Cache-Control': 'no-store' });
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/') {
    try {
      const user = await auth.getUserForRequest(req);
      if (user) {
        const target = user.forcePasswordChange ? '/change-password' : '/chat';
        res.writeHead(302, { Location: target, 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
    } catch (error) {
      console.error('Root session check failed:', error?.name || 'Error');
    }
    serveStaticFile(res, 'home.html');
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/admin' || url.pathname === '/admin.html')) {
    try {
      const user = await auth.getUserForRequest(req);
      if (!user) {
        res.writeHead(302, { Location: '/login?error=authentication_required', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      if (user.forcePasswordChange) {
        res.writeHead(302, { Location: '/change-password', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      if (user.role !== 'admin') {
        sendJson(res, 403, { error: 'Anda tidak memiliki izin untuk membuka halaman ini.' });
        return;
      }
      serveStaticFile(res, 'admin.html');
    } catch (error) {
      console.error('Admin page session check failed:', error?.name || 'Error');
      sendJson(res, 503, { error: 'Layanan autentikasi sedang tidak tersedia.' });
    }
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/change-password' || url.pathname === '/change-password.html')) {
    try {
      const user = await auth.getUserForRequest(req);
      if (!user) {
        res.writeHead(302, { Location: '/login?error=authentication_required', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      serveStaticFile(res, 'change-password.html');
    } catch (error) {
      console.error('Password page session check failed:', error?.name || 'Error');
      sendJson(res, 503, { error: 'Layanan autentikasi sedang tidak tersedia.' });
    }
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/chat' || url.pathname === '/dashboard' || url.pathname === '/index.html')) {
    try {
      const user = await auth.getUserForRequest(req);
      if (!user) {
        res.writeHead(302, {
          Location: '/login?error=authentication_required',
          'Cache-Control': 'no-store'
        });
        res.end();
        return;
      }
      if (user.forcePasswordChange) {
        res.writeHead(302, { Location: '/change-password', 'Cache-Control': 'no-store' });
        res.end();
        return;
      }
      serveStaticFile(res, 'index.html');
    } catch (error) {
      console.error('Dashboard session check failed:', error?.name || 'Error');
      sendJson(res, 503, { error: 'Layanan autentikasi sedang tidak tersedia.' });
    }
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/login' || url.pathname === '/login.html')) {
    serveStaticFile(res, 'login.html');
    return;
  }

  if (await adminApi.handleAdminApi(req, res, url)) return;
  if (await accountApi.handleAccountApi(req, res, url)) return;

  if (req.method === 'GET' && url.pathname === '/api/status') {
    sendJson(res, 200, {
      provider: 'gemini',
      configured: Boolean(GEMINI_API_KEY),
      environment: process.env.VERCEL ? 'vercel' : 'local'
    });
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/models') {
    const user = await auth.requireAuthenticatedUser(req, res);
    if (!user) return;
    const provider = url.searchParams.get('provider');
    if (provider !== 'gemini' && provider !== 'groq') {
      sendJson(res, 400, { error: 'Provider hanya mendukung Gemini atau Groq.' });
      return;
    }

    try {
      const result = await getAvailableModels(provider);
      if (!result.models.length) {
        sendJson(res, 404, { error: 'Provider tidak mengembalikan model yang tersedia untuk chat.' });
        return;
      }
      const currentSubscription = user.role === 'admin'
        ? null
        : await callAppsScript('subscription.current', { user_id: user.id });
      const plan = user.role === 'admin' ? 'ultra' : normalizePlan(currentSubscription?.plan);
      const entitledModels = filterModels(plan, result.models, provider);
      if (!entitledModels.length) {
        sendJson(res, 403, {
          error: 'Paket saat ini belum memiliki model yang tersedia. Aktifkan Basic atau paket lebih tinggi.',
          code: 'plan_model_unavailable'
        });
        return;
      }
      sendJson(res, 200, {
        ...result,
        models: entitledModels,
        defaultModel: entitledModels.some((model) => model.id === result.defaultModel)
          ? result.defaultModel
          : entitledModels[0].id,
        plan
      });
    } catch (error) {
      sendJson(res, error.statusCode || (error instanceof AppsScriptError ? 503 : 502), {
        error: error.message || 'Gagal memuat model dari provider.'
      });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/chat') {
    if (!auth.isSameOriginRequest(req)) {
      sendJson(res, 403, { error: 'Permintaan tidak diizinkan.' });
      return;
    }
    const user = await auth.requireAuthenticatedUser(req, res);
    if (!user) return;
    try {
      const body = await readRequestBody(req);
      const provider = body.provider || 'gemini';
      if (provider !== 'gemini' && provider !== 'groq') {
        sendJson(res, 400, { error: 'Provider hanya mendukung Gemini atau Groq.' });
        return;
      }
      const currentSubscription = user.role === 'admin'
        ? null
        : await callAppsScript('subscription.current', { user_id: user.id });
      const plan = user.role === 'admin' ? 'ultra' : normalizePlan(currentSubscription?.plan);
      const requestedModel = typeof body.model === 'string' ? body.model.trim() : '';
      if (requestedModel && !modelAllowed(plan, requestedModel, provider)) {
        sendJson(res, 403, { error: 'Model tersebut tidak termasuk dalam paket aktif Anda.', code: 'plan_model_forbidden' });
        return;
      }
      if (body.codingMode && !hasFeature(plan, 'codingMode')) {
        sendJson(res, 403, { error: 'Mode mitra coding tersedia mulai paket Pro.', code: 'plan_feature_forbidden' });
        return;
      }
      const includesImage = Array.isArray(body.messages) &&
        body.messages.some((message) => message?.image?.data);
      if (includesImage && !hasFeature(plan, 'imageGeneration')) {
        sendJson(res, 403, { error: 'Fitur gambar tersedia mulai paket Pro.', code: 'plan_feature_forbidden' });
        return;
      }
      const aiLevel = normalizeAiLevel(body.aiLevel);
      const levelInstruction = `\n\n${AI_LEVEL_CONFIG[aiLevel].instruction}`;
      const allowWorkPlan = hasFeature(plan, 'workPlan');
      const isPlanOnly = allowWorkPlan && Boolean(body.planOnly);
      const codingInstructions = isPlanOnly
        ? '\n\nBuat rencana singkat untuk memenuhi permintaan terbaru pengguna. Tulis 3 sampai 5 langkah konkret dalam bahasa pengguna, satu langkah per baris. Jangan mulai mengerjakan atau menulis hasil akhirnya.'
        : (body.codingMode
        ? '\n\nMode mitra coding aktif: bantu merancang, menulis, memperbaiki, dan menjelaskan kode. Berikan solusi lengkap yang bisa dipakai, sebutkan nama/path berkas bila relevan, hindari placeholder atau elipsis yang menggantikan bagian kode, dan jelaskan cara menjalankan atau menguji. Jika jawaban memang terlalu panjang untuk satu respons, bagi menjadi bagian berurutan dan tandai dengan jelas bagian yang perlu dilanjutkan.'
        : '');
      const taskPlan = allowWorkPlan && !isPlanOnly && typeof body.taskPlan === 'string' && body.taskPlan.trim()
        ? `\n\nRencana kerja yang sudah ditampilkan kepada pengguna:\n${body.taskPlan.trim()}\nGunakan rencana ini sebagai panduan, tetapi sesuaikan jika perlu agar jawaban akhir benar dan lengkap.`
        : '';
      const messages = [
        { role: 'system', content: `Kamu adalah AI-GEN, asisten yang membantu dalam bahasa pengguna. Jawab dengan jelas, rapi, dan sesuai konteks. Saat menulis kode, gunakan blok kode Markdown dengan label bahasa, pertahankan isi kode secara utuh, dan jangan memotong atau mengganti bagian kode dengan elipsis.${levelInstruction}${codingInstructions}${taskPlan}` },
        ...(Array.isArray(body.messages) ? body.messages : [{ role: 'user', content: body.message || '' }])
          .filter((message) => message && message.role !== 'system')
      ];
      const chosenModel = requestedModel;
      if (!chosenModel) {
        sendJson(res, 400, { error: 'Pilih model yang tersedia sebelum mengirim pesan.' });
        return;
      }

      const reply = await retryTransientRequest(
        () => (provider === 'groq'
          ? makeGroqRequest(messages, chosenModel, aiLevel)
          : makeGeminiRequest(messages, chosenModel, aiLevel)),
        2
      );

      sendJson(res, 200, { reply });
    } catch (error) {
      const statusCode = error.message === 'Request too large' ? 413
        : error instanceof AppsScriptError ? 503
          : (isTransientProviderError(error) ? 503 : 500);
      sendJson(res, statusCode, { error: error.message || 'Gagal menghasilkan jawaban dari AI.' });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/images') {
    if (!auth.isSameOriginRequest(req)) {
      sendJson(res, 403, { error: 'Permintaan tidak diizinkan.' });
      return;
    }
    const user = await auth.requireAuthenticatedUser(req, res);
    if (!user) return;
    try {
      const currentSubscription = user.role === 'admin'
        ? null
        : await callAppsScript('subscription.current', { user_id: user.id });
      const plan = user.role === 'admin' ? 'ultra' : normalizePlan(currentSubscription?.plan);
      if (!hasFeature(plan, 'imageGeneration')) {
        sendJson(res, 403, { error: 'Pembuatan gambar tersedia mulai paket Pro.', code: 'plan_feature_forbidden' });
        return;
      }
      const body = await readRequestBody(req);
      const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : '';
      const aspectRatio = typeof body.aspectRatio === 'string' ? body.aspectRatio : '1:1';
      const allowedRatios = new Set(['1:1', '16:9', '9:16', '4:3', '3:4', '3:2', '2:3', '21:9', '4:1', '1:4', '8:1', '1:8']);
      if (!prompt) {
        sendJson(res, 400, { error: 'Tulis deskripsi gambar terlebih dahulu.' });
        return;
      }
      if (prompt.length > 8000) {
        sendJson(res, 400, { error: 'Deskripsi gambar maksimal 8.000 karakter.' });
        return;
      }
      if (!allowedRatios.has(aspectRatio)) {
        sendJson(res, 400, { error: 'Rasio gambar tidak valid.' });
        return;
      }

      let referenceImage = null;
      if (body.referenceImage) {
        const match = typeof body.referenceImage.data === 'string'
          ? body.referenceImage.data.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/]+=*)$/)
          : null;
        if (!match) {
          sendJson(res, 400, { error: 'Gambar referensi harus berupa PNG, JPEG, atau WebP yang valid.' });
          return;
        }
        if (Buffer.from(match[2], 'base64').length > 8 * 1024 * 1024) {
          sendJson(res, 413, { error: 'Ukuran gambar referensi maksimal 8 MB.' });
          return;
        }
        referenceImage = {
          mimeType: match[1],
          data: match[2]
        };
      }

      const result = await makeGeminiImageRequest(prompt, aspectRatio, referenceImage);
      sendJson(res, 200, result);
    } catch (error) {
      const statusCode = error.message === 'Request too large' ? 413
        : error instanceof AppsScriptError ? 503
          : (isTransientProviderError(error) ? 503 : 500);
      sendJson(res, statusCode, { error: error.message || 'Gagal membuat gambar.' });
    }
    return;
  }

  const requestedPath = url.pathname.replace(/^\//, '');

  serveStaticFile(res, requestedPath);
});

if (!process.env.VERCEL) {
  server.listen(PORT, () => {
    console.log(`Server siap di http://localhost:${PORT}`);
    console.log('Pastikan GEMINI_API_KEY sudah diset');
  });
}

module.exports = (req, res) => {
  server.emit('request', req, res);
};
