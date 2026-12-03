const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('chatForm');
const userInput = document.getElementById('userInput');
const providerSelect = document.getElementById('providerSelect');
const modelSelect = document.getElementById('modelSelect');
const selectedModelId = document.getElementById('selectedModelId');
const saveSettingsBtn = document.getElementById('saveSettingsBtn');
const connectionStatus = document.getElementById('connectionStatus');
const themeToggle = document.getElementById('themeToggle');
const sidebar = document.querySelector('.sidebar');
const appShell = document.querySelector('.app-shell');
const sidebarToggle = document.getElementById('sidebarToggle');
const sidebarClose = document.getElementById('sidebarClose');
const sidebarBackdrop = document.getElementById('sidebarBackdrop');
const attachButton = document.getElementById('attachButton');
const imageInput = document.getElementById('imageInput');
const attachmentPreview = document.getElementById('attachmentPreview');
const attachmentImage = document.getElementById('attachmentImage');
const attachmentName = document.getElementById('attachmentName');
const removeAttachment = document.getElementById('removeAttachment');
const imageModeToggle = document.getElementById('imageModeToggle');
const imageControls = document.getElementById('imageControls');
const aspectRatioSelect = document.getElementById('aspectRatioSelect');
const imageStyleChips = document.querySelectorAll('.image-style-chip');
const newConversationBtn = document.getElementById('newConversationBtn');
const conversationList = document.getElementById('conversationList');
const downloadActiveBtn = document.getElementById('downloadActiveBtn');
const storageStatus = document.getElementById('storageStatus');
const CONVERSATIONS_STORAGE_KEY = 'ai-gen-conversations-v1';
const WELCOME_MESSAGE = 'Halo! Saya siap membantu. Tulis pertanyaanmu, dan saya akan menjawab seperti asisten AI modern.';

const state = {
  provider: 'none',
  apiKey: '',
  apiUrl: '',
  model: '',
  codingMode: false,
  imageMode: false,
  imageStyle: '',
  modelSelections: new Map(),
  modelsRequestId: 0,
  attachment: null,
  attachmentReady: Promise.resolve(),
  replyInProgress: false
};

let conversations = [];
let activeConversationId = '';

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

function addMessage(role, text, image = null, shouldPersist = true) {
  const wrap = document.createElement('div');
  wrap.className = `message ${role}`;

  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.innerHTML = role === 'assistant' ? ASSISTANT_ICON : USER_ICON;

  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  if (text) {
    const textNode = document.createElement('div');
    textNode.className = 'message-text';
    if (role === 'assistant') {
      renderAssistantText(textNode, text);
    } else {
      textNode.textContent = text;
    }
    bubble.appendChild(textNode);
  }
  if (image?.data) {
    const imageNode = document.createElement('img');
    imageNode.className = 'message-image';
    imageNode.src = image.data;
    imageNode.alt = 'Gambar dalam pesan';
    bubble.appendChild(imageNode);
  } else if (image) {
    const imageNote = document.createElement('div');
    imageNote.className = 'message-image-note';
    imageNote.textContent = `Gambar${image.name ? `: ${image.name}` : ''} tidak tersimpan di browser.`;
    bubble.appendChild(imageNote);
  }
  wrap.dataset.message = JSON.stringify({ role, content: text || '', image });

  wrap.appendChild(avatar);
  wrap.appendChild(bubble);
  chatMessages.appendChild(wrap);
  scrollToBottom();
  if (shouldPersist) persistActiveConversation();
}

function appendInlineFormatting(parent, text) {
  const tokenPattern = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenPattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }

    const token = match[0];
    const content = token.slice(token.startsWith('**') ? 2 : 1, token.startsWith('**') ? -2 : -1);
    const element = document.createElement(token.startsWith('`') ? 'code' : token.startsWith('**') ? 'strong' : 'em');
    element.textContent = content;
    parent.appendChild(element);
    lastIndex = tokenPattern.lastIndex;
  }

  if (lastIndex < text.length) {
    parent.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function isMarkdownBlockStart(line) {
  return /^(#{1,6})\s+/.test(line) || /^\s*[-*]\s+/.test(line) || /^\s*\d+\.\s+/.test(line);
}

function renderFormattedMarkdown(parent, text) {
  const lines = text.split('\n');
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const element = document.createElement(`h${heading[1].length}`);
      appendInlineFormatting(element, heading[2]);
      parent.appendChild(element);
      index += 1;
      continue;
    }

    const unordered = line.match(/^\s*[-*]\s+(.+)$/);
    const ordered = line.match(/^\s*\d+\.\s+(.+)$/);
    if (unordered || ordered) {
      const list = document.createElement(ordered ? 'ol' : 'ul');
      while (index < lines.length) {
        const item = lines[index].match(ordered ? /^\s*\d+\.\s+(.+)$/ : /^\s*[-*]\s+(.+)$/);
        if (!item) break;
        const listItem = document.createElement('li');
        appendInlineFormatting(listItem, item[1]);
        list.appendChild(listItem);
        index += 1;
      }
      parent.appendChild(list);
      continue;
    }

    const paragraph = document.createElement('p');
    while (index < lines.length && lines[index].trim() && !isMarkdownBlockStart(lines[index])) {
      if (paragraph.childNodes.length) paragraph.appendChild(document.createElement('br'));
      appendInlineFormatting(paragraph, lines[index]);
      index += 1;
    }
    parent.appendChild(paragraph);
  }
}

