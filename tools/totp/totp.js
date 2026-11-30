import { message, formatSeconds } from '../../assets/i18n.js';

const base32Alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const totpHashes = new Map([
  ['SHA1', 'SHA-1'],
  ['SHA256', 'SHA-256'],
  ['SHA512', 'SHA-512'],
]);

function decodeBase32(value) {
  const normalized = value.replace(/[\s-]/g, '');
  const match = /^([A-Za-z2-7]+)(=*)$/.exec(normalized);
  const paddingByRemainder = [0, null, 6, null, 4, 3, null, 1];
  const expectedPadding = match && paddingByRemainder[match[1].length % 8];
  if (!match || expectedPadding === null || (match[2].length && match[2].length !== expectedPadding)) {
    throw new Error(message('totp.invalidBase32'));
  }

  const symbols = match[1].toUpperCase();
  const bytes = new Uint8Array(Math.floor(symbols.length * 5 / 8));
  let buffer = 0;
  let bits = 0;
  let byteIndex = 0;
  for (const symbol of symbols) {
    buffer = (buffer << 5) | base32Alphabet.indexOf(symbol);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes[byteIndex++] = buffer >> bits;
      buffer &= (1 << bits) - 1;
    }
  }
  if (buffer !== 0) {
    bytes.fill(0);
    throw new Error(message('totp.invalidTail'));
  }
  return bytes;
}

function parseTotpInput(value) {
  const input = value.trim();
  if (!/^otpauth:/i.test(input)) {
    return { secret: decodeBase32(input), hash: 'SHA-1', digits: 6, period: 30 };
  }

  let url;
  try {
    url = new URL(input);
  } catch {
    throw new Error(message('totp.invalidLink'));
  }
  if (url.hostname.toLowerCase() !== 'totp') {
    throw new Error(message('totp.invalidPrefix'));
  }

  const params = url.searchParams;
  const hash = totpHashes.get((params.get('algorithm') ?? 'SHA1').toUpperCase());
  const digits = params.get('digits') ?? '6';
  const period = params.get('period') ?? '30';
  if (!hash || !/^[68]$/.test(digits) || !/^[1-9]\d*$/.test(period) || !Number.isSafeInteger(Number(period))) {
    throw new Error(message('totp.invalidOptions'));
  }

  return {
    secret: decodeBase32(params.get('secret') ?? ''),
    hash,
    digits: Number(digits),
    period: Number(period),
  };
}

async function generateTotp(key, counter, digits) {
  const message = new DataView(new ArrayBuffer(8));
  message.setBigUint64(0, BigInt(counter));
  const signature = new DataView(await crypto.subtle.sign('HMAC', key, message));
  const offset = signature.getUint8(signature.byteLength - 1) & 0x0f;
  const value = signature.getUint32(offset) & 0x7fffffff;
  return String(value % 10 ** digits).padStart(digits, '0');
}

function initializeTotp() {
  const form = document.querySelector('#totp-form');
  const input = document.querySelector('#secret');
  const generate = document.querySelector('#generate');
  const clear = document.querySelector('#clear');
  const copy = document.querySelector('#copy');
  const result = document.querySelector('#result');
  const code = document.querySelector('#code');
  const timer = document.querySelector('#totp-timer');
  const validity = document.querySelector('#validity');
  const countdown = document.querySelector('#countdown');
  const status = document.querySelector('#status');
  const animateTimer = window.matchMedia('(prefers-reduced-motion: no-preference)');
  let session = null;

  function feedback(message, error = false) {
    status.textContent = message;
    status.toggleAttribute('data-error', error);
  }

  if (!globalThis.crypto?.subtle) {
    input.disabled = true;
    feedback(message('totp.webCrypto'), true);
    return;
  }
  generate.disabled = false;
  clear.disabled = false;

  function stop() {
    clearInterval(session?.timer);
    session = null;
    result.hidden = true;
    code.textContent = '';
    copy.disabled = true;
    generate.disabled = false;
  }

  function reset() {
    stop();
    form.reset();
    input.removeAttribute('aria-invalid');
    feedback('');
  }

  async function refresh() {
    const current = session;
    if (!current?.key) return;

    const seconds = Date.now() / 1000;
    const counter = Math.floor(seconds / current.period);
    const remaining = current.period - seconds % current.period;
    const shownSeconds = Math.ceil(remaining);
    const windowChanged = current.counter !== counter;

    if (current.shownSeconds !== shownSeconds) {
      current.shownSeconds = shownSeconds;
      countdown.textContent = formatSeconds(shownSeconds);
      validity.value = shownSeconds;
      validity.setAttribute('aria-valuetext', message('totp.remaining', { duration: countdown.textContent }));
    }
    const fill = animateTimer.matches ? remaining : shownSeconds;
    timer.toggleAttribute('data-window-reset', windowChanged);
    timer.style.setProperty('--totp-remaining', (fill / current.period * 100) + '%');
    if (!windowChanged) return;

    current.counter = counter;
    current.code = '';
    code.textContent = '';
    copy.disabled = true;
    if (current.copied) {
      current.copied = false;
      feedback('');
    }

    try {
      const value = await generateTotp(current.key, counter, current.digits);
      if (session !== current || current.counter !== counter) return;
      code.textContent = value;
      current.code = value;
      copy.disabled = false;
    } catch {
      if (session !== current) return;
      stop();
      feedback(message('totp.generateError'), true);
    }
  }

  input.addEventListener('input', () => {
    input.removeAttribute('aria-invalid');
    feedback('');
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    let settings;
    try {
      settings = parseTotpInput(input.value);
    } catch (error) {
      input.setAttribute('aria-invalid', 'true');
      feedback(error.message, true);
      input.focus();
      return;
    }

    stop();
    input.value = '';
    input.removeAttribute('aria-invalid');
    generate.disabled = true;
    feedback('');
    const { secret, hash, digits, period } = settings;
    const current = { digits, period };
    session = current;
    try {
      current.key = await crypto.subtle.importKey('raw', secret, { name: 'HMAC', hash }, false, ['sign']);
    } catch {
      if (session === current) {
        stop();
        feedback(message('totp.importError'), true);
      }
      return;
    } finally {
      secret.fill(0);
    }
    if (session !== current) return;

    validity.max = period;
    result.hidden = false;
    generate.disabled = false;
    current.timer = setInterval(refresh, 200);
    feedback(message('totp.generated'));
    await refresh();
  });

  copy.addEventListener('click', async () => {
    const current = session;
    if (!current?.code) return;
    if (current.counter !== Math.floor(Date.now() / 1000 / current.period)) {
      await refresh();
      if (session === current && current.code) feedback(message('totp.refreshed'));
      return;
    }
    try {
      await navigator.clipboard.writeText(current.code);
      if (session !== current) return;
      current.copied = true;
      feedback(message('totp.copied'));
    } catch {
      if (session !== current) return;
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(code);
      selection?.removeAllRanges();
      selection?.addRange(range);
      feedback(message('totp.copyManually'));
    }
  });

  clear.addEventListener('click', () => {
    reset();
    feedback(message('totp.cleared'));
    input.focus();
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refresh();
  });
  window.addEventListener('pagehide', reset);
}

initializeTotp();
