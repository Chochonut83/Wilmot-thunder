// Read an opponent roster or lineup card from a photo or screenshot.
// Text recognition runs in the browser (Tesseract.js), so photos never leave the phone.
// The OCR library (~3 MB) only downloads the first time someone uses it.

const CDN = 'https://cdn.jsdelivr.net/npm';
const PATHS = {
  lib: `${CDN}/tesseract.js@5.1.1/dist/tesseract.esm.min.js`,
  workerPath: `${CDN}/tesseract.js@5.1.1/dist/worker.min.js`,
  corePath: `${CDN}/tesseract.js-core@5.1.1`,
  langPath: `${CDN}/@tesseract.js-data/eng@1.0.0/4.0.0_best_int`,
};

// Scale the photo up/down to a size OCR likes, convert to high-contrast grayscale.
async function prepare(file) {
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => createImageBitmap(file));
  const target = 2200;
  const scale = Math.min(3, target / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale); const h = Math.round(bmp.height * scale);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h); const d = img.data;
  // grayscale + find range for contrast stretch
  let lo = 255; let hi = 0; const g = new Uint8ClampedArray(w * h);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    g[j] = v; if (v < lo) lo = v; if (v > hi) hi = v;
  }
  // Dark-mode screenshots (light text on dark): invert so text is dark on light
  let sum = 0; for (let j = 0; j < g.length; j += 16) sum += g[j];
  const invert = sum / (g.length / 16) < 110;
  const span = Math.max(1, hi - lo);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    let v = ((g[j] - lo) / span) * 255;
    if (invert) v = 255 - v;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

let workerP = null;
async function getWorker(onProgress) {
  if (!workerP) {
    workerP = (async () => {
      const mod = await import(PATHS.lib);
      const T = mod.default || mod;
      return T.createWorker('eng', 1, {
        workerPath: PATHS.workerPath, corePath: PATHS.corePath, langPath: PATHS.langPath,
        logger: (m) => S_progress?.(m),
      });
    })();
    workerP.catch(() => { workerP = null; });
  }
  S_progress = onProgress;
  return workerP;
}
let S_progress = null;

export async function readImage(file, onProgress) {
  onProgress?.({ status: 'Preparing photo', progress: 0 });
  const canvas = await prepare(file);
  const worker = await getWorker((m) => {
    const label = { 'loading tesseract core': 'Loading text reader', 'loading language traineddata': 'Loading text reader', 'initializing api': 'Loading text reader', 'recognizing text': 'Reading names and numbers' }[m.status] || 'Working';
    onProgress?.({ status: label, progress: m.progress || 0 });
  });
  await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '6' });
  const { data } = await worker.recognize(canvas);
  return data.text || '';
}

// ── Parsing ───────────────────────────────────────────────────────────────
const POS_WORDS = new Set(['P', 'C', '1B', '2B', '3B', 'SS', 'LF', 'CF', 'RF', 'DP', 'FLEX', 'EH', 'DH', 'IF', 'OF', 'UT', 'UTIL', 'BN', 'SUB']);
const POS_MAP = { P: 'P', C: 'C', '1B': '1B', '2B': '2B', '3B': '3B', SS: 'SS', LF: 'LF', CF: 'CF', RF: 'RF' };
const SKIP = /^(name|names|player|players|no|num|number|jersey|pos|position|positions|roster|lineup|line|up|batting|order|team|coach|coaches|manager|head|assistant|home|away|visitor|visitors|vs|date|game|field|bats|throws|b|t|yr|year|grad|ht|wt|phone|email|signature|umpire|substitutes|subs|bench|inning|innings|total|totals|score)$/i;
const DIGITISH = { O: '0', o: '0', D: '0', Q: '0', l: '1', I: '1', i: '1', '|': '1', '!': '1', S: '5', s: '5', Z: '2', z: '2', B: '8', g: '9', G: '6' };