function renderAssistantText(container, text) {
  const codeBlockPattern = /```([^\n`]*)\n([\s\S]*?)```/g;
  let lastIndex = 0;
  let match;

  while ((match = codeBlockPattern.exec(text)) !== null) {
    const beforeCode = text.slice(lastIndex, match.index);
    if (beforeCode.trim()) {
      renderFormattedMarkdown(container, beforeCode.trim());
    }

    const codeCard = document.createElement('div');
    codeCard.className = 'code-card';
    const toolbar = document.createElement('div');
    toolbar.className = 'code-toolbar';
    const language = document.createElement('span');
    language.textContent = match[1].trim() || 'code';
    const copyButton = document.createElement('button');
    copyButton.type = 'button';
    copyButton.dataset.action = 'copy-code';
    copyButton.textContent = 'Salin kode';
    toolbar.append(language, copyButton);

    const pre = document.createElement('pre');
    const code = document.createElement('code');
    code.textContent = match[2];
    pre.appendChild(code);
    codeCard.append(toolbar, pre);
    container.appendChild(codeCard);
    lastIndex = codeBlockPattern.lastIndex;
  }

  const remaining = text.slice(lastIndex);
  if (remaining.trim()) {
    renderFormattedMarkdown(container, remaining.trim());
  }

  if (!container.childNodes.length) {
    container.textContent = text;
  }
}

function getChatHistory() {
  return [...chatMessages.querySelectorAll('.message')]
    .map((node) => {
      try {
        return JSON.parse(node.dataset.message);
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}

function createConversation() {
  const now = new Date().toISOString();
  return {
    id: `conversation-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: 'Percakapan baru',
    createdAt: now,
    updatedAt: now,
    messages: [{ role: 'assistant', content: WELCOME_MESSAGE, image: null }]
  };
}

function getConversationTitle(messages) {
  const firstUserMessage = messages.find((message) => message.role === 'user' && message.content.trim());
  if (!firstUserMessage) return 'Percakapan baru';
  const title = firstUserMessage.content.trim().replace(/\s+/g, ' ');
  return title.length > 42 ? `${title.slice(0, 42)}…` : title;
}

function setStorageStatus(message, isError = false) {
  storageStatus.textContent = message;
  storageStatus.classList.toggle('is-error', isError);
}

function persistActiveConversation() {
  const activeConversation = conversations.find((conversation) => conversation.id === activeConversationId);
  if (!activeConversation) return;

  activeConversation.messages = getChatHistory();
  activeConversation.title = getConversationTitle(activeConversation.messages);
  activeConversation.updatedAt = new Date().toISOString();
  try {
    localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify({
      activeId: activeConversationId,
      conversations
    }));
    setStorageStatus('Percakapan disimpan di browser ini.');
  } catch (error) {
    const hasImageData = conversations.some((conversation) =>
      conversation.messages.some((message) => message.image?.data)
    );
    if (!hasImageData) {
      setStorageStatus('Penyimpanan lokal penuh atau tidak tersedia. Coba hapus percakapan atau unduh chat.', true);
      console.error('Gagal menyimpan percakapan ke localStorage.', error);
      renderConversationList();
      return;
    }

    const withoutImageData = conversations.map((conversation) => ({
      ...conversation,
      messages: conversation.messages.map((message) => message.image
        ? { ...message, image: { ...message.image, data: undefined } }
        : message)
    }));
    try {
      localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify({
        activeId: activeConversationId,
        conversations: withoutImageData
      }));
      setStorageStatus('Chat tersimpan, tetapi gambar tidak disimpan karena batas kapasitas browser.', true);
      console.warn('Penyimpanan percakapan memakai fallback tanpa data gambar.', error);
    } catch (fallbackError) {
      setStorageStatus('Penyimpanan lokal penuh atau tidak tersedia. Coba hapus percakapan atau unduh chat.', true);
      console.error('Gagal menyimpan percakapan ke localStorage.', fallbackError);
    }
  }
  renderConversationList();
}

function renderConversationMessages(messages) {
  chatMessages.replaceChildren();
  messages.forEach((message) => addMessage(message.role, message.content || '', message.image || null, false));
  if (!messages.length) addMessage('assistant', WELCOME_MESSAGE, null, false);
  scrollToBottom();
}

function formatConversationDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
}

