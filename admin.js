const adminNotice = document.getElementById('adminNotice');
const usersBody = document.getElementById('usersBody');
const rolesList = document.getElementById('rolesList');
const newsList = document.getElementById('newsList');
const redeemsBody = document.getElementById('redeemsBody');
const redeemAdminForm = document.getElementById('redeemAdminForm');
const newsForm = document.getElementById('newsForm');
const userSearch = document.getElementById('userSearch');
const thumbnailFile = document.getElementById('thumbnailFile');
const thumbnailPreview = document.getElementById('thumbnailPreview');
const newsPreviewTitle = document.getElementById('newsPreviewTitle');
const newsPreviewExcerpt = document.getElementById('newsPreviewExcerpt');
const newsPreviewContent = document.getElementById('newsPreviewContent');
const panels = [...document.querySelectorAll('.admin-panel')];

let users = [];
let roles = [];
let newsItems = [];
let redeemItems = [];

function showNotice(message, isError = false) {
  adminNotice.textContent = message;
  adminNotice.hidden = false;
  adminNotice.classList.toggle('is-error', isError);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    cache: 'no-store',
    ...options,
    headers: {
      Accept: 'application/json',
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...options.headers
    }
  });
  if (response.status === 401) {
    window.location.replace('/login?error=session_expired');
    throw new Error('Silakan masuk kembali.');
  }
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(data.error || 'Permintaan gagal.');
  return data;
}

function createCell(label, value) {
  const cell = document.createElement('td');
  cell.dataset.label = label;
  if (value instanceof Node) cell.appendChild(value);
  else cell.textContent = value;
  return cell;
}

function updateStats() {
  const statUsers = document.getElementById('statUsers');
  const statRoles = document.getElementById('statRoles');
  const statNews = document.getElementById('statNews');
  const statRedeems = document.getElementById('statRedeems');
  if (statUsers) statUsers.textContent = String(users.length);
  if (statRoles) statRoles.textContent = String(roles.length);
  if (statNews) statNews.textContent = String(newsItems.filter((n) => n.status === 'published').length);
  if (statRedeems) statRedeems.textContent = String(redeemItems.filter((r) => !r.used_by && !r.redeemed_by && r.status !== 'used').length);
}

