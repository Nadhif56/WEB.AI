const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const userInput = document.getElementById('userInput');
const providerSelect = document.getElementById('providerSelect');
const modelInput = document.getElementById('modelInput');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const connectionStatus = document.getElementById('connectionStatus');
const themeToggle = document.getElementById('themeToggle');
const sidebar = document.querySelector('.sidebar');
const appShell = document.querySelector('.app-shell');
const sidebarToggle = document.getElementById('sidebarToggle');
const sidebarClose = document.getElementById('sidebarClose');

const state = {
  provider: 'none',
  apiKey: '',
  apiUrl: '',
  model: ''
};

const demoResponses = [
  'Saya bisa bantu dengan ide, coding, ringkasan, atau tulisan. Kirim pertanyaanmu dan saya akan jawab sejelas mungkin.',
  'Kalau mau, saya bisa bantu menulis prompt, kode, email, atau konsep produk yang lebih rapi.',
  'Saya bisa membantu menganalisis masalah, membuat solusi, atau menjelaskan konsep dengan bahasa yang mudah dipahami.'
];

const ASSISTANT_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 2L2 7v10l10 5 10-5V7L12 2z" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 22V12M2 7l10 5 10-5" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const USER_ICON =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7" r="4" stroke="currentColor" stroke-width="2"/></svg>';

function scrollToBottom() {
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function updateConnectionStatus(text, statusClass) {
  connectionStatus.className = `status-value ${statusClass}`;
  const label = connectionStatus.querySelector('span:last-child');
  if (label) label.textContent = text;
}

function addMessage(role, text) {
  const wrap = document.createElement('div');
  wrap.className = `message ${role}`;

  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.innerHTML = role === 'assistant' ? ASSISTANT_ICON : USER_ICON;

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.textContent = text;

  wrap.appendChild(avatar);
  wrap.appendChild(bubble);
  chatMessages.appendChild(wrap);
  scrollToBottom();
}

function judgeMessageToApi(messages) {
  const mapped = messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.content
  }));

  return mapped;
}

function getBaseUrl() {
  const host = window.location.hostname || 'localhost';
  return `http://${host}:3000/api/chat`;
}

function buildRequestBody(messages) {
  if (state.provider === 'anthropic') {
    const promptMessages = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({
        role: m.role === 'user' ? 'user' : 'assistant',
        content: m.content
      }));

    return {
      model: state.model || 'claude-3-5-sonnet-20241022',
      max_tokens: 1024,
      messages: promptMessages,
      system: 'Kamu adalah asisten AI yang ramah, ringkas, dan membantu.'
    };
  }

  if (state.provider === 'ollama') {
    return {
      model: state.model || 'llama3.1',
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      stream: false
    };
  }

  if (state.provider === 'openai' || state.provider === 'chatgpt') {
    return {
      model: state.model || 'gpt-4o-mini',
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      temperature: 0.7
    };
  }

  return {
    model: state.model || 'meta-llama/llama-3.1-8b-instruct:free',
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    temperature: 0.7
  };
}