function renderConversationList() {
  conversationList.replaceChildren();
  const sortedConversations = [...conversations].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
  sortedConversations.forEach((conversation) => {
    const item = document.createElement('div');
    item.className = 'conversation-item';
    item.classList.toggle('active', conversation.id === activeConversationId);

    const selectButton = document.createElement('button');
    selectButton.type = 'button';
    selectButton.className = 'conversation-select';
    selectButton.disabled = state.replyInProgress;
    selectButton.title = conversation.title;
    selectButton.setAttribute('aria-current', conversation.id === activeConversationId ? 'page' : 'false');
    const title = document.createElement('span');
    title.className = 'conversation-title';
    title.textContent = conversation.title;
    const date = document.createElement('span');
    date.className = 'conversation-date';
    date.textContent = formatConversationDate(conversation.updatedAt);
    selectButton.append(title, date);
    selectButton.addEventListener('click', () => openConversation(conversation.id));

    const actions = document.createElement('div');
    actions.className = 'conversation-actions';
    const downloadButton = document.createElement('button');
    downloadButton.type = 'button';
    downloadButton.textContent = 'Unduh';
    downloadButton.setAttribute('aria-label', `Unduh ${conversation.title}`);
    downloadButton.addEventListener('click', () => downloadConversation(conversation));
    const deleteButton = document.createElement('button');
    deleteButton.type = 'button';
    deleteButton.disabled = state.replyInProgress;
    deleteButton.textContent = 'Hapus';
    deleteButton.setAttribute('aria-label', `Hapus ${conversation.title}`);
    deleteButton.addEventListener('click', () => deleteConversation(conversation.id));
    actions.append(downloadButton, deleteButton);
    item.append(selectButton, actions);
    conversationList.appendChild(item);
  });
}

function openConversation(conversationId) {
  if (conversationId === activeConversationId) return;
  persistActiveConversation();
  const conversation = conversations.find((item) => item.id === conversationId);
  if (!conversation) return;
  activeConversationId = conversationId;
  renderConversationMessages(conversation.messages);
  try {
    localStorage.setItem(CONVERSATIONS_STORAGE_KEY, JSON.stringify({ activeId: activeConversationId, conversations }));
  } catch (error) {
    setStorageStatus('Tidak dapat menyimpan pilihan percakapan di browser.', true);
    console.error('Gagal memperbarui percakapan aktif di localStorage.', error);
  }
  renderConversationList();
}

function startNewConversation() {
  const conversation = createConversation();
  conversations.push(conversation);
  activeConversationId = conversation.id;
  renderConversationMessages(conversation.messages);
  persistActiveConversation();
}

function deleteConversation(conversationId) {
  const conversation = conversations.find((item) => item.id === conversationId);
  if (!conversation || !window.confirm(`Hapus percakapan "${conversation.title}"?`)) return;
  conversations = conversations.filter((item) => item.id !== conversationId);
  if (activeConversationId === conversationId) {
    const nextConversation = [...conversations].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt))[0];
    if (nextConversation) {
      activeConversationId = nextConversation.id;
      renderConversationMessages(nextConversation.messages);
    } else {
      const newConversation = createConversation();
      conversations.push(newConversation);
      activeConversationId = newConversation.id;
      renderConversationMessages(newConversation.messages);
    }
  }
  persistActiveConversation();
}

function downloadConversation(conversation) {
  const lines = [`# ${conversation.title}`, '', `Diperbarui: ${new Date(conversation.updatedAt).toLocaleString('id-ID')}`, ''];
  conversation.messages.forEach((message) => {
    lines.push(`## ${message.role === 'user' ? 'Anda' : 'AI'}`, '');
    if (message.content) lines.push(message.content, '');
    if (message.image) lines.push(`_[Pesan berisi gambar${message.image.name ? `: ${message.image.name}` : ''}]_`, '');
  });
  const blob = new Blob([lines.join('\n')], { type: 'text/markdown;charset=utf-8' });
  const downloadUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = `${conversation.title.replace(/[<>:"/\\|?*]+/g, '-').slice(0, 60) || 'percakapan'}.md`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
}

function setReplyInProgress(isInProgress) {
  state.replyInProgress = isInProgress;
  newConversationBtn.disabled = isInProgress;
  chatForm.querySelector('button[type="submit"]').disabled = isInProgress;
  renderConversationList();
}

function initializeConversations() {
  let savedData = null;
  try {
    const saved = localStorage.getItem(CONVERSATIONS_STORAGE_KEY);
    if (saved) savedData = JSON.parse(saved);
  } catch (error) {
    setStorageStatus('Data percakapan lokal tidak dapat dibaca.', true);
    console.error('Gagal membaca percakapan dari localStorage.', error);
  }

  if (Array.isArray(savedData?.conversations)) {
    conversations = savedData.conversations.filter((conversation) =>
      conversation && typeof conversation.id === 'string' && Array.isArray(conversation.messages)
    );
    activeConversationId = conversations.some((conversation) => conversation.id === savedData.activeId)
      ? savedData.activeId
      : conversations[0]?.id || '';
  }
  if (!activeConversationId) {
    const conversation = createConversation();
    conversations = [conversation];
    activeConversationId = conversation.id;
  }
  const activeConversation = conversations.find((conversation) => conversation.id === activeConversationId);
  renderConversationMessages(activeConversation.messages);
  persistActiveConversation();
}

