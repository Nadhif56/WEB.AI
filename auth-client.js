const accountName = document.getElementById('accountName');
const accountEmail = document.getElementById('accountEmail');
const accountAvatar = document.getElementById('accountAvatar');
const logoutButton = document.getElementById('logoutButton');
const accountStatus = document.getElementById('accountStatus');

async function loadCurrentUser() {
  try {
    const response = await fetch('/api/auth/me', {
      headers: { Accept: 'application/json' },
      cache: 'no-store'
    });
    if (response.status === 401) {
      window.location.replace('/login?error=session_expired');
      return;
    }
    if (!response.ok) throw new Error('Profil tidak dapat dimuat.');
    const { user } = await response.json();
    accountName.textContent = user.name || user.email;
    accountEmail.textContent = user.email;
    if (user.picture) {
      accountAvatar.src = user.picture;
      accountAvatar.hidden = false;
    }
    window.dispatchEvent(new CustomEvent('ai-gen-user-ready', { detail: { user } }));
  } catch {
    accountStatus.textContent = 'Profil tidak dapat dimuat. Muat ulang halaman untuk mencoba kembali.';
    accountStatus.hidden = false;
    accountStatus.setAttribute('role', 'alert');
  }
}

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
