// Reading text from a photo ON THE PHONE (nothing is uploaded), using Tesseract.js,
// which is included in the app under vendor/. It's big, so it only loads the first
// time someone uses it. After that it works offline.
//
// Two reads of the photo:
// 1. the normal read, with the position of every line and word, so two-column pages can
//    be read column by column (see layoutToText in import-parse.js);
// 2. a quick read of a shrunk copy, which catches big headings (the recipe name) that the
//    normal read tends to skip.

import { linesFromBlocks, layoutToText } from './import-parse.js';

const BASE = new URL('vendor/tesseract-7.0.0/', document.baseURI).href;
const MAX_SIDE = 2000; // shrink big photos first: much faster on phones, same accuracy
const BIG_TEXT_SCALE = 0.4;

let loading = null;
function loadTesseract() {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = `${BASE}tesseract.min.js`;
    s.onload = () => resolve(window.Tesseract);
    s.onerror = () => { loading = null; reject(new Error('load')); };
    document.head.append(s);
  });
  return loading;
}

function draw(source, scale) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const canvas = draw(bitmap, Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height)));
  bitmap.close?.();
  return canvas;
}

// onProgress(text, fraction 0–1). Returns { text, title } (may be messy: the person checks it).
export async function readPhoto(file, onProgress = () => {}) {
  onProgress('Getting ready (first time takes longer)…', 0);
  const Tesseract = await loadTesseract();
  const image = await shrink(file);
  let pass = 0; // 0 = normal read, 1 = big-text read
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: `${BASE}worker.min.js`,
    corePath: `${BASE}core/`,
    langPath: `${BASE}lang`,
    cacheMethod: 'none', // the app's offline helper (sw.js) already keeps these files
    logger: m => {
      if (m.status === 'recognizing text') onProgress('Reading the photo…', pass === 0 ? m.progress * 0.85 : 0.85 + m.progress * 0.15);
      else if (m.status && pass === 0) onProgress('Getting ready (first time takes longer)…', 0);
    },
  });
  try {
    const { data } = await worker.recognize(image, {}, { text: true, blocks: true });
    const lines = linesFromBlocks(data.blocks);
    if (!lines.length) return { text: data.text ?? '', title: '' };
    pass = 1;
    let big = [];
    try {
      const small = await worker.recognize(draw(image, BIG_TEXT_SCALE), {}, { text: false, blocks: true });
      big = linesFromBlocks(small.data.blocks, 1 / BIG_TEXT_SCALE);
    } catch { /* the name is a bonus: carry on without it */ }
    return layoutToText(lines, big);
  } finally {
    await worker.terminate();
  }
}
