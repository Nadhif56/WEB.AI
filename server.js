require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = __dirname;
const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.6-flash';
const GEMINI_IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL || 'gemini-3.1-flash-image';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
const MAX_OUTPUT_TOKENS = Number(process.env.MAX_OUTPUT_TOKENS) || 16384;
const ANTHROPIC_MAX_OUTPUT_TOKENS = Number(process.env.ANTHROPIC_MAX_OUTPUT_TOKENS) || 8192;
const GEMINI_MAX_OUTPUT_TOKENS = Number(process.env.GEMINI_MAX_OUTPUT_TOKENS) || 16384;
const MAX_REQUEST_BYTES = 50 * 1024 * 1024;
const OPENROUTER_URL = process.env.OPENROUTER_URL || 'https://openrouter.ai/api/v1/chat/completions';
const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434/api/chat';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || '';
const OLLAMA_API_KEY = process.env.OLLAMA_API_KEY || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || '';

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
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

async function getAvailableModels(provider) {
  let data;
  let models;
  let preferredModel;

  if (provider === 'gemini') {
    if (!GEMINI_API_KEY) throw new Error('GEMINI_API_KEY belum diatur di .env.');
    const url = new URL('https://generativelanguage.googleapis.com/v1beta/models');
    url.searchParams.set('key', GEMINI_API_KEY);
    data = await requestJson(url);
    models = (data.models || [])
      .filter((model) => (model.supportedGenerationMethods || []).includes('generateContent'))
      .map((model) => ({
        id: String(model.name || '').replace(/^models\//, ''),
        name: model.displayName || String(model.name || '').replace(/^models\//, '')
      }))
      .filter((model) => model.id);
    preferredModel = GEMINI_MODEL;
  } else if (provider === 'openai') {
    if (!OPENAI_API_KEY) throw new Error('OPENAI_API_KEY belum diatur di .env.');
    data = await requestJson('https://api.openai.com/v1/models', {
      Authorization: `Bearer ${OPENAI_API_KEY}`
    });
    models = (data.data || [])
      .map((model) => String(model.id || ''))
      .filter((id) => id && !/(embedding|moderation|whisper|transcri|tts|dall-e|image|audio|realtime)/i.test(id))
      .map((id) => ({ id, name: id }));
    preferredModel = OPENAI_MODEL;
  } else if (provider === 'anthropic') {
    if (!ANTHROPIC_API_KEY) throw new Error('ANTHROPIC_API_KEY belum diatur di .env.');
    data = await requestJson('https://api.anthropic.com/v1/models', {
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01'
    });
    models = (data.data || [])
      .filter((model) => model.id)
      .map((model) => ({ id: model.id, name: model.display_name || model.id }));
    preferredModel = ANTHROPIC_MODEL;
  } else if (provider === 'ollama') {
    const ollamaModelsUrl = new URL(OLLAMA_URL);
    ollamaModelsUrl.pathname = '/api/tags';
    ollamaModelsUrl.search = '';
    data = await requestJson(ollamaModelsUrl,
      OLLAMA_API_KEY ? { Authorization: `Bearer ${OLLAMA_API_KEY}` } : {});
    models = (data.models || [])
      .filter((model) => model.name || model.model)
      .map((model) => {
        const id = model.name || model.model;
        return { id, name: id };
      });
    preferredModel = 'llama3.1';
  } else if (provider === 'openrouter') {
    if (!OPENROUTER_API_KEY) throw new Error('OPENROUTER_API_KEY belum diatur di .env.');
    data = await requestJson('https://openrouter.ai/api/v1/models', {
      Authorization: `Bearer ${OPENROUTER_API_KEY}`,
      'HTTP-Referer': `http://localhost:${PORT}`,
      'X-Title': 'AI-GEN'
    });
    models = (data.data || [])
      .filter((model) => {
        const inputs = model.architecture?.input_modalities || [];
        const outputs = model.architecture?.output_modalities || [];
        return inputs.includes('text') && outputs.includes('text');
      })
      .map((model) => ({ id: model.id, name: model.name || model.id }))
      .filter((model) => model.id);
    preferredModel = DEFAULT_MODEL;
  } else {
    throw new Error('Provider model tidak didukung.');
  }

  models.sort((a, b) => a.name.localeCompare(b.name));
  const defaultModel = models.some((model) => model.id === preferredModel)
    ? preferredModel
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
  const safePath = path.normalize(filePath).replace(/^\.(?:\/|\\)?/, '');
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
      '.ico': 'image/x-icon'
    };

    res.writeHead(200, { 'Content-Type': mimeTypes[ext] || 'application/octet-stream', 'Access-Control-Allow-Origin': '*' });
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

function makeOpenRouterRequest(messages, model = DEFAULT_MODEL) {
  return new Promise((resolve, reject) => {
    if (!OPENROUTER_API_KEY) {
      reject(new Error('OPENROUTER_API_KEY belum diatur di environment.'));
      return;
    }

    const payload = {
      model,
      messages: messages.map((m) => ({
        role: m.role === 'system' ? 'system' : (m.role === 'assistant' ? 'assistant' : 'user'),
        content: String(m.content || '')
      })),
      temperature: 0.7,
      max_tokens: MAX_OUTPUT_TOKENS
    };

    const requestBody = JSON.stringify(payload);

    const req = https.request(OPENROUTER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
        'HTTP-Referer': `http://localhost:${PORT}`,
        'X-Title': 'Claude-like Web Chat'
      }
    }, (res) => {
      let raw = '';

      res.on('data', (chunk) => {
        raw += chunk;
      });

      res.on('end', () => {
        try {
          const data = raw ? JSON.parse(raw) : {};

          if (res.statusCode >= 400) {
            const errMessage = data?.error?.message || `HTTP ${res.statusCode}`;
            const error = new Error(errMessage);
            error.statusCode = res.statusCode;
            reject(error);
            return;
          }

          const reply = data?.choices?.[0]?.message?.content || 'Tidak ada jawaban dari model.';
          resolve(reply);
        } catch (error) {
          reject(new Error('Gagal membaca respons dari AI provider.'));
        }
      });
    });

    req.on('error', reject);
    req.write(requestBody);
    req.end();
  });
}

