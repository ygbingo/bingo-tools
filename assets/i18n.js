const messages = JSON.parse(document.getElementById('messages').content.textContent);
const locale = document.documentElement.lang;
const numbers = new Intl.NumberFormat(locale);
const seconds = new Intl.NumberFormat(locale, { style: 'unit', unit: 'second', unitDisplay: 'short' });

export function message(key, values = {}) {
  return messages[key].replace(/\{([a-z]+)\}/gi, (_, name) => values[name]);
}

export function formatNumber(value) {
  return numbers.format(value);
}

export function formatSeconds(value) {
  return seconds.format(value);
}
