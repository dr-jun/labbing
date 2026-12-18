// Labbing Open Core — Vision OCR Adapter Hook (AGPL-3.0-only).
// Vision OCR transcription is part of Labbing Commercial / Hosted editions.
// Self-hosters may provide a custom `ai.ocrAdapter(data, mime)` returning `{ text, cut, model }`.
import { ApiError } from './domain.mjs';

export const OCR_MAX = 20000;

export async function readImage(data, mime, ai = {}) {
  if (typeof ai?.ocrAdapter === 'function') {
    const res = await ai.ocrAdapter(data, mime);
    const text = String(res?.text || '').replace(/\r/g, '').trim();
    if (!text) throw new ApiError('No readable text detected in image.', 422);
    return { text: text.slice(0, OCR_MAX), cut: text.length > OCR_MAX, model: res?.model || 'custom-ocr' };
  }
  throw new ApiError('Vision OCR is available in Labbing Hosted/Commercial or via a custom ocrAdapter.', 501);
}
