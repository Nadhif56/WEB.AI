const accountName = document.getElementById('accountName');
const accountEmail = document.getElementById('accountEmail');
const accountAvatar = document.getElementById('accountAvatar');
const accountAvatarPlaceholder = document.getElementById('accountAvatarPlaceholder');
const popoverAvatar = document.getElementById('popoverAvatar');
const popoverAvatarPlaceholder = document.getElementById('popoverAvatarPlaceholder');
const profileTrigger = document.getElementById('profileTrigger');
const profilePopover = document.getElementById('profilePopover');
const avatarInput = document.getElementById('avatarInput');
const logoutButton = document.getElementById('logoutButton');
const accountStatus = document.getElementById('accountStatus');
const profileFeedback = document.getElementById('profileFeedback');
const redeemForm = document.getElementById('redeemForm');
const redeemInput = document.getElementById('redeemCode');
const redeemSubmit = document.getElementById('redeemSubmit');
let subscriptionRefreshTimer = null;

function setAvatar(image, placeholder, picture) {
  if (picture) {
    image.src = picture;
    image.hidden = false;
    placeholder.hidden = true;
    image.onerror = () => {
      image.hidden = true;
      placeholder.hidden = false;
      image.removeAttribute('src');
    };
  } else {
    image.hidden = true;
    image.removeAttribute('src');
    placeholder.hidden = false;
  }
}

