const passwordForm = document.getElementById('passwordForm');
const passwordError = document.getElementById('passwordError');

passwordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const form = new FormData(passwordForm);
  const currentPassword = form.get('currentPassword');
  const newPassword = form.get('newPassword');
  const confirmPassword = form.get('confirmPassword');
  if (newPassword !== confirmPassword) {
    passwordError.textContent = 'Kata sandi baru dan konfirmasi belum sama.';
    passwordError.hidden = false;
    return;
  }
  const button = passwordForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const response = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ currentPassword, newPassword })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Kata sandi belum dapat diperbarui.');
    window.location.replace(data.redirect || '/dashboard');
  } catch (error) {
    passwordError.textContent = error.message || 'Kata sandi belum dapat diperbarui.';
    passwordError.hidden = false;
  } finally {
    button.disabled = false;
  }
});

document.getElementById('passwordLogout').addEventListener('click', async () => {
  await fetch('/api/auth/logout', { method: 'POST', headers: { Accept: 'application/json' } });
  window.location.replace('/login');
});