async function fetchAIReply(history) {
  if (state.provider === 'none') {
    throw new Error('Pilih provider AI terlebih dahulu.');
  }

  if (state.provider === 'demo') {
    const randomText = demoResponses[Math.floor(Math.random() * demoResponses.length)];
    return randomText;
  }

  if (state.provider !== 'gemini' && state.provider !== 'openai' && state.provider !== 'chatgpt' && state.provider !== 'anthropic') {
    throw new Error('Server belum tersedia untuk provider ini.');
  }

  ensureProviderReady();

  const payload = {
    provider: state.provider,
    model: state.model || (state.provider === 'openai' ? 'gpt-4o-mini' : (state.provider === 'anthropic' ? 'claude-3-5-sonnet-20241022' : 'gemini-2.0-flash')),
    messages: history.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content
    }))
  };

  let res;
  try {
    res = await fetch(getBaseUrl(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new Error('Server tidak aktif. Jalankan "node server.js", lalu coba lagi.');
  }

  const data = await res.json();

  if (!res.ok) {
    throw new Error(data?.error || 'AI gagal memberikan jawaban.');
  }

  return data.reply || 'Tidak ada jawaban dari model.';
}

function applyTheme(theme) {
  document.body.classList.toggle('theme-light', theme === 'light');
  themeToggle.setAttribute('aria-label', theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang');
}

function autoResizeTextarea() {
  userInput.style.height = 'auto';
  userInput.style.height = Math.min(userInput.scrollHeight, 180) + 'px';
}

async function handleSubmit(event) {
  event.preventDefault();
  const text = userInput.value.trim();
  if (!text) return;

  addMessage('user', text);
  userInput.value = '';
  autoResizeTextarea();

  const history = [];
  const messageNodes = chatMessages.querySelectorAll('.message');
  messageNodes.forEach((node) => {
    const bubble = node.querySelector('.bubble');
    if (!bubble) return;
    const role = node.classList.contains('user') ? 'user' : 'assistant';
    history.push({ role, content: bubble.textContent.trim() });
  });

  const replyPlaceholder = document.createElement('div');
  replyPlaceholder.className = 'message assistant';
  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.innerHTML = ASSISTANT_ICON;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  bubble.innerHTML = '<span class="typing"><span></span><span></span><span></span></span>';
  replyPlaceholder.appendChild(avatar);
  replyPlaceholder.appendChild(bubble);
  chatMessages.appendChild(replyPlaceholder);
  scrollToBottom();

  try {
    const answer = await fetchAIReply(history);
    bubble.textContent = answer;
    scrollToBottom();
  } catch (error) {
    bubble.textContent = `Maaf, terjadi error: ${error.message}`;
    scrollToBottom();
  }
}

function ensureProviderReady() {
  if (state.provider === 'none') {
    updateConnectionStatus('Pilih provider', 'warn');
    return;
  }

  if (state.provider === 'demo') {
    updateConnectionStatus('Mode demo aktif', 'warn');
    return;
  }

  if (state.provider === 'gemini' || state.provider === 'openai' || state.provider === 'chatgpt' || state.provider === 'anthropic') {
    updateConnectionStatus('Server aman siap', 'ok');
    return;
  }

  updateConnectionStatus('Server belum tersedia', 'warn');
}

function saveSettings() {
  state.provider = providerSelect.value;
  state.model = modelInput.value.trim();
  state.apiKey = '';
  state.apiUrl = 'http://localhost:3000/api/chat';

  ensureProviderReady();

  if (state.provider === 'none') {
    addMessage('assistant', 'Pilih provider AI terlebih dahulu. Setelah itu chat siap digunakan.');
    return;
  }

  if (state.provider !== 'demo' && state.provider !== 'gemini' && state.provider !== 'openai' && state.provider !== 'chatgpt' && state.provider !== 'anthropic') {
    updateConnectionStatus('Server belum tersedia', 'warn');
    addMessage('assistant', 'Provider ini belum tersedia di server saat ini.');
    return;
  }

  let msg = '';
  if (state.provider === 'demo') {
    msg = 'Mode: Demo. Sedang pakai demo tanpa API.';
  } else if (state.provider === 'gemini') {
    msg = 'Mode: Gemini. Server akan menangani koneksi ke Gemini.';
  } else if (state.provider === 'openai' || state.provider === 'chatgpt') {
    msg = 'Mode: OpenAI / ChatGPT. Server akan menangani koneksi ke OpenAI.';
  } else if (state.provider === 'anthropic') {
    msg = 'Mode: Anthropic / Claude. Server akan menangani koneksi ke Anthropic.';
  }
  addMessage('assistant', msg);
}

function syncSidebarVisibility() {
  if (!sidebar || !appShell) return;

  const isMobile = window.matchMedia('(max-width: 860px)').matches;
  const isCollapsed = sidebar.classList.contains('collapsed');

  if (sidebarToggle) sidebarToggle.style.display = 'inline-flex';

  if (!isMobile && sidebarClose) {
    sidebarClose.style.display = isCollapsed ? 'none' : 'inline-flex';
  }

  appShell.classList.toggle('sidebar-collapsed', isCollapsed);
}

function toggleSidebar() {
  if (!sidebar || !appShell) return;

  const isCollapsed = sidebar.classList.toggle('collapsed');
  if (sidebarToggle) {
    sidebarToggle.setAttribute('aria-expanded', String(!isCollapsed));
  }
  syncSidebarVisibility();
}

chatForm.addEventListener('submit', handleSubmit);
saveSettingsBtn.addEventListener('click', saveSettings);
userInput.addEventListener('input', autoResizeTextarea);
if (sidebarToggle) {
  sidebarToggle.addEventListener('click', toggleSidebar);
}
if (sidebarClose) {
  sidebarClose.addEventListener('click', toggleSidebar);
}
window.addEventListener('resize', syncSidebarVisibility);
syncSidebarVisibility();
themeToggle.addEventListener('click', () => {
  const nextTheme = document.body.classList.contains('theme-light') ? 'dark' : 'light';
  applyTheme(nextTheme);
});

applyTheme('dark');
autoResizeTextarea();

providerSelect.addEventListener('change', () => {
  const provider = providerSelect.value;
  state.provider = provider;

  let model = '';
  if (provider === 'none') {
    model = '';
  } else if (provider === 'demo') {
    model = 'demo';
  } else if (provider === 'openai' || provider === 'chatgpt') {
    model = 'gpt-4o-mini';
  } else if (provider === 'gemini') {
    model = 'gemini-3.6-flash';
  } else if (provider === 'anthropic') {
    model = 'claude-3-5-sonnet-20241022';
  } else if (provider === 'ollama') {
    model = 'llama3.1';
  }

  state.model = model;
  modelInput.value = model;
  ensureProviderReady();
});

providerSelect.value = 'none';
modelInput.value = '';
state.provider = 'none';
state.model = '';
state.apiUrl = 'http://localhost:3000/api/chat';
ensureProviderReady();
