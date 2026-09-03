require('dotenv').config();

const http = require('http');
const fs = require('fs');
const path = require('path');
const https = require('https');

const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = __dirname;
const DEFAULT_MODEL = process.env.OPENROUTER_MODEL || 'meta-llama/llama-3.1-8b-instruct:free';
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-3.6-flash';
const OPENAI_MODEL = process.env.OPENAI_MODEL || 'gpt-4o-mini';
const ANTHROPIC_MODEL = process.env.ANTHROPIC_MODEL || 'claude-3-5-sonnet-20241022';
const OPENROUTER_URL = process.env.OPENROUTER_URL || 'https://openrouter.ai/api/v1/chat/completions';
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const OPENAI_API_KEY = process.env.OPENAI_API_KEY || '';
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || '';

function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(payload));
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
    let body = '';

    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e7) {
        reject(new Error('Request too large'));
        req.destroy();
      }
    });

    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (error) {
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
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      temperature: 0.7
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
            reject(new Error(errMessage));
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
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      temperature: 0.7,
      max_tokens: 1024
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
            reject(new Error(errMessage));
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

    const userText = [...messages].reverse().find((m) => m.role === 'user')?.content || 'Halo';
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${GEMINI_API_KEY}`;

    const body = JSON.stringify({
      contents: [{
        role: 'user',
        parts: [{ text: String(userText) }]
      }],
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1024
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
            reject(new Error(errMessage));
            return;
          }

          const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text || 'Tidak ada jawaban dari model.';
          resolve(reply);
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

function makeAnthropicRequest(messages, model = ANTHROPIC_MODEL) {
  return new Promise((resolve, reject) => {
    if (!ANTHROPIC_API_KEY) {
      reject(new Error('ANTHROPIC_API_KEY belum diatur di environment.'));
      return;
    }

    const payload = {
      model,
      messages: messages.map((m) => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: String(m.content || '')
      })),
      temperature: 0.7,
      max_tokens: 1024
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
            reject(new Error(errMessage));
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

  if (req.method === 'POST' && url.pathname === '/api/chat') {
    try {
      const body = await readRequestBody(req);
      const messages = Array.isArray(body.messages) ? body.messages : [{ role: 'user', content: body.message || '' }];
      const chosenModel = body.model || DEFAULT_MODEL;
      const provider = body.provider || 'openai';

      let reply = '';
      if (provider === 'gemini') {
        reply = await makeGeminiRequest(messages, chosenModel);
      } else if (provider === 'openai' || provider === 'chatgpt') {
        reply = await makeOpenAIRequest(messages, chosenModel);
      } else if (provider === 'anthropic') {
        reply = await makeAnthropicRequest(messages, chosenModel);
      } else {
        reply = await makeOpenRouterRequest(messages, chosenModel);
      }

      sendJson(res, 200, { reply });
    } catch (error) {
      sendJson(res, 500, { error: error.message || 'Gagal menghasilkan jawaban dari AI.' });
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

server.listen(PORT, () => {
  console.log(`Server siap di http://localhost:${PORT}`);
  console.log('Pastikan OPENROUTER_API_KEY sudah diset di environment variable.');
});