function clearAttachment() {
  state.attachment = null;
  state.attachmentReady = Promise.resolve();
  imageInput.value = '';
  attachmentPreview.hidden = true;
  attachmentImage.removeAttribute('src');
  attachmentName.textContent = '';
}

function setAttachment(file) {
  if (!file || !file.type.startsWith('image/')) return;
  if (file.size > 8 * 1024 * 1024) {
    addMessage('assistant', 'Ukuran gambar maksimal 8 MB.');
    return;
  }

  const reader = new FileReader();
  state.attachmentReady = new Promise((resolve) => {
    reader.onload = () => {
    state.attachment = { data: reader.result, mimeType: file.type, name: file.name };
    attachmentImage.src = reader.result;
    attachmentName.textContent = file.name;
    attachmentPreview.hidden = false;
      resolve();
    };
    reader.onerror = resolve;
  });
  reader.readAsDataURL(file);
}

function addMessageActions(bubble, text, image = null) {
  const actions = document.createElement('div');
  actions.className = 'message-actions';
  actions.innerHTML = '<button type="button" data-action="copy" title="Salin jawaban">Salin</button><button type="button" data-action="use" title="Tambahkan jawaban ke pesan">Tambahkan</button>';
  if (image?.data) {
    const downloadButton = document.createElement('button');
    downloadButton.type = 'button';
    downloadButton.dataset.action = 'download-image';
    downloadButton.title = 'Unduh gambar';
    downloadButton.textContent = 'Unduh gambar';
    actions.appendChild(downloadButton);
  }
  bubble.appendChild(actions);
}

function formatDuration(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes ? `${minutes} m ${seconds} dtk` : `${seconds} dtk`;
}

function createWorkPanel() {
  const panel = document.createElement('section');
  panel.className = 'work-panel';
  panel.setAttribute('aria-live', 'polite');

  const header = document.createElement('div');
  header.className = 'work-header';
  const status = document.createElement('strong');
  status.className = 'work-status';
  status.textContent = 'Menyusun rencana';
  const elapsed = document.createElement('span');
  elapsed.className = 'work-elapsed';
  elapsed.textContent = '0 dtk';
  header.append(status, elapsed);

  const planLabel = document.createElement('div');
  planLabel.className = 'work-plan-label';
  planLabel.textContent = 'Rencana kerja AI';
  const plan = document.createElement('div');
  plan.className = 'work-plan';
  plan.innerHTML = '<span class="typing"><span></span><span></span><span></span></span>';
  panel.append(header, planLabel, plan);
  panel.elapsedTimer = window.setInterval(() => {
    if (panel.startedAt) {
      elapsed.textContent = formatDuration(Date.now() - panel.startedAt);
    }
  }, 250);
  panel.startedAt = Date.now();
  return panel;
}

function updateWorkPanel(panel, statusText, planText) {
  panel.querySelector('.work-status').textContent = statusText;
  if (planText !== undefined) {
    const plan = panel.querySelector('.work-plan');
    plan.replaceChildren();
    if (planText.trim()) {
      renderFormattedMarkdown(plan, planText.trim());
    } else {
      plan.textContent = 'Menyiapkan langkah kerja…';
    }
  }
}

function stopWorkTimer(panel) {
  if (panel.elapsedTimer) {
    window.clearInterval(panel.elapsedTimer);
    panel.elapsedTimer = null;
  }
  panel.startedAt = null;
}

function completeWorkPanel(panel, statusText = 'Selesai') {
  stopWorkTimer(panel);
  const status = panel.querySelector('.work-status');
  status.textContent = statusText;
  status.classList.add('is-complete');
}

function startWorkPanel(panel, statusText) {
  panel.startedAt = Date.now();
  const status = panel.querySelector('.work-status');
  status.textContent = statusText;
  status.classList.remove('is-complete');
  const elapsed = panel.querySelector('.work-elapsed');
  elapsed.textContent = '0 dtk';
  if (!panel.elapsedTimer) {
    panel.elapsedTimer = window.setInterval(() => {
      if (panel.startedAt) elapsed.textContent = formatDuration(Date.now() - panel.startedAt);
    }, 250);
  }
}