function renderUsers() {
  updateStats();
  usersBody.replaceChildren();
  const query = userSearch.value.trim().toLowerCase();
  const visibleUsers = users.filter((user) =>
    `${user.name || ''} ${user.email || ''}`.toLowerCase().includes(query)
  );
  if (!visibleUsers.length) {
    const row = document.createElement('tr');
    const cell = createCell('', users.length ? 'Tidak ada pengguna yang cocok dengan pencarian.' : 'Belum ada pengguna.');
    cell.colSpan = 5;
    row.appendChild(cell);
    usersBody.appendChild(row);
    return;
  }
  visibleUsers.forEach((user) => {
    const row = document.createElement('tr');
    const identity = document.createElement('div');
    const name = document.createElement('span');
    name.className = 'user-name';
    name.textContent = user.name || 'Tanpa nama';
    const email = document.createElement('span');
    email.className = 'user-email';
    email.textContent = user.email;
    identity.append(name, email);

    const roleSelect = document.createElement('select');
    roleSelect.setAttribute('aria-label', `Role untuk ${user.email}`);
    roles.forEach((role) => {
      const option = new Option(role.name, role.id, false, role.id === user.role_id);
      roleSelect.add(option);
    });
    const statusSelect = document.createElement('select');
    statusSelect.setAttribute('aria-label', `Status untuk ${user.email}`);
    [['active', 'Aktif'], ['blocked', 'Nonaktif']].forEach(([value, label]) => {
      statusSelect.add(new Option(label, value, false, value === user.status));
    });
    const date = document.createElement('span');
    const created = new Date(user.created_at);
    date.textContent = Number.isNaN(created.getTime()) ? '-' : created.toLocaleDateString('id-ID');
    const actions = document.createElement('div');
    actions.className = 'row-actions';
    const save = document.createElement('button');
    save.type = 'button';
    save.textContent = 'Simpan';
    save.addEventListener('click', async () => {
      save.disabled = true;
      try {
        await api('/api/admin/users', {
          method: 'PATCH',
          body: JSON.stringify({ id: user.id, role_id: roleSelect.value, status: statusSelect.value })
        });
        showNotice('Perubahan pengguna berhasil disimpan.');
        await loadUsers();
      } catch (error) {
        showNotice(error.message, true);
      } finally {
        save.disabled = false;
      }
    });
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.textContent = 'Hapus';
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Hapus akun ${user.email}? Tindakan ini tidak dapat dibatalkan.`)) return;
      remove.disabled = true;
      try {
        await api(`/api/admin/users/${encodeURIComponent(user.id)}`, { method: 'DELETE' });
        showNotice('Akun berhasil dihapus.');
        await loadUsers();
      } catch (error) {
        showNotice(error.message, true);
      } finally {
        remove.disabled = false;
      }
    });
    actions.append(save, remove);
    row.append(
      createCell('Akun', identity),
      createCell('Role', roleSelect),
      createCell('Status', statusSelect),
      createCell('Dibuat', date),
      createCell('Aksi', actions)
    );
    usersBody.appendChild(row);
  });
}

userSearch.addEventListener('input', renderUsers);

async function loadUsers() {
  const data = await api('/api/admin/users');
  users = data.users;
  roles = data.roles;
  renderUsers();
}

function parsePermissions(role) {
  try {
    return Array.isArray(role.permissions) ? role.permissions : JSON.parse(role.permissions || '[]');
  } catch {
    return [];
  }
}

function renderRoles() {
  updateStats();
  rolesList.replaceChildren();
  if (!roles.length) {
    rolesList.textContent = 'Belum ada role.';
    return;
  }
  roles.forEach((role) => {
    const card = document.createElement('article');
    card.className = 'role-card';
    const title = document.createElement('h3');
    title.textContent = role.name;
    const description = document.createElement('p');
    description.textContent = role.description || 'Belum ada deskripsi.';
    const permissions = document.createElement('div');
    permissions.className = 'role-permissions';
    permissions.textContent = `Izin: ${parsePermissions(role).join(', ') || 'tidak ada'}`;
    card.append(title, description);
    if (role.is_system === true || String(role.is_system).toLowerCase() === 'true') {
      const badge = document.createElement('span');
      badge.className = 'system-badge';
      badge.textContent = 'Role sistem';
      card.appendChild(badge);
    } else {
      const actions = document.createElement('div');
      actions.className = 'role-actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.textContent = 'Edit role';
      const remove = document.createElement('button');
      remove.className = 'danger';
      remove.type = 'button';
      remove.textContent = 'Hapus';
      remove.addEventListener('click', async () => {
        if (!window.confirm(`Hapus role "${role.name}"?`)) return;
        try {
          await api(`/api/admin/roles/${encodeURIComponent(role.id)}`, { method: 'DELETE' });
          await loadRoles();
          showNotice('Role berhasil dihapus.');
        } catch (error) {
          showNotice(error.message, true);
        }
      });
      const editor = document.createElement('form');
      editor.className = 'role-editor';
      editor.hidden = true;
      const descriptionLabel = document.createElement('label');
      descriptionLabel.textContent = 'Deskripsi';
      const descriptionInput = document.createElement('textarea');
      descriptionInput.name = 'description';
      descriptionInput.maxLength = 240;
      descriptionInput.value = role.description || '';
      descriptionLabel.appendChild(descriptionInput);
      const permissionSet = document.createElement('fieldset');
      const legend = document.createElement('legend');
      legend.textContent = 'Izin';
      permissionSet.appendChild(legend);
      [
        ['chat.use', 'Chat'],
        ['users.manage', 'Pengguna'],
        ['roles.manage', 'Role'],
        ['news.manage', 'Berita']
      ].forEach(([value, labelText]) => {
        const label = document.createElement('label');
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.name = 'permissions';
        checkbox.value = value;
        checkbox.checked = parsePermissions(role).includes(value);
        label.append(checkbox, document.createTextNode(labelText));
        permissionSet.appendChild(label);
      });
      const editorActions = document.createElement('div');
      editorActions.className = 'role-actions';
      const save = document.createElement('button');
      save.type = 'submit';
      save.textContent = 'Simpan';
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.textContent = 'Batal';
      cancel.addEventListener('click', () => {
        editor.hidden = true;
        actions.hidden = false;
      });
      editorActions.append(save, cancel);
      editor.append(descriptionLabel, permissionSet, editorActions);
      editor.addEventListener('submit', async (event) => {
        event.preventDefault();
        const data = new FormData(editor);
        save.disabled = true;
        try {
          await api(`/api/admin/roles/${encodeURIComponent(role.id)}`, {
            method: 'PATCH',
            body: JSON.stringify({
              description: data.get('description'),
              permissions: data.getAll('permissions')
            })
          });
          await loadRoles();
          showNotice('Role berhasil diperbarui.');
        } catch (error) {
          showNotice(error.message, true);
        } finally {
          save.disabled = false;
        }
      });
      edit.addEventListener('click', () => {
        editor.hidden = false;
        actions.hidden = true;
        descriptionInput.focus();
      });
      actions.append(edit, remove);
      card.append(actions, editor);
    }
    card.appendChild(permissions);
    rolesList.appendChild(card);
  });
}

async function loadRoles() {
  roles = (await api('/api/admin/roles')).roles;
  renderRoles();
}

function renderNews() {
  updateStats();
  newsList.replaceChildren();
  if (!newsItems.length) {
    newsList.textContent = 'Belum ada berita. Buat berita pertama melalui formulir.';
    return;
  }
  newsItems.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'news-list-item';
    const details = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = item.title;
    const status = document.createElement('small');
    status.textContent = item.status === 'published' ? 'Published' : 'Draft';
    details.append(title, status);
    const edit = document.createElement('button');
    edit.type = 'button';
    edit.textContent = 'Edit';
    edit.addEventListener('click', () => populateNewsForm(item));
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.textContent = 'Hapus';
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Hapus berita "${item.title}"? Tindakan ini tidak dapat dibatalkan.`)) return;
      try {
        await api(`/api/admin/news/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
        await loadNews();
        showNotice('Berita berhasil dihapus.');
      } catch (error) {
        showNotice(error.message, true);
      }
    });
    const actions = document.createElement('div');
    actions.className = 'role-actions';
    actions.append(edit, remove);
    row.append(details, actions);
    newsList.appendChild(row);
  });
}

async function loadNews() {
  newsItems = (await api('/api/admin/news')).news;
  renderNews();
}

function renderRedeems() {
  updateStats();
  redeemsBody.replaceChildren();
  if (!redeemItems.length) {
    const row = document.createElement('tr');
    const cell = createCell('', 'Belum ada kode redeem.');
    cell.colSpan = 5;
    row.appendChild(cell);
    redeemsBody.appendChild(row);
    return;
  }
  redeemItems.forEach((item) => {
    const row = document.createElement('tr');
    const used = String(item.status).toLowerCase() === 'used';
    const redeemedDate = item.redeemed_at ? new Date(item.redeemed_at) : null;
    const usedBy = used
      ? `${item.redeemed_by_email || 'Akun dihapus'}${redeemedDate && !Number.isNaN(redeemedDate.getTime()) ? ` · ${redeemedDate.toLocaleDateString('id-ID')}` : ''}`
      : '—';
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'danger';
    remove.textContent = 'Hapus';
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Hapus kode ${item.code}?${used ? ' Kode ini sudah pernah dipakai.' : ''}`)) return;
      remove.disabled = true;
      try {
        await api(`/api/admin/redeems/${encodeURIComponent(item.code)}`, { method: 'DELETE' });
        await loadRedeems();
        showNotice('Kode redeem berhasil dihapus.');
      } catch (error) {
        showNotice(error.message, true);
      } finally {
        remove.disabled = false;
      }
    });
    const action = document.createElement('div');
    action.className = 'row-actions';
    action.appendChild(remove);
    row.append(
      createCell('Kode', item.code),
      createCell('Paket', String(item.plan || '').toUpperCase()),
      createCell('Status', used ? 'Sudah dipakai' : 'Tersedia'),
      createCell('Dipakai oleh', usedBy),
      createCell('Aksi', action)
    );
    redeemsBody.appendChild(row);
  });
}

