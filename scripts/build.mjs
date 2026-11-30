import assert from 'node:assert/strict';
import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { posix } from 'node:path';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
const site = new URL('https://ygbingo.github.io/bingo-tools/');
const defaultTag = 'zh-CN';
const checkOnly = process.argv.includes('--check');
const pages = {
  home: { path: '', title: 'common.home', scope: 'home' },
  signature: { path: 'tools/signature', title: 'signature.title', scope: 'signature', script: 'signature.js' },
  'image-resize': { path: 'tools/image-resize', title: 'resize.title', scope: 'resize', script: 'resize.js' },
  totp: { path: 'tools/totp', title: 'totp.title', scope: 'totp', script: 'totp.js' },
};

const read = (path) => readFile(new URL(path, root), 'utf8');
const readJson = async (path) => JSON.parse(await read(path));
const languages = await readJson('locales/languages.json');
const dictionaries = new Map(await Promise.all(languages.map(async ({ tag }) =>
  [tag, await readJson('locales/' + tag + '.json')],
)));
const reference = dictionaries.get(defaultTag);
const defaultLanguage = languages.find(({ tag }) => tag === defaultTag);
const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (text) => text.replace(/[&<>"']/g, (character) => entities[character]);
const placeholders = (text) => [...text.matchAll(/\{([a-z]+)\}/gi)].map((match) => match[1]).sort();
const templateTokens = /\{\{([\w-]+)(?::([\w./-]+))?\}\}/g;
const files = new Map();

assert.equal(dictionaries.size, languages.length, 'Language tags must be unique');
assert.equal(new Set(languages.map(({ path }) => path)).size, languages.length, 'Language paths must be unique');
assert.equal(defaultLanguage?.path, '', 'The original Chinese URLs must stay at the root');
for (const { tag, name, path, dir = 'ltr' } of languages) {
  assert.equal(Intl.getCanonicalLocales(tag)[0], tag, 'Use a canonical BCP 47 tag');
  assert(name.trim(), tag + ' is missing a name');
  assert(tag === defaultTag || /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(path), tag + ' has an invalid language path');
  assert(['ltr', 'rtl'].includes(dir), tag + ' has an invalid text direction');
  const messages = dictionaries.get(tag);
  assert.deepEqual(Object.keys(messages).sort(), Object.keys(reference).sort(), tag + ' has missing or unexpected keys');
  for (const [key, text] of Object.entries(messages)) {
    assert(typeof text === 'string' && text.trim(), tag + ' has an empty message: ' + key);
    assert.deepEqual(placeholders(text), placeholders(reference[key]), tag + ' has mismatched placeholders: ' + key);
  }
}

function directory(language, page) {
  const path = [language.path, page.path].filter(Boolean).join('/');
  return path ? path + '/' : '';
}

function relativeLink(from, to) {
  const path = posix.relative(from || '.', to || '.');
  return path ? path + '/' : './';
}

function renderNavigation(language, page, messages) {
  const from = directory(language, page);
  const links = languages.map((other) => {
    const name = escapeHtml(other.name);
    if (other.tag === language.tag) {
      return '<li><span aria-current="page">' + name + '</span></li>';
    }
    const href = relativeLink(from, directory(other, page));
    return '<li><a href="' + href + '" lang="' + other.tag + '" hreflang="' + other.tag + '">' + name + '</a></li>';
  }).join('');
  const back = page.path
    ? '<a class="back-link" href="' + relativeLink(from, directory(language, pages.home)) + '">' + escapeHtml(messages['common.back']) + '</a>'
    : '';

  return '<nav class="site-navigation" aria-label="' + escapeHtml(messages['common.nav']) + '">' +
    back + '<details class="language-options"><summary aria-label="' +
    escapeHtml(messages['common.language'] + ' · ' + language.name) +
    '" aria-keyshortcuts="ArrowLeft ArrowRight"><span class="language-icon" aria-hidden="true">' +
    '<span class="ball-surface">' + '<span></span>'.repeat(5) + '</span></span></summary>' +
    '<div class="language-menu"><ul>' + links + '</ul><label class="ball-motion" hidden>' +
    '<input type="checkbox" checked> ' + escapeHtml(messages['common.ballRotation']) +
    '</label></div></details></nav>';
}

function renderSeo(language, page) {
  const canonical = new URL(directory(language, page), site).href;
  const alternates = [...languages, { ...defaultLanguage, tag: 'x-default' }].map((other) =>
    '<link rel="alternate" hreflang="' + other.tag + '" href="' + new URL(directory(other, page), site).href + '">',
  );
  return ['<link rel="canonical" href="' + canonical + '">', ...alternates].join('\n  ');
}

for (const [id, page] of Object.entries(pages)) {
  const template = await read('templates/' + id + '.html');
  const script = page.script ? await read(page.path + '/' + page.script) : '';
  const scriptKeys = [...new Set([...script.matchAll(/\bmessage\('([\w.]+)'/g)].map((match) => match[1]))];
  for (const key of scriptKeys) assert(Object.hasOwn(reference, key), 'Missing script message: ' + key);

  for (const language of languages) {
    const messages = dictionaries.get(language.tag);
    const from = directory(language, page);
    const data = Object.fromEntries(scriptKeys.map((key) => [key, messages[key]]));
    const fields = {
      lang: language.tag,
      dir: language.dir ?? 'ltr',
      navigation: renderNavigation(language, page, messages),
      seo: renderSeo(language, page),
      title: escapeHtml(page.path ? messages[page.title] + ' · ' + messages['common.home'] : messages[page.title]),
      messages: '<template id="messages">' + escapeHtml(JSON.stringify(data)) + '</template>',
    };
    const html = template.replace(templateTokens, (_, token, value) => {
      if (token === 't') {
        assert(Object.hasOwn(messages, value), 'Missing template message: ' + value);
        return escapeHtml(messages[value]);
      }
      if (token === 'asset') {
        assert(/^(assets|tools)\/[a-z0-9/.-]+$/i.test(value), 'Invalid asset: ' + value);
        return posix.relative(from || '.', value);
      }
      if (token === 'page') {
        assert(Object.hasOwn(pages, value), 'Unknown page: ' + value);
        return relativeLink(from, directory(language, pages[value]));
      }
      assert(Object.hasOwn(fields, token), 'Unknown template token: ' + token);
      return fields[token];
    });
    assert(!html.includes('{{'), 'Unprocessed template token on ' + from);
    files.set(from + 'index.html', html);
  }
}

const urls = [...files.keys()].map((path) => new URL(path.slice(0, -'index.html'.length), site).href);
const sitemap = '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map((url) => '  <url><loc>' + escapeHtml(url) + '</loc></url>').join('\n') + '\n</urlset>\n';

for (const [path, html] of files) {
  const relative = new URL(path, site);
  for (const [, target] of html.matchAll(/\b(?:href|src)="([^":#]+)"/g)) {
    const url = new URL(target, relative);
    const destination = url.pathname.slice(site.pathname.length);
    if (destination.endsWith('/') || !destination) {
      assert(files.has(destination + 'index.html'), path + ' links to missing page: ' + target);
    } else {
      await access(new URL(destination, root));
    }
  }
}

if (!checkOnly) {
  await rm(dist, { recursive: true, force: true });
  await mkdir(dist);
  await cp(new URL('public/', root), dist, { recursive: true });
  await cp(new URL('assets/', root), new URL('assets/', dist), { recursive: true });
  for (const page of Object.values(pages)) {
    if (page.script) {
      const output = new URL(page.path + '/', dist);
      await mkdir(output, { recursive: true });
      await cp(new URL(page.path + '/' + page.script, root), new URL(page.script, output));
    }
  }
  for (const [path, html] of files) {
    const output = new URL(path, dist);
    await mkdir(new URL('./', output), { recursive: true });
    await writeFile(output, html);
  }
  await writeFile(new URL('sitemap.xml', dist), sitemap);
}

console.log((checkOnly ? 'Checked ' : 'Built ') + files.size + ' pages in ' + languages.length + ' languages.');
