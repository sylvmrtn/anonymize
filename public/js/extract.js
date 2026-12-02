// Extraction du texte des fichiers, entièrement dans le navigateur.
// pdf.js et Tesseract.js sont servis depuis /vendor : aucune requête vers un autre site.

const base = new URL('../vendor/', import.meta.url);
let pdfjs = null;
let ocrWorker = null;
let ocrProgress = () => {};

async function getPdfjs() {
  if (!pdfjs) {
    pdfjs = await import(new URL('pdfjs/pdf.min.mjs', base).href);
    pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs/pdf.worker.min.mjs', base).href;
  }
  return pdfjs;
}

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Le module de lecture n’a pas pu se charger. Rechargez la page.'));
    document.head.append(s);
  });
}

async function getOcr() {
  if (!ocrWorker) {
    if (!window.Tesseract) await loadScript(new URL('tesseract/tesseract.min.js', base).href);
    ocrWorker = await window.Tesseract.createWorker('fra', 1, {
      workerPath: new URL('tesseract/worker.min.js', base).href,
      corePath: new URL('tesseract/core', base).href,
      langPath: new URL('tesseract/lang', base).href,
      workerBlobURL: false,
      gzip: true,
      logger: (m) => { if (m.status === 'recognizing text') ocrProgress(m.progress); },
    });
  }
  return ocrWorker;
}

async function ocr(image, onProgress) {
  const worker = await getOcr();
  ocrProgress = onProgress;
  const { data } = await worker.recognize(image);
  ocrProgress = () => {};
  return data.text;
}

// Reconstitue les lignes d'une page PDF à partir des fragments de texte.
function pdfItemsToText(items) {
  let out = '';
  let lastY = null;
  for (const it of items) {
    if (!('str' in it)) continue;
    const y = it.transform[5];
    if (lastY !== null && Math.abs(y - lastY) > 2 && !out.endsWith('\n')) out += '\n';
    out += it.str;
    if (it.hasEOL && !(it.str === '' && out.endsWith('\n'))) out += '\n';
    lastY = y;
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * @param {File} file
 * @param {(state: {step: string, page?: number, pages?: number, progress?: number}) => void} report
 * @returns {Promise<{text: string, method: string}>}
 */
export async function extractText(file, report) {
  const type = file.type || '';
  const name = file.name.toLowerCase();

  if (type.startsWith('text/') || /\.(txt|md|csv|eml)$/.test(name)) {
    return { text: await file.text(), method: 'texte' };
  }

  if (type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif|tiff?)$/.test(name)) {
    report({ step: 'Préparation de la reconnaissance de texte' });
    const text = await ocr(file, (p) => report({ step: 'Lecture de l’image', progress: p }));
    return { text: text.trim(), method: 'reconnaissance de texte' };
  }

  if (type === 'application/pdf' || name.endsWith('.pdf')) {
    report({ step: 'Ouverture du PDF' });
    const lib = await getPdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
    const pages = [];
    let usedOcr = false;
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      report({ step: 'Lecture du PDF', page: i, pages: doc.numPages });
      let text = pdfItemsToText((await page.getTextContent()).items);
      if (text.replace(/\s/g, '').length < 25) {
        // page scannée : rendu en image puis reconnaissance de texte
        usedOcr = true;
        const viewport = page.getViewport({ scale: 2.2 });
        const canvas = document.createElement('canvas');
        canvas.width = viewport.width;
        canvas.height = viewport.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        text = (await ocr(canvas, (p) => report({ step: 'Lecture de la page scannée', page: i, pages: doc.numPages, progress: p }))).trim();
        canvas.width = canvas.height = 0;
      }
      pages.push(text);
      page.cleanup();
    }
    await doc.destroy();
    return { text: pages.join('\n\n'), method: usedOcr ? 'PDF + reconnaissance de texte' : 'PDF' };
  }

  throw new Error('Format non pris en charge. Utilisez un texte, une image (PNG, JPG) ou un PDF.');
}