function renderAssistantReply(message, bubble, answer, workPanel) {
  const reply = typeof answer === 'string' ? { text: answer } : answer;
  completeWorkPanel(workPanel);
  bubble.replaceChildren(workPanel);
  const answerContent = document.createElement('div');
  answerContent.className = 'assistant-answer';
  if (reply.text) {
    const textNode = document.createElement('div');
    textNode.className = 'message-text';
    renderAssistantText(textNode, reply.text);
    answerContent.appendChild(textNode);
  }
  if (reply.image?.data) {
    const imageNode = document.createElement('img');
    imageNode.className = 'message-image';
    imageNode.src = reply.image.data;
    imageNode.alt = 'Gambar dari Gemini';
    answerContent.appendChild(imageNode);
  }
  bubble.appendChild(answerContent);
  message.dataset.message = JSON.stringify({ role: 'assistant', content: reply.text || '', image: reply.image || null });
  persistActiveConversation();
  delete message.dataset.retryHistory;
  addMessageActions(bubble, reply.text || '', reply.image);
  scrollToBottom();
}

function showRetryMessage(message, bubble, error, history, workPanel, taskPlan, retryRequest = null) {
  stopWorkTimer(workPanel);
  workPanel.querySelector('.work-status').textContent = 'Perlu dicoba lagi';
  bubble.replaceChildren(workPanel);
  const errorText = document.createElement('div');
  errorText.className = 'retry-feedback';
  errorText.textContent = `Maaf, ${error.message}`;
  const retryButton = document.createElement('button');
  retryButton.type = 'button';
  retryButton.className = 'retry-button';
  retryButton.textContent = 'Coba lagi';
  retryButton.classList.add('retry-feedback');
  retryButton.addEventListener('click', async () => {
    retryButton.disabled = true;
    setReplyInProgress(true);
    bubble.replaceChildren(workPanel);
    try {
      let answer;
      if (retryRequest) {
        startWorkPanel(workPanel, 'Membuat gambar');
        updateWorkPanel(workPanel, 'Membuat gambar', 'AI sedang menggambar sesuai deskripsi dan rasio yang dipilih.');
        answer = await retryRequest();
      } else {
        startWorkPanel(workPanel, taskPlan ? 'Menyiapkan jawaban' : 'Menyusun rencana');
        const planResult = taskPlan || await fetchAIReply(history, { planOnly: true });
        const plan = typeof planResult === 'string' ? planResult : planResult?.text || '';
        updateWorkPanel(workPanel, 'Mengerjakan sesuai rencana', plan);
        answer = await fetchAIReply(history, { taskPlan: plan });
      }
      renderAssistantReply(message, bubble, answer, workPanel);
    } catch (retryError) {
      showRetryMessage(message, bubble, retryError, history, workPanel, taskPlan, retryRequest);
    } finally {
      setReplyInProgress(false);
    }
  });
  bubble.append(errorText, retryButton);
  message.dataset.retryHistory = JSON.stringify(history);
  scrollToBottom();
}

function judgeMessageToApi(messages) {
  const mapped = messages.map((m) => ({
    role: m.role === 'assistant' ? 'assistant' : 'user',
    content: m.content
  }));

  return mapped;
}

function getApiUrl(endpoint) {
  const host = window.location.hostname || 'localhost';
  const pagePort = window.location.port;
  const port = !pagePort || pagePort === '5500' ? '3000' : pagePort;
  return `http://${host}:${port}/api/${endpoint}`;
}

function getModelsUrl(provider) {
  return `${getApiUrl('models')}?provider=${encodeURIComponent(provider)}`;
}

async function readApiResponse(response) {
  const responseText = await response.text();
  if (!responseText.trim()) {
    throw new Error(`Server API memberikan respons kosong (HTTP ${response.status}). Pastikan "node server.js" sedang berjalan.`);
  }

  try {
    return JSON.parse(responseText);
  } catch {
    throw new Error(`Server API memberikan respons yang tidak valid (HTTP ${response.status}). Buka aplikasi lewat "node server.js" atau pastikan server berjalan di port 3000.`);
  }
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
      model: state.model,
      max_tokens: 8192,
      messages: promptMessages,
      system: 'Kamu adalah asisten AI yang ramah, ringkas, dan membantu.'
    };
  }

  if (state.provider === 'ollama') {
    return {
      model: state.model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      stream: false
    };
  }

  if (state.provider === 'openai' || state.provider === 'chatgpt') {
    return {
      model: state.model,
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
      temperature: 0.7
    };
  }

  return {
    model: state.model,
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    temperature: 0.7
  };
}