function makeOpenAIRequest(messages, model = OPENAI_MODEL) {
  return new Promise((resolve, reject) => {
    if (!OPENAI_API_KEY) {
      reject(new Error('OPENAI_API_KEY belum diatur di environment.'));
      return;
    }

    const payload = {
      model,
      messages: messages.map((m) => ({
        role: m.role === 'system' ? 'system' : (m.role === 'assistant' ? 'assistant' : 'user'),
        content: String(m.content || '')
      })),
      temperature: 0.7,
      max_tokens: MAX_OUTPUT_TOKENS
    };

    const body = JSON.stringify(payload);

    const req = https.request('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`
      }
    }, (res) => {
      let raw = '';

      res.on('data', (chunk) => {
        raw += chunk;
      });

      res.on('end', () => {
        try {
          const data = raw ? JSON.parse(raw) : {};

          if (res.statusCode >= 400) {
            const errMessage = data?.error?.message || `HTTP ${res.statusCode}`;
            const error = new Error(errMessage);
            error.statusCode = res.statusCode;
            reject(error);
            return;
          }

          const reply = data?.choices?.[0]?.message?.content || 'Tidak ada jawaban dari model.';
          resolve(reply);
        } catch (error) {
          reject(new Error('Gagal membaca respons dari OpenAI.'));
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function makeGeminiRequest(messages, model = GEMINI_MODEL) {
  return new Promise((resolve, reject) => {
    if (!GEMINI_API_KEY) {
      reject(new Error('GEMINI_API_KEY belum diatur di environment.'));
      return;
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${GEMINI_API_KEY}`;

    const body = JSON.stringify({
      systemInstruction: {
        parts: messages.filter((message) => message.role === 'system').map((message) => ({ text: String(message.content || '') }))
      },
      contents: messages
        .filter((message) => message.role !== 'system')
        .map((message) => {
          const content = message.content || '';
          const parts = [];
          if (content) parts.push({ text: String(content) });
          if (message.image?.data) {
            const match = String(message.image.data).match(/^data:([^;]+);base64,(.+)$/);
            if (match) {
              parts.push({ inline_data: { mime_type: message.image.mimeType || match[1], data: match[2] } });
            }
          }
          return { role: message.role === 'assistant' ? 'model' : 'user', parts: parts.length ? parts : [{ text: 'Halo' }] };
        }),
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: GEMINI_MAX_OUTPUT_TOKENS
      }
    });

    const req = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      }
    }, (res) => {
      let raw = '';

      res.on('data', (chunk) => {
        raw += chunk;
      });

      res.on('end', () => {
        try {
          const data = raw ? JSON.parse(raw) : {};

          if (res.statusCode >= 400) {
            const errMessage = data?.error?.message || `HTTP ${res.statusCode}`;
            const error = new Error(errMessage);
            error.statusCode = res.statusCode;
            reject(error);
            return;
          }

          const parts = data?.candidates?.[0]?.content?.parts || [];
          const text = parts.filter((part) => part.text).map((part) => part.text).join('\n').trim();
          const imagePart = parts.find((part) => part.inlineData || part.inline_data);
          const inlineData = imagePart?.inlineData || imagePart?.inline_data;
          resolve({
            text: text || 'Tidak ada jawaban dari model.',
            image: inlineData?.data ? {
              data: `data:${inlineData.mimeType || inlineData.mime_type || 'image/png'};base64,${inlineData.data}`,
              mimeType: inlineData.mimeType || inlineData.mime_type || 'image/png',
              name: 'gambar-dari-gemini'
            } : null
          });
        } catch (error) {
          reject(new Error('Gagal membaca respons dari Gemini.'));
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function makeGeminiImageRequest(prompt, aspectRatio, referenceImage) {
  return new Promise((resolve, reject) => {
    if (!GEMINI_API_KEY) {
      reject(new Error('GEMINI_API_KEY belum diatur di environment.'));
      return;
    }

    const parts = [{ text: String(prompt) }];
    if (referenceImage) {
      parts.push({
        inline_data: {
          mime_type: referenceImage.mimeType,
          data: referenceImage.data
        }
      });
    }

    const body = JSON.stringify({
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseModalities: ['TEXT', 'IMAGE'],
        imageConfig: { aspectRatio }
      }
    });
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(GEMINI_IMAGE_MODEL)}:generateContent?key=${GEMINI_API_KEY}`;
    const req = https.request(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (res) => {
      let raw = '';
      res.on('data', (chunk) => { raw += chunk; });
      res.on('end', () => {
        let data;
        try {
          data = raw ? JSON.parse(raw) : {};
        } catch {
          reject(new Error('Gagal membaca respons dari model gambar Gemini.'));
          return;
        }

        if (res.statusCode >= 400) {
          const error = new Error(data?.error?.message || `HTTP ${res.statusCode}`);
          error.statusCode = res.statusCode;
          reject(error);
          return;
        }

        const responseParts = data?.candidates?.[0]?.content?.parts || [];
        const text = responseParts.filter((part) => part.text).map((part) => part.text).join('\n').trim();
        const imagePart = responseParts.find((part) => part.inlineData || part.inline_data);
        const inlineData = imagePart?.inlineData || imagePart?.inline_data;
        if (!inlineData?.data) {
          reject(new Error(text || 'Model gambar Gemini tidak mengembalikan gambar.'));
          return;
        }

        const mimeType = inlineData.mimeType || inlineData.mime_type || 'image/png';
        resolve({
          text,
          image: {
            data: `data:${mimeType};base64,${inlineData.data}`,
            mimeType,
            name: mimeType === 'image/webp' ? 'ai-gen.webp' : (mimeType === 'image/jpeg' ? 'ai-gen.jpg' : 'ai-gen.png')
          }
        });
      });
    });
    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function makeAnthropicRequest(messages, model = ANTHROPIC_MODEL) {
  return new Promise((resolve, reject) => {
    if (!ANTHROPIC_API_KEY) {
      reject(new Error('ANTHROPIC_API_KEY belum diatur di environment.'));
      return;
    }

    const payload = {
      model,
      messages: messages.filter((m) => m.role !== 'system').map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      temperature: 0.7,
      max_tokens: ANTHROPIC_MAX_OUTPUT_TOKENS,
      system: messages.filter((m) => m.role === 'system').map((m) => String(m.content || '')).join('\n\n')
    };

    const body = JSON.stringify(payload);

    const req = https.request('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      }
    }, (res) => {
      let raw = '';

      res.on('data', (chunk) => {
        raw += chunk;
      });

      res.on('end', () => {
        try {
          const data = raw ? JSON.parse(raw) : {};

          if (res.statusCode >= 400) {
            const errMessage = data?.error?.message || `HTTP ${res.statusCode}`;
            const error = new Error(errMessage);
            error.statusCode = res.statusCode;
            reject(error);
            return;
          }

          const reply = data?.content?.[0]?.text || 'Tidak ada jawaban dari model.';
          resolve(reply);
        } catch (error) {
          reject(new Error('Gagal membaca respons dari Anthropic.'));
        }
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

function makeOllamaRequest(messages, model = 'llama3.1') {
  return new Promise((resolve, reject) => {
    const payload = JSON.stringify({
      model,
      messages: messages.map((m) => ({
        role: m.role === 'system' ? 'system' : (m.role === 'assistant' ? 'assistant' : 'user'),
        content: String(m.content || '')
      })),
      options: { num_predict: Number(process.env.OLLAMA_MAX_OUTPUT_TOKENS) || MAX_OUTPUT_TOKENS },
      stream: false
    });

    const requestUrl = new URL(OLLAMA_URL);
    const headers = {
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload)
    };
    if (OLLAMA_API_KEY) headers.Authorization = `Bearer ${OLLAMA_API_KEY}`;

    const req = (requestUrl.protocol === 'https:' ? https : http).request(requestUrl, {
      method: 'POST',
      headers
    }, (res) => {
      let raw = '';

      res.on('data', (chunk) => {
        raw += chunk;
      });

      res.on('end', () => {
        try {
          const data = raw ? JSON.parse(raw) : {};
          if (res.statusCode >= 400) {
            const error = new Error(data?.error || `HTTP ${res.statusCode}`);
            error.statusCode = res.statusCode;
            reject(error);
            return;
          }
          resolve(data?.message?.content || 'Tidak ada jawaban dari Ollama.');
        } catch (error) {
          reject(new Error('Gagal membaca respons dari Ollama.'));
        }
      });
    });

    req.on('error', (error) => {
      if (error.code === 'ECONNREFUSED') {
        reject(new Error('Ollama belum berjalan. Jalankan aplikasi Ollama terlebih dahulu.'));
        return;
      }
      reject(error);
    });
    req.write(payload);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  if (req.method === 'OPTIONS') {
    res.writeHead(200, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type'
    });
    res.end();
    return;
  }

  if (req.method === 'GET' && url.pathname === '/api/models') {
    const provider = url.searchParams.get('provider');
    if (provider === 'demo') {
      sendJson(res, 200, {
        models: [{ id: 'demo', name: 'Demo (tanpa model API)' }],
        defaultModel: 'demo'
      });
      return;
    }
    if (!['gemini', 'openai', 'anthropic', 'ollama', 'openrouter'].includes(provider)) {
      sendJson(res, 400, { error: 'Pilih provider yang valid untuk memuat model.' });
      return;
    }

    try {
      const result = await getAvailableModels(provider);
      if (!result.models.length) {
        sendJson(res, 404, { error: 'Provider tidak mengembalikan model yang tersedia untuk chat.' });
        return;
      }
      sendJson(res, 200, result);
    } catch (error) {
      sendJson(res, error.statusCode || 502, { error: error.message || 'Gagal memuat model dari provider.' });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/chat') {
    try {
      const body = await readRequestBody(req);
      const codingInstructions = body.planOnly
        ? '\n\nBuat rencana singkat untuk memenuhi permintaan terbaru pengguna. Tulis 3 sampai 5 langkah konkret dalam bahasa pengguna, satu langkah per baris. Jangan mulai mengerjakan atau menulis hasil akhirnya.'
        : (body.codingMode
        ? '\n\nMode mitra coding aktif: bantu merancang, menulis, memperbaiki, dan menjelaskan kode. Berikan solusi lengkap yang bisa dipakai, sebutkan nama/path berkas bila relevan, hindari placeholder atau elipsis yang menggantikan bagian kode, dan jelaskan cara menjalankan atau menguji. Jika jawaban memang terlalu panjang untuk satu respons, bagi menjadi bagian berurutan dan tandai dengan jelas bagian yang perlu dilanjutkan.'
        : '');
      const taskPlan = !body.planOnly && typeof body.taskPlan === 'string' && body.taskPlan.trim()
        ? `\n\nRencana kerja yang sudah ditampilkan kepada pengguna:\n${body.taskPlan.trim()}\nGunakan rencana ini sebagai panduan, tetapi sesuaikan jika perlu agar jawaban akhir benar dan lengkap.`
        : '';
      const messages = [
        { role: 'system', content: `Kamu adalah AI-GEN, asisten yang membantu dalam bahasa pengguna. Jawab dengan jelas, rapi, dan sesuai konteks. Saat menulis kode, gunakan blok kode Markdown dengan label bahasa, pertahankan isi kode secara utuh, dan jangan memotong atau mengganti bagian kode dengan elipsis.${codingInstructions}${taskPlan}` },
        ...(Array.isArray(body.messages) ? body.messages : [{ role: 'user', content: body.message || '' }])
          .filter((message) => message && message.role !== 'system')
      ];
      const chosenModel = typeof body.model === 'string' ? body.model.trim() : '';
      const provider = body.provider || 'openai';
      if (!chosenModel) {
        sendJson(res, 400, { error: 'Pilih model yang tersedia sebelum mengirim pesan.' });
        return;
      }

      const reply = provider === 'gemini'
        ? await retryTransientRequest(() => makeGeminiRequest(messages, chosenModel), 2)
        : await retryTransientRequest(() => {
          if (provider === 'openai' || provider === 'chatgpt') return makeOpenAIRequest(messages, chosenModel);
          if (provider === 'anthropic') return makeAnthropicRequest(messages, chosenModel);
          if (provider === 'ollama') return makeOllamaRequest(messages, chosenModel);
          return makeOpenRouterRequest(messages, chosenModel);
        });

      sendJson(res, 200, { reply });
    } catch (error) {
      const statusCode = error.message === 'Request too large' ? 413 : (isTransientProviderError(error) ? 503 : 500);
      sendJson(res, statusCode, { error: error.message || 'Gagal menghasilkan jawaban dari AI.' });
    }
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/images') {
    try {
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
      const statusCode = error.message === 'Request too large' ? 413 : (isTransientProviderError(error) ? 503 : 500);
      sendJson(res, statusCode, { error: error.message || 'Gagal membuat gambar.' });
    }
    return;
  }

  let requestedPath = url.pathname === '/' ? '/index.html' : url.pathname;
  requestedPath = requestedPath.replace(/^\//, '');

  if (!requestedPath || requestedPath.includes('..')) {
    sendJson(res, 400, { error: 'Invalid path' });
    return;
  }

  serveStaticFile(res, requestedPath);
});

if (!process.env.VERCEL) {
  server.listen(PORT, () => {
    console.log(`Server siap di http://localhost:${PORT}`);
    console.log('Pastikan GEMINI_API_KEY / OPENROUTER_API_KEY sudah diset');
  });
}

module.exports = (req, res) => {
  server.emit('request', req, res);
};
