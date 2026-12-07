const errorMessages = {
  cancelled: 'Proses masuk dibatalkan. Anda dapat mencoba lagi kapan saja.',
  csrf: 'Permintaan masuk tidak valid atau sudah kedaluwarsa. Silakan coba kembali.',
  auth_failed: 'Google tidak dapat memverifikasi proses masuk ini. Silakan coba kembali.',
  account_blocked: 'Akun ini tidak diizinkan untuk masuk. Hubungi administrator.',
  account_conflict: 'Akun Google ini sudah terhubung ke akun lain. Hubungi administrator.',
  not_configured: 'Login Google belum dikonfigurasi. Hubungi administrator aplikasi.',
  service_unavailable: 'Layanan login sedang tidak tersedia. Coba beberapa saat lagi.',
  authentication_required: 'Silakan masuk terlebih dahulu untuk melanjutkan.',
  session_expired: 'Sesi Anda telah berakhir. Silakan masuk kembali.',
  email_exists: 'Email ini sudah terdaftar. Silakan masuk dengan email tersebut.',
  invalid_credentials: 'Email atau kata sandi tidak cocok.',
  weak_password: 'Kata sandi harus memiliki minimal 12 karakter.',
  invalid_request: 'Periksa kembali nama, email, dan kata sandi Anda.'
};

const errorCode = new URLSearchParams(window.location.search).get('error');
const errorBox = document.getElementById('loginError');
if (errorCode && errorMessages[errorCode]) {
  errorBox.textContent = errorMessages[errorCode];
  errorBox.hidden = false;
}

const loginTab = document.getElementById('loginTab');
const registerTab = document.getElementById('registerTab');
const loginForm = document.getElementById('loginForm');
const registerForm = document.getElementById('registerForm');

function showAuthMode(mode) {
  const isLogin = mode === 'login';
  loginTab.classList.toggle('is-active', isLogin);
  registerTab.classList.toggle('is-active', !isLogin);
  loginTab.setAttribute('aria-selected', String(isLogin));
  registerTab.setAttribute('aria-selected', String(!isLogin));
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  errorBox.hidden = true;
}

loginTab.addEventListener('click', () => showAuthMode('login'));
registerTab.addEventListener('click', () => showAuthMode('register'));

async function submitAuthForm(form, endpoint, payload) {
  const button = form.querySelector('button[type="submit"]');
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = 'Memproses...';
  errorBox.hidden = true;
  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Permintaan belum dapat diproses.');
    window.location.replace(data.redirect || '/dashboard');
  } catch (error) {
    errorBox.textContent = error.message || 'Tidak dapat menghubungi server.';
    errorBox.hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!loginForm.reportValidity()) return;
  const form = new FormData(loginForm);
  submitAuthForm(loginForm, '/api/auth/login', {
    email: form.get('email'),
    password: form.get('password')
  });
});

registerForm.addEventListener('submit', (event) => {
  event.preventDefault();
  if (!registerForm.reportValidity()) return;
  const form = new FormData(registerForm);
  if (form.get('password') !== form.get('confirmPassword')) {
    errorBox.textContent = 'Kata sandi dan konfirmasi belum sama.';
    errorBox.hidden = false;
    return;
  }
  submitAuthForm(registerForm, '/api/auth/register', {
    name: form.get('name'),
    email: form.get('email'),
    password: form.get('password')
  });
});

document.getElementById('googleLogin').addEventListener('click', (event) => {
  const button = event.currentTarget;
  button.setAttribute('aria-busy', 'true');
  button.querySelector('span').textContent = 'Menghubungkan ke Google…';
  button.setAttribute('aria-label', 'Menghubungkan ke Google');
});
