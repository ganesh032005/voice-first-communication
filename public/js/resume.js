// Reads the text of a résumé (PDF, Word or plain text) in the browser. The file itself is never sent anywhere.

export const RESUME_TYPES = '.pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain';
export const RESUME_LIMIT = 8000;
const MAX_BYTES = 10 * 1024 * 1024;
const MAX_PAGES = 10;

// message is written for the person who chose the file.
export class ResumeError extends Error {}

export async function readResume(file) {
  if (file.size > MAX_BYTES) throw new ResumeError('This file is larger than 10 MB. Export a smaller PDF and try again.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const starts = (...b) => b.every((x, i) => bytes[i] === x);
  let text;
  // The content decides, not the file name.
  if (new TextDecoder('latin1').decode(bytes.subarray(0, 1024)).includes('%PDF-')) text = await pdfText(bytes);
  else if (starts(0x50, 0x4b)) text = await docxText(bytes);
  else if (starts(0xd0, 0xcf, 0x11, 0xe0)) throw new ResumeError('This is an older Word file (.doc). Open it in Word, save it as PDF or .docx, and upload that.');
  else if (bytes.subarray(0, 4000).includes(0) && !starts(0xff, 0xfe)) throw new ResumeError('This file type can\'t be read. Upload a PDF or a Word file (.docx).');
  else text = new TextDecoder(starts(0xff, 0xfe) ? 'utf-16le' : 'utf-8').decode(bytes);
  text = tidyResume(text);
  if ((text.match(/\p{L}{2,}/gu) || []).length < 15) throw new ResumeError('No text was found in this file. It may be a scan or a picture. Export it again as PDF from Word, Google Docs or Canva, or paste the text below.');
  return text;
}

async function pdfText(bytes) {
  const pdfjs = await import('../vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const task = pdfjs.getDocument({ data: bytes, disableFontFace: true, verbosity: 0 });
  try {
    const doc = await task.promise;
    const pages = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const { items } = await (await doc.getPage(n)).getTextContent();
      pages.push(items.map((i) => (i.str || '') + (i.hasEOL ? '\n' : '')).join(''));
    }
    return pages.join('\n');
  } catch (e) {
    if (e.name === 'PasswordException') throw new ResumeError('This PDF is protected with a password. Save a copy without a password and upload that.');
    throw new ResumeError('This PDF could not be read. Export it again as PDF, or paste the text below.');
  } finally { task.destroy(); }
}

// A .docx file is a ZIP archive, and the text is in word/document.xml.
export async function docxText(bytes) {
  const xml = await unzip(bytes, 'word/document.xml').catch(() => null);
  if (!xml) throw new ResumeError('This file could not be read. Upload a PDF or a Word file (.docx).');
  return xml
    // Text boxes are stored twice, once for older versions of Word.
    .replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:(?:instrText|delText)\b[\s\S]*?<\/w:(?:instrText|delText)>/g, '')
    .replace(/<w:tab\/>|<\/w:tc>/g, ' ').replace(/<w:(?:br|cr)\b[^>]*>|<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
    .replace(/&#x([\da-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
}

async function unzip(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // The list of files is at the end, after a marker.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) return null;
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0 && view.getUint32(at, true) === 0x02014b50; left--) {
    const nameLength = view.getUint16(at + 28, true);
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength)) === wanted) {
      const method = view.getUint16(at + 10, true), size = view.getUint32(at + 20, true), local = view.getUint32(at + 42, true);
      const from = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const data = bytes.subarray(from, from + size);
      if (method === 0) return new TextDecoder().decode(data);
      if (method !== 8) return null;
      return readAll(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')));
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return null;
}

// Stops at 20 MB, so that a harmful file can't fill the memory.
async function readAll(stream) {
  const reader = stream.getReader(), decoder = new TextDecoder();
  let out = '', size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    size += value.length;
    if (size > 20 * 1024 * 1024) { reader.cancel(); return null; }
    out += decoder.decode(value, { stream: true });
  }
}

// Removes contact details, which an interviewer doesn't need, and tidies the spacing.
export function tidyResume(text) {
  return String(text).normalize('NFKC').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00a0\u200b-\u200f\ufeff\ue000-\uf8ff]/g, ' ')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '')
    .replace(/\b(?:https?:\/\/|www\.)\S+|\b(?:linkedin|github)\.com\/\S*/gi, '')
    .replace(/\+?\(?\d[\d ().-]{8,}\d/g, (m) => {
      const digits = m.replace(/\D/g, '').length, years = (m.match(/\b(?:19|20)\d\d\b/g) || []).length;
      return digits >= 10 && digits <= 13 && years < 2 ? '' : m; // "2019 - 2021" is not a phone number
    })
    .split('\n').map((l) => l.replace(/ {2,}/g, ' ').trim()).filter((l) => /[\p{L}\d]/u.test(l)).join('\n')
    .slice(0, RESUME_LIMIT).trim();
}
