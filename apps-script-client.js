class AppsScriptError extends Error {
  constructor(code, message) {
    super(message || code || 'Spreadsheet request failed');
    this.name = 'AppsScriptError';
    this.code = code || 'apps_script_error';
  }
}

async function callAppsScript(action, data = {}) {
  const endpoint = process.env.APPS_SCRIPT_URL;
  const secret = process.env.APPS_SCRIPT_SECRET;
  if (!endpoint || !secret) {
    throw new AppsScriptError('service_not_configured', 'Apps Script belum dikonfigurasi.');
  }

  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new AppsScriptError('service_not_configured', 'URL Apps Script tidak valid.');
  }
  if (url.protocol !== 'https:' || url.hostname !== 'script.google.com') {
    throw new AppsScriptError('service_not_configured', 'URL Apps Script harus memakai domain HTTPS Google.');
  }

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ secret, action, data }),
      signal: AbortSignal.timeout(25000),
      redirect: 'follow'
    });
  } catch (error) {
    throw new AppsScriptError('service_unavailable', 'Tidak dapat menghubungi layanan database. Coba lagi.');
  }

  let result;
  try {
    result = await response.json();
  } catch {
    throw new AppsScriptError('service_unavailable', 'Layanan database mengembalikan respons yang tidak valid.');
  }
  if (!response.ok || result?.ok !== true) {
    throw new AppsScriptError(result?.code || 'service_unavailable', result?.error || 'Permintaan database gagal.');
  }
  return result.result;
}

module.exports = { AppsScriptError, callAppsScript };