async function loadRedeems() {
  redeemItems = (await api('/api/admin/redeems')).redeems;
  renderRedeems();
}

redeemAdminForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const submitButton = form.querySelector('button[type="submit"]');
  const data = Object.fromEntries(new FormData(form).entries());
  submitButton.disabled = true;
  try {
    await api('/api/admin/redeems', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    form.reset();
    await loadRedeems();
    showNotice('Kode redeem berhasil ditambahkan.');
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});

function populateNewsForm(item) {
  for (const [key, value] of Object.entries(item)) {
    const field = newsForm.elements.namedItem(key);
    if (field && 'value' in field) field.value = value || '';
  }
  thumbnailPreview.src = item.thumbnail_path || '';
  thumbnailPreview.hidden = !item.thumbnail_path;
  updateNewsPreview();
  document.getElementById('newsTitle').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function clearNewsForm() {
  newsForm.reset();
  newsForm.elements.namedItem('id').value = '';
  newsForm.elements.namedItem('thumbnail_path').value = '';
  thumbnailPreview.removeAttribute('src');
  thumbnailPreview.hidden = true;
  updateNewsPreview();
}

function updateNewsPreview() {
  newsPreviewTitle.textContent = newsForm.elements.namedItem('title').value || 'Judul berita';
  newsPreviewExcerpt.textContent = newsForm.elements.namedItem('excerpt').value || 'Ringkasan berita akan tampil di sini.';
  newsPreviewContent.textContent = newsForm.elements.namedItem('content').value || 'Isi berita akan tampil di sini.';
}

['title', 'excerpt', 'content'].forEach((name) => {
  newsForm.elements.namedItem(name).addEventListener('input', updateNewsPreview);
});

thumbnailFile.addEventListener('change', async () => {
  const file = thumbnailFile.files[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 3 * 1024 * 1024) {
    thumbnailFile.value = '';
    showNotice('Pilih gambar JPG, PNG, atau WebP maksimal 3 MB.', true);
    return;
  }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let binary = '';
    bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
    const uploaded = await api('/api/admin/upload', {
      method: 'POST',
      body: JSON.stringify({ name: file.name, mimeType: file.type, dataBase64: btoa(binary) })
    });
    const imageUrl = uploaded.url || uploaded.path;
    newsForm.elements.namedItem('thumbnail_path').value = imageUrl;
    thumbnailPreview.src = imageUrl;
    thumbnailPreview.hidden = false;
    showNotice('Thumbnail berhasil diunggah.');
  } catch (error) {
    showNotice(error.message, true);
  }
});