function asNumber(tok) {
  const t = tok.replace(/^#/, '').replace(/[.,:)\]]$/, '');
  if (/^\d{1,3}$/.test(t)) return +t;
  // OCR often reads 1 as l or I and 0 as O inside numbers; accept short mixed tokens with at least one digit
  if (t.length <= 3 && /\d/.test(t) && [...t].every((ch) => /\d/.test(ch) || DIGITISH[ch])) return +[...t].map((ch) => DIGITISH[ch] ?? ch).join('');
  if (tok.startsWith('#') && t.length && t.length <= 3 && [...t].every((ch) => /\d/.test(ch) || DIGITISH[ch])) return +[...t].map((ch) => DIGITISH[ch] ?? ch).join('');
  return null;
}
const cap = (w) => (w.length <= 2 && /^[A-Z]\.?$/i.test(w) ? w.toUpperCase() : w[0].toUpperCase() + w.slice(1).toLowerCase());
const fixCase = (w) => (w === w.toUpperCase() || w === w.toLowerCase() ? w.split(/([-'])/).map((p) => (/[-']/.test(p) || !p ? p : cap(p))).join('') : w);

export function parseRoster(text) {
  const rows = [];
  const seen = new Set();
  for (let raw of text.split(/\r?\n/)) {
    raw = raw.replace(/[|_—–=~*•·>«»“”"]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!raw || raw.length < 2) continue;
    if (/^(head\s+)?(coach|coaches|asst|assistant|manager|trainer|scorekeeper|umpire)\b/i.test(raw)) continue;
    let toks = raw.split(' ').filter(Boolean);
    let pos = null; const nums = []; const words = [];
    for (let i = 0; i < toks.length; i++) {
      const tok = toks[i];
      if (tok.includes('/')) continue; // bats/throws like R/R, headers like B/T
      const up = tok.toUpperCase().replace(/[,:;)]$/, '');
      if (POS_WORDS.has(up) && (i > 0 || toks.length > 2)) { if (!pos && POS_MAP[up]) pos = POS_MAP[up]; continue; }
      const n = asNumber(tok);
      if (n != null) { nums.push({ n, hash: tok.startsWith('#'), i }); continue; }
      const w = tok.replace(/[^A-Za-zÀ-ÿ'\-.,]/g, '');
      if (/[A-Za-zÀ-ÿ]/.test(w)) words.push(w);
    }
    // name words: drop header/stop words and lone punctuation
    let nameWords = words.map((w) => w.replace(/^[.,'-]+|[.:;]+$/g, '')).filter((w) => w && !SKIP.test(w.replace(/[.,]/g, '')));
    while (nameWords.length > 2 && /^[RLS]$/i.test(nameWords[nameWords.length - 1])) nameWords.pop(); // trailing bats/throws
    if (!nameWords.length) continue;
    if (nameWords.every((w) => w.replace(/[.,]/g, '').length <= 1)) continue;
    // "Last, First" → "First Last"
    const joined = nameWords.join(' ');
    let name = joined;
    const comma = joined.match(/^([^,]+),\s*(.+)$/);
    if (comma) name = `${comma[2]} ${comma[1]}`;
    name = name.replace(/,/g, '').split(' ').filter(Boolean).map(fixCase).join(' ');
    if (name.replace(/[^A-Za-z]/g, '').length < 2) continue;
    // jersey: a #-number wins; else with two leading numbers, the first is batting order and the second the jersey
    let number = null;
    const hashed = nums.find((x) => x.hash);
    if (hashed) number = hashed.n;
    else if (nums.length >= 2) number = nums[1].n;
    else if (nums.length === 1) number = nums[0].n;
    if (number != null && number > 99) number = null;
    const key = `${number}|${name.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({ number, name, pos, keep: true });
  }
  // When most lines have a jersey number, lines without one are probably headers: show them unticked.
  const withNum = rows.filter((r) => r.number != null).length;
  if (withNum >= Math.max(2, rows.length / 2)) for (const r of rows) if (r.number == null) r.keep = false;
  return rows;
}
