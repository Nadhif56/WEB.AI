const errorMessages = {
  cancelled: 'Proses masuk dibatalkan. Anda dapat mencoba lagi kapan saja.',
  csrf: 'Permintaan masuk tidak valid atau sudah kedaluwarsa. Silakan coba kembali.',
  auth_failed: 'Google tidak dapat memverifikasi proses masuk ini. Silakan coba kembali.',
  account_blocked: 'Akun ini tidak diizinkan untuk masuk. Hubungi administrator.',
  account_conflict: 'Akun Google ini sudah terhubung ke akun lain. Hubungi administrator.',
  not_configured: 'Login Google belum dikonfigurasi. Hubungi administrator aplikasi.',
  service_unavailable: 'Layanan login sedang tidak tersedia. Coba beberapa saat lagi.',
  authentication_required: 'Silakan masuk terlebih dahulu untuk melanjutkan.',
  session_expired: 'Sesi Anda telah berakhir. Silakan masuk kembali.'
};

const errorCode = new URLSearchParams(window.location.search).get('error');
const errorBox = document.getElementById('loginError');
if (errorCode && errorMessages[errorCode]) {
  errorBox.textContent = errorMessages[errorCode];
  errorBox.hidden = false;
}

document.getElementById('googleLogin').addEventListener('click', (event) => {
  const button = event.currentTarget;
  button.setAttribute('aria-busy', 'true');
  button.querySelector('span').textContent = 'Menghubungkan ke Google…';
  button.setAttribute('aria-label', 'Menghubungkan ke Google');
});