async function fetchAIReply(history, { planOnly = false, taskPlan = '' } = {}) {
  if (state.provider === 'none') {
    throw new Error('Pilih provider AI terlebih dahulu.');
  }

  if (state.provider === 'demo') {
    if (planOnly) return '1. Memahami permintaan\n2. Menyusun langkah yang diperlukan\n3. Menyiapkan jawaban yang jelas';
    const randomText = demoResponses[Math.floor(Math.random() * demoResponses.length)];
    return randomText;
  }

  if (state.provider !== 'gemini' && state.provider !== 'openai' && state.provider !== 'chatgpt' && state.provider !== 'anthropic' && state.provider !== 'ollama' && state.provider !== 'openrouter') {
    throw new Error('Server belum tersedia untuk provider ini.');
  }

  ensureProviderReady();

  const payload = {
    provider: state.provider,
    model: state.model,
    codingMode: state.codingMode,
    planOnly,
    taskPlan,
    messages: history.map((m) => ({
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: m.content,
      image: m.image || null
    }))
  };

  let res;
  try {
    res = await fetch(getApiUrl('chat'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new Error('Server tidak aktif. Jalankan "node server.js", lalu coba lagi.');
  }

  const data = await readApiResponse(res);

  if (!res.ok) {
    throw new Error(data?.error || 'AI gagal memberikan jawaban.');
  }

  return data.reply || 'Tidak ada jawaban dari model.';
}

async function loadAvailableModels(provider) {
  const requestId = ++state.modelsRequestId;
  state.provider = provider;
  state.model = '';
  modelSelect.disabled = true;
  modelSelect.replaceChildren(new Option('Memuat daftar model…', ''));
  selectedModelId.textContent = 'Mengambil model yang tersedia dari provider.';

  if (provider === 'none') {
    modelSelect.replaceChildren(new Option('Pilih provider terlebih dahulu', ''));
    updateConnectionStatus('Pilih provider', 'warn');
    return;
  }

  if (provider !== 'demo') {
    updateConnectionStatus('Memuat model…', 'warn');
  }

  try {
    const response = await fetch(getModelsUrl(provider));
    const data = await readApiResponse(response);
    if (!response.ok) {
      throw new Error(data?.error || 'Gagal memuat daftar model.');
    }
    if (requestId !== state.modelsRequestId) return;

    const models = Array.isArray(data.models)
      ? data.models.filter((model) => model && typeof model.id === 'string' && model.id.trim())
      : [];
    if (!models.length) {
      throw new Error('Provider tidak memiliki model chat yang tersedia.');
    }

    modelSelect.replaceChildren();
    models.forEach((model) => {
      const option = document.createElement('option');
      option.value = model.id;
      option.textContent = model.name || model.id;
      option.title = model.id;
      modelSelect.appendChild(option);
    });

    const savedModel = state.modelSelections.get(provider);
    const preferredModel = models.some((model) => model.id === savedModel)
      ? savedModel
      : (models.some((model) => model.id === data.defaultModel) ? data.defaultModel : models[0].id);
    modelSelect.value = preferredModel;
    modelSelect.disabled = false;
    state.model = preferredModel;
    state.modelSelections.set(provider, preferredModel);
    selectedModelId.textContent = `ID model API: ${preferredModel}`;
    ensureProviderReady();
  } catch (error) {
    if (requestId !== state.modelsRequestId) return;
    state.model = '';
    modelSelect.disabled = true;
    modelSelect.replaceChildren(new Option('Model gagal dimuat', ''));
    selectedModelId.textContent = error.message;
    updateConnectionStatus('Gagal memuat model', 'warn');
  }
}

async function fetchAIImage(prompt, aspectRatio, referenceImage, imageStyle) {
  const styledPrompt = imageStyle
    ? `${prompt}\n\nGaya visual: ${imageStyle}.`
    : prompt;
  let res;
  try {
    res = await fetch(getApiUrl('images'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt: styledPrompt,
        aspectRatio,
        referenceImage: referenceImage?.data ? {
          data: referenceImage.data,
          mimeType: referenceImage.mimeType
        } : null
      })
    });
  } catch {
    throw new Error('Server tidak aktif. Jalankan "node server.js", lalu coba lagi.');
  }

  const data = await readApiResponse(res);
  if (!res.ok) {
    throw new Error(data?.error || 'AI gagal membuat gambar.');
  }
  if (!data.image?.data) {
    throw new Error('Gemini tidak mengembalikan gambar. Coba ubah deskripsi atau model gambar.');
  }
  return { text: data.text || 'Gambar berhasil dibuat.', image: data.image };
}