function updateOrderLinks(user) {
  document.querySelectorAll('.plan-order-link').forEach((link) => {
    const plan = link.dataset.plan;
    const subject = `Pesan Paket ${plan} AI-GEN`;
    const body = [
      'Halo Admin, saya ingin memesan paket AI-GEN.',
      `Paket: ${plan}`,
      `Nama: ${user.name || '-'}`,
      `Email akun: ${user.email || '-'}`
    ].join('\n');
    link.href = `mailto:dragonstrong666@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  });
}

function updateEntitlements(subscription) {
  const imageButton = document.getElementById('imageModeToggle');
  const codingButton = document.getElementById('codingModeToggle');
  imageButton.disabled = !subscription.imageGeneration;
  imageButton.title = subscription.imageGeneration
    ? 'Buat gambar menggunakan AI'
    : 'Pembuatan gambar tersedia mulai paket Pro';
  codingButton.disabled = !subscription.codingMode;
  codingButton.title = subscription.codingMode
    ? 'Aktifkan mode mitra coding'
    : 'Mode mitra coding tersedia mulai paket Pro';
  imageButton.setAttribute('aria-description', subscription.imageGeneration ? '' : 'Perlu paket Pro atau Ultra.');
  codingButton.setAttribute('aria-description', subscription.codingMode ? '' : 'Perlu paket Pro atau Ultra.');
  const attachButton = document.getElementById('attachButton');
  attachButton.disabled = false;
  attachButton.title = subscription.imageGeneration
    ? 'Tambahkan gambar atau file (atau tempel Ctrl+V)'
    : 'Tambahkan file teks/kode/PDF (gambar mulai paket Pro)';
  const workPlanButton = document.getElementById('workPlanToggle');
  if (workPlanButton) {
    workPlanButton.hidden = !subscription.workPlan;
    workPlanButton.disabled = !subscription.workPlan;
    workPlanButton.title = subscription.workPlan
      ? 'Nyalakan atau matikan rencana kerja AI (matikan untuk hemat token)'
      : 'Rencana kerja AI tersedia mulai paket Basic';
  }
}

function renderSubscription(subscription) {
  document.getElementById('currentPlan').textContent = subscription.label;
  const expiry = document.getElementById('planExpiry');
  if (subscription.expiresAt && subscription.daysRemaining > 0) {
    const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(subscription.expiresAt));
    expiry.textContent = `${subscription.daysRemaining} hari tersisa · berakhir ${date}`;
  } else if (subscription.permanentAccess) {
    expiry.textContent = 'Akses penuh administrator · tanpa masa aktif';
  } else {
    expiry.textContent = 'Paket Gratis · belum ada masa aktif berbayar';
  }
  updateEntitlements(subscription);
  if (subscriptionRefreshTimer) window.clearTimeout(subscriptionRefreshTimer);
  if (subscription.expiresAt) {
    const remaining = new Date(subscription.expiresAt).getTime() - Date.now();
    if (remaining > 0) {
      subscriptionRefreshTimer = window.setTimeout(loadCurrentUser, Math.min(remaining + 1000, 24 * 60 * 60 * 1000));
    }
  }
}

function showProfileFeedback(message, isError = false) {
  profileFeedback.textContent = message;
  profileFeedback.hidden = false;
  profileFeedback.classList.toggle('is-error', isError);
  profileFeedback.setAttribute('role', isError ? 'alert' : 'status');
}

function finishSessionLoading() {
  document.body.classList.remove('is-checking-session');
  const overlay = document.getElementById('sessionLoadingOverlay');
  if (overlay) {
    overlay.classList.add('is-hidden');
    window.setTimeout(() => overlay.remove(), 260);
  }
}

function applyAccount(data) {
  const user = data.user;
  const subscription = data.subscription;
  accountName.textContent = user.name || user.email;
  accountEmail.textContent = user.email;
  setAvatar(accountAvatar, accountAvatarPlaceholder, user.picture);
  setAvatar(popoverAvatar, popoverAvatarPlaceholder, user.picture);
  document.getElementById('adminDashboardLink').hidden = user.role !== 'admin';
  renderSubscription(subscription);
  updateOrderLinks(user);
  finishSessionLoading();
  window.dispatchEvent(new CustomEvent('ai-gen-user-ready', { detail: { user, subscription } }));
}

async function loadCurrentUser() {
  try {
    const response = await fetch('/api/account', {
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    });
    if (response.status === 401) {
      window.location.replace('/login?error=session_expired');
      return;
    }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Profil tidak dapat dimuat.');
    applyAccount(data);
  } catch (error) {
    finishSessionLoading();
    accountStatus.textContent = error.message || 'Profil tidak dapat dimuat. Muat ulang halaman untuk mencoba kembali.';
    accountStatus.hidden = false;
    accountStatus.setAttribute('role', 'alert');
  }
}

profileTrigger.addEventListener('click', () => {
  const opening = profilePopover.hidden;
  profilePopover.hidden = !opening;
  profileTrigger.setAttribute('aria-expanded', String(opening));
});

document.addEventListener('click', (event) => {
  if (!profilePopover.hidden && !event.target.closest('.profile-menu')) {
    profilePopover.hidden = true;
    profileTrigger.setAttribute('aria-expanded', 'false');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !profilePopover.hidden) {
    profilePopover.hidden = true;
    profileTrigger.setAttribute('aria-expanded', 'false');
    profileTrigger.focus();
  }
});

document.getElementById('changeAvatarButton').addEventListener('click', () => avatarInput.click());
avatarInput.addEventListener('change', async () => {
  const file = avatarInput.files[0];
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024) {
    showProfileFeedback('Pilih gambar JPG, PNG, atau WebP maksimal 2 MB.', true);
    avatarInput.value = '';
    return;
  }
  const extension = file.name.split('.').pop().toLowerCase();
  if (!['jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
    showProfileFeedback('Ekstensi file foto profil tidak didukung.', true);
    avatarInput.value = '';
    return;
  }
  const normalizedName = file.name.replace(/\.[^.]+$/, `.${extension === 'jpeg' ? 'jpg' : extension}`);
  const changeButton = document.getElementById('changeAvatarButton');
  changeButton.disabled = true;
  showProfileFeedback('Mengunggah foto profil…');
  try {
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('File foto tidak dapat dibaca.'));
      reader.readAsDataURL(file);
    });
    const response = await fetch('/api/account/avatar', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: normalizedName,
        mimeType: file.type,
        dataBase64: String(dataUrl).split(',')[1]
      })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Foto profil gagal diunggah.');
    await loadCurrentUser();
    showProfileFeedback(data.message || 'Foto profil berhasil diperbarui.');
  } catch (error) {
    showProfileFeedback(error.message, true);
  } finally {
    changeButton.disabled = false;
    avatarInput.value = '';
  }
});

redeemForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  redeemSubmit.disabled = true;
  redeemSubmit.textContent = 'Memeriksa…';
  try {
    const response = await fetch('/api/account/redeem', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: redeemInput.value.trim().toUpperCase() })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Kode redeem tidak dapat digunakan.');
    redeemInput.value = '';
    renderSubscription(data.subscription);
    showProfileFeedback(data.message || 'Paket berhasil diaktifkan.');
    window.dispatchEvent(new CustomEvent('ai-gen-subscription-updated', { detail: data.subscription }));
  } catch (error) {
    showProfileFeedback(error.message, true);
  } finally {
    redeemSubmit.disabled = false;
    redeemSubmit.textContent = 'Aktifkan';
  }
});

logoutButton.addEventListener('click', async () => {
  logoutButton.disabled = true;
  logoutButton.textContent = 'Keluar…';
  try {
    const response = await fetch('/api/auth/logout', {
      method: 'POST',
      headers: { Accept: 'application/json' }
    });
    if (!response.ok) throw new Error('Logout gagal.');
    window.location.replace('/login');
  } catch {
    logoutButton.disabled = false;
    logoutButton.textContent = 'Keluar';
    accountStatus.textContent = 'Sesi belum dapat diakhiri. Periksa koneksi lalu coba lagi.';
    accountStatus.hidden = false;
    accountStatus.setAttribute('role', 'alert');
  }
});

loadCurrentUser();