newsForm.elements.namedItem('title').addEventListener('input', (event) => {
  const slugField = newsForm.elements.namedItem('slug');
  if (!slugField.dataset.edited) {
    slugField.value = event.target.value.toLowerCase().normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
});
newsForm.elements.namedItem('slug').addEventListener('input', (event) => {
  event.target.dataset.edited = 'true';
});
newsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const formData = new FormData(newsForm);
  const data = Object.fromEntries(formData.entries());
  const id = data.id;
  delete data.id;
  const submitButton = newsForm.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  try {
    await api(id ? `/api/admin/news/${encodeURIComponent(id)}` : '/api/admin/news', {
      method: id ? 'PATCH' : 'POST',
      body: JSON.stringify(data)
    });
    showNotice('Berita berhasil disimpan.');
    clearNewsForm();
    await loadNews();
  } catch (error) {
    showNotice(error.message, true);
  } finally {
    submitButton.disabled = false;
  }
});
document.getElementById('resetNews').addEventListener('click', clearNewsForm);
document.getElementById('roleForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form).entries());
  data.permissions = new FormData(form).getAll('permissions');
  try {
    await api('/api/admin/roles', { method: 'POST', body: JSON.stringify(data) });
    form.reset();
    await loadRoles();
    await loadUsers();
    showNotice('Role baru berhasil dibuat.');
  } catch (error) {
    showNotice(error.message, true);
  }
});

document.querySelectorAll('.admin-tab').forEach((tab) => {
  tab.addEventListener('click', async () => {
    document.querySelectorAll('.admin-tab').forEach((item) => item.classList.toggle('is-active', item === tab));
    panels.forEach((panel) => {
      const active = panel.id === tab.dataset.panel;
      panel.hidden = !active;
      panel.classList.toggle('is-active', active);
    });
    try {
      if (tab.dataset.panel === 'usersPanel') await loadUsers();
      if (tab.dataset.panel === 'rolesPanel') await loadRoles();
      if (tab.dataset.panel === 'newsPanel') await loadNews();
      if (tab.dataset.panel === 'redeemsPanel') await loadRedeems();
    } catch (error) {
      showNotice(error.message, true);
    }
  });
});

document.getElementById('logoutButton').addEventListener('click', async () => {
  try {
    await api('/api/auth/logout', { method: 'POST' });
    window.location.replace('/login');
  } catch (error) {
    showNotice(error.message, true);
  }
});

function finishAdminSessionLoading() {
  document.body.classList.remove('is-checking-session');
  const overlay = document.getElementById('adminSessionOverlay');
  if (overlay) {
    overlay.classList.add('is-hidden');
    window.setTimeout(() => overlay.remove(), 260);
  }
}

api('/api/auth/me')
  .then(({ user }) => {
    if (!user || user.role !== 'admin') {
      window.location.replace('/chat');
      return null;
    }
    document.getElementById('adminIdentity').textContent = `${user.name} · ${user.email}`;
    finishAdminSessionLoading();
    return Promise.allSettled([loadUsers(), loadRoles(), loadNews(), loadRedeems()]);
  })
  .catch((error) => {
    finishAdminSessionLoading();
    showNotice(error.message, true);
  });