function applyTheme(theme) {
  document.body.classList.toggle('theme-light', theme === 'light');
  themeToggle.setAttribute('aria-label', theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang');
}

function autoResizeTextarea() {
  userInput.style.height = 'auto';
  userInput.style.height = Math.min(userInput.scrollHeight, 220) + 'px';
}

async function handleSubmit(event) {
  event.preventDefault();
  if (state.replyInProgress) return;
  await state.attachmentReady;
  const text = userInput.value.trim();
  if (!text && !state.attachment) return;

  addMessage('user', text, state.attachment);
  clearAttachment();
  userInput.value = '';
  autoResizeTextarea();

  const history = getChatHistory();

  const replyPlaceholder = document.createElement('div');
  replyPlaceholder.className = 'message assistant';
  const avatar = document.createElement('div');
  avatar.className = 'avatar';
  avatar.innerHTML = ASSISTANT_ICON;
  const bubble = document.createElement('div');
  bubble.className = 'bubble';
  const workPanel = createWorkPanel();
  replyPlaceholder.appendChild(avatar);
  replyPlaceholder.appendChild(bubble);
  bubble.appendChild(workPanel);
  chatMessages.appendChild(replyPlaceholder);
  scrollToBottom();
  setReplyInProgress(true);

  if (state.imageMode) {
    const imagePrompt = text || (state.attachment ? 'Edit gambar ini sesuai permintaan.' : '');
    const imageAspectRatio = aspectRatioSelect.value;
    const imageStyle = state.imageStyle;
    const referenceImage = history[history.length - 1]?.image;
    startWorkPanel(workPanel, 'Membuat gambar');
    updateWorkPanel(workPanel, 'Membuat gambar', 'AI sedang menggambar sesuai deskripsi dan rasio yang dipilih.');
    const imageRequest = () => fetchAIImage(imagePrompt, imageAspectRatio, referenceImage, imageStyle);
    try {
      const answer = await imageRequest();
      renderAssistantReply(replyPlaceholder, bubble, answer, workPanel);
    } catch (error) {
      showRetryMessage(replyPlaceholder, bubble, error, history, workPanel, '', imageRequest);
    }
    setReplyInProgress(false);
    return;
  }

  try {
    const plan = await fetchAIReply(history, { planOnly: true });
    const planText = typeof plan === 'string' ? plan : plan?.text || '';
    updateWorkPanel(workPanel, 'Mengerjakan sesuai rencana', planText);
    const answer = await fetchAIReply(history, { taskPlan: planText });
    renderAssistantReply(replyPlaceholder, bubble, answer, workPanel);
  } catch (error) {
    showRetryMessage(replyPlaceholder, bubble, error, history, workPanel, '');
  } finally {
    setReplyInProgress(false);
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

  if (state.provider === 'gemini' || state.provider === 'openai' || state.provider === 'chatgpt' || state.provider === 'anthropic' || state.provider === 'ollama' || state.provider === 'openrouter') {
    updateConnectionStatus('Server aman siap', 'ok');
    return;
  }

  updateConnectionStatus('Server belum tersedia', 'warn');
}

function saveSettings() {
  state.provider = providerSelect.value;
  state.model = modelSelect.value;
  state.apiKey = '';
  state.apiUrl = 'http://localhost:3000/api/chat';

  ensureProviderReady();

  if (state.provider === 'none') {
    addMessage('assistant', 'Pilih provider AI terlebih dahulu. Setelah itu chat siap digunakan.');
    return;
  }

  if (!state.model) {
    addMessage('assistant', 'Pilih model yang tersedia dari daftar sebelum menyimpan pengaturan.');
    updateConnectionStatus('Pilih model', 'warn');
    return;
  }

  if (state.provider !== 'demo' && state.provider !== 'gemini' && state.provider !== 'openai' && state.provider !== 'chatgpt' && state.provider !== 'anthropic' && state.provider !== 'ollama' && state.provider !== 'openrouter') {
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
  } else if (state.provider === 'ollama') {
    msg = 'Mode: Ollama. Pastikan aplikasi Ollama dan model pilihanmu sedang tersedia.';
  } else if (state.provider === 'openrouter') {
    msg = 'Mode: OpenRouter. Model yang dipilih akan dikirim melalui OpenRouter.';
  }
  addMessage('assistant', `${msg} Model aktif: ${state.model}.`);
}

function syncSidebarVisibility() {
  if (!sidebar || !appShell) return;

  const isMobile = window.matchMedia('(max-width: 860px)').matches;
  const isCollapsed = sidebar.classList.contains('collapsed');

  if (sidebarToggle) sidebarToggle.style.display = 'inline-flex';
  if (sidebarClose) sidebarClose.style.display = isMobile || !isCollapsed ? 'inline-flex' : 'none';
  if (sidebarBackdrop) sidebarBackdrop.hidden = !isMobile || isCollapsed;
  document.body.classList.toggle('sidebar-open', isMobile && !isCollapsed);

  appShell.classList.toggle('sidebar-collapsed', isCollapsed);
  if (sidebarToggle) sidebarToggle.setAttribute('aria-expanded', String(!isCollapsed));
}

function toggleSidebar() {
  if (!sidebar || !appShell) return;

  sidebar.classList.toggle('collapsed');
  syncSidebarVisibility();
}

chatForm.addEventListener('submit', handleSubmit);
newConversationBtn.addEventListener('click', startNewConversation);
downloadActiveBtn.addEventListener('click', () => {
  const activeConversation = conversations.find((conversation) => conversation.id === activeConversationId);
  if (activeConversation) downloadConversation(activeConversation);
});
attachButton.addEventListener('click', () => imageInput.click());
imageInput.addEventListener('change', () => setAttachment(imageInput.files[0]));
removeAttachment.addEventListener('click', clearAttachment);
imageModeToggle.addEventListener('click', () => {
  state.imageMode = !state.imageMode;
  imageModeToggle.setAttribute('aria-pressed', String(state.imageMode));
  imageControls.hidden = !state.imageMode;
  userInput.placeholder = state.imageMode
    ? 'Jelaskan gambar yang ingin dibuat atau edit…'
    : 'Ketik pesan atau tempel kode panjang…';
  if (!state.imageMode) {
    state.imageStyle = '';
    imageStyleChips.forEach((chip) => chip.setAttribute('aria-pressed', 'false'));
  }
});
imageStyleChips.forEach((chip) => {
  chip.addEventListener('click', () => {
    const wasSelected = chip.getAttribute('aria-pressed') === 'true';
    imageStyleChips.forEach((item) => item.setAttribute('aria-pressed', 'false'));
    state.imageStyle = wasSelected ? '' : chip.dataset.style;
    if (!wasSelected) chip.setAttribute('aria-pressed', 'true');
  });
});
chatMessages.addEventListener('click', async (event) => {
  const action = event.target.closest('[data-action]');
  if (!action) return;
  const message = action.closest('.message');
  const data = JSON.parse(message.dataset.message || '{}');
  if (action.dataset.action === 'copy') {
    await navigator.clipboard.writeText(data.content || '');
    action.textContent = 'Disalin';
    window.setTimeout(() => { action.textContent = 'Salin'; }, 1400);
  } else if (action.dataset.action === 'copy-code') {
    const code = action.closest('.code-card').querySelector('pre code').textContent;
    await navigator.clipboard.writeText(code);
    action.textContent = 'Disalin';
    window.setTimeout(() => { action.textContent = 'Salin kode'; }, 1400);
  } else if (action.dataset.action === 'use') {
    if (data.content) userInput.value = data.content;
    if (data.image?.data) {
      state.attachment = data.image;
      attachmentImage.src = data.image.data;
      attachmentName.textContent = data.image.name || 'gambar-dari-gemini';
      attachmentPreview.hidden = false;
    }
    autoResizeTextarea();
    userInput.focus();
  } else if (action.dataset.action === 'download-image' && data.image?.data) {
    const downloadLink = document.createElement('a');
    downloadLink.href = data.image.data;
    downloadLink.download = data.image.name || 'ai-gen.png';
    downloadLink.click();
  }
});
saveSettingsBtn.addEventListener('click', saveSettings);
userInput.addEventListener('input', autoResizeTextarea);
userInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault();
    chatForm.requestSubmit();
  }
});
document.getElementById('codingModeToggle').addEventListener('click', (event) => {
  state.codingMode = !state.codingMode;
  event.currentTarget.setAttribute('aria-pressed', String(state.codingMode));
});
if (sidebarToggle) {
  sidebarToggle.addEventListener('click', toggleSidebar);
}
if (sidebarClose) {
  sidebarClose.addEventListener('click', toggleSidebar);
}
if (sidebarBackdrop) {
  sidebarBackdrop.addEventListener('click', toggleSidebar);
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && sidebar && !sidebar.classList.contains('collapsed') && window.matchMedia('(max-width: 860px)').matches) {
    toggleSidebar();
  }
});
let previousMobileLayout = window.matchMedia('(max-width: 860px)').matches;
if (previousMobileLayout) sidebar.classList.add('collapsed');
window.addEventListener('resize', () => {
  const isMobile = window.matchMedia('(max-width: 860px)').matches;
  if (isMobile !== previousMobileLayout) {
    sidebar.classList.toggle('collapsed', isMobile);
    previousMobileLayout = isMobile;
  }
  syncSidebarVisibility();
});
syncSidebarVisibility();
themeToggle.addEventListener('click', () => {
  const nextTheme = document.body.classList.contains('theme-light') ? 'dark' : 'light';
  applyTheme(nextTheme);
});

applyTheme('dark');
autoResizeTextarea();
initializeConversations();

modelSelect.addEventListener('change', () => {
  state.model = modelSelect.value;
  if (state.provider && state.model) {
    state.modelSelections.set(state.provider, state.model);
  }
  selectedModelId.textContent = state.model ? `ID model API: ${state.model}` : 'Pilih model dari daftar.';
});

providerSelect.addEventListener('change', async () => {
  if (state.provider && state.model) {
    state.modelSelections.set(state.provider, state.model);
  }
  await loadAvailableModels(providerSelect.value);
});

providerSelect.value = 'none';
modelSelect.replaceChildren(new Option('Pilih provider terlebih dahulu', ''));
modelSelect.disabled = true;
state.provider = 'none';
state.model = '';
state.apiUrl = 'http://localhost:3000/api/chat';
ensureProviderReady();
