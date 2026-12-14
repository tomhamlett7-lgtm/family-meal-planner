// Reading text from a photo ON THE PHONE (nothing is uploaded), using Tesseract.js,
// which is included in the app under vendor/. It's big, so it only loads the first
// time someone uses it. After that it works offline.

const BASE = new URL('vendor/tesseract-7.0.0/', document.baseURI).href;
const MAX_SIDE = 2000; // shrink big photos first: much faster on phones, same accuracy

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

async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

// onProgress(text, fraction 0–1). Returns the text found (may be messy: the person checks it).
export async function readPhoto(file, onProgress = () => {}) {
  onProgress('Getting ready (first time takes longer)…', 0);
  const Tesseract = await loadTesseract();
  const image = await shrink(file);
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: `${BASE}worker.min.js`,
    corePath: `${BASE}core/`,
    langPath: `${BASE}lang`,
    cacheMethod: 'none', // the app's offline helper (sw.js) already keeps these files
    logger: m => {
      if (m.status === 'recognizing text') onProgress('Reading the photo…', m.progress);
      else if (m.status) onProgress('Getting ready (first time takes longer)…', 0);
    },
  });
  try {
    const { data } = await worker.recognize(image);
    return data.text;
  } finally {
    await worker.terminate();
  }
}
