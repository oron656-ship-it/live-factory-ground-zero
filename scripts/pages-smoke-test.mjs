const baseInput = process.argv[2];
if (!baseInput) {
  console.error('Usage: node scripts/pages-smoke-test.mjs <pages-url>');
  process.exit(2);
}

const base = new URL(baseInput.endsWith('/') ? baseInput : baseInput + '/');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function get(path, attempts = 10) {
  const url = new URL(path, base);
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      const response = await fetch(url, { cache: 'no-store', redirect: 'follow' });
      if (!response.ok) {
        const body = (await response.text()).slice(0, 180);
        throw new Error(`${response.status} ${response.statusText} at ${url.pathname}: ${body}`);
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await sleep(6000);
    }
  }
  throw lastError;
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

async function main() {
  console.log(`Checking deployed site: ${base.href}`);

  const [htmlResponse, workerResponse, infoResponse, manifestResponse] = await Promise.all([
    get('./'),
    get('service-worker.js'),
    get('build-info.json'),
    get('manifest.json')
  ]);

  const html = await htmlResponse.text();
  const worker = await workerResponse.text();
  const info = await infoResponse.json();
  const manifest = await manifestResponse.json();

  assert(/<script[^>]+type=["']module["']/i.test(html), 'The deployed HTML has no module entry point.');
  assert(/assets\//.test(html), 'The deployed HTML does not reference Vite production assets.');
  assert(!html.includes('__BUILD_VERSION__'), 'The deployed HTML still contains the unresolved application build placeholder.');
  assert(new RegExp('<meta[^>]+name=["\\']lf-build-id["\\'][^>]+content=["\\']' + info.buildId.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\\\  assert(/<script[^>]+type=["']module["']/i.test(html), 'The deployed HTML has no module entry point.');
  assert(/assets\//.test(html), 'The deployed HTML does not reference Vite production assets.');
  assert(!/registration\.waiting\s*&&\s*navigator\.serviceWorker\.controller/.test(html), 'PWA update detection must not hide a waiting worker when no controller is present.');') + '["\\']', 'i').test(html), 'The deployed HTML build ID does not match build-info.json.');
  const moduleScript = html.match(/<script[^>]+type=["']module["'][^>]+src=["']([^"']+)["']/i);
  assert(moduleScript && /\/assets\/[^/]+\\.js(?:\\?|$)/.test(moduleScript[1]), 'The deployed HTML does not point to a built Vite module asset.');
  assert(!/\/src\/main\\.js(?:\\?|$)/.test(moduleScript[1]), 'The deployed HTML points to the unbuilt source module.');
  assert(!/registration\\.waiting\\s*&&\\s*navigator\\.serviceWorker\\.controller/.test(html), 'PWA update detection must not hide a waiting worker when no controller is present.');

  const workerType = workerResponse.headers.get('content-type') || '';
  assert(/javascript|ecmascript/i.test(workerType), `Invalid service-worker content type: ${workerType || 'missing'}`);
  assert(!/^\\s*(?:<!doctype\\s+html|<html\\b)/i.test(worker), 'The service-worker URL returned HTML instead of JavaScript.');
  try { new Function(worker); } catch (error) { throw new Error(`The deployed service worker is not valid JavaScript: ${error.message}`); }
  assert(worker.includes("addEventListener('install'"), 'The deployed service worker is missing its install handler.');
  assert(worker.includes("const BUILD_ID='") && !worker.includes('__BUILD_VERSION__'), 'The deployed service worker still has an unresolved build placeholder.');

  assert(info && typeof info.buildId === 'string' && info.buildId.length > 0, 'Build metadata is missing buildId.');
  assert(worker.includes(`const BUILD_ID='${info.buildId}'`), 'Service worker build ID does not match build-info.json.');
  assert(manifest && typeof manifest === 'object' && Object.keys(manifest).length > 0, 'Vite manifest is empty or invalid.');

  const assets = new Set();
  for (const entry of Object.values(manifest)) {
    if (entry?.file && /\.(js|css)$/.test(entry.file)) assets.add(entry.file);
    for (const file of entry?.css || []) assets.add(file);
  }
  assert(assets.size > 0, 'No JavaScript or CSS assets were listed in the Vite manifest.');

  for (const asset of assets) {
    const response = await get(asset);
    const type = response.headers.get('content-type') || '';
    assert(response.headers.get('content-length') !== '0', `Empty asset response: ${asset}`);
    if (asset.endsWith('.js')) assert(/javascript|ecmascript/i.test(type), `Invalid JS content type for ${asset}: ${type}`);
    if (asset.endsWith('.css')) assert(/text\/css/i.test(type), `Invalid CSS content type for ${asset}: ${type}`);
    const body = await response.arrayBuffer();
    assert(body.byteLength > 0, `Asset body is empty: ${asset}`);
    console.log(`OK asset ${asset}`);
  }

  console.log(`OK HTML, service-worker.js, build-info.json, manifest.json; build ${info.buildId}`);
}

main().catch(error => {
  console.error('PAGES SMOKE TEST FAILED:', error.message);
  process.exit(1);
});
