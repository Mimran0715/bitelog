import { config } from './config';

// Photos are resized in the browser before upload: at most 1024px on the long
// side, re-encoded as JPEG. That keeps uploads small (typically 100-300 KB),
// keeps the model's image tokens low, and strips most camera metadata.

const MAX_PX = 1024;

export class PhotoError extends Error {}

export async function resizeToJpeg(file: File): Promise<{ blob: Blob; previewUrl: string }> {
  if (!file.type.startsWith('image/')) throw new PhotoError('Choose an image file.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new PhotoError('This browser can’t read that image. Try a JPEG or PNG.'); // e.g. HEIC on some browsers
  }

  const scale = Math.min(1, MAX_PX / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  // Step the quality down until it fits under the API's size limit.
  for (const quality of [0.85, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= config.maxUploadBytes) {
      return { blob, previewUrl: URL.createObjectURL(blob) };
    }
  }
  throw new PhotoError('That photo is too large, even after resizing.');
}

/** Base64 (no data: prefix) for sending a photo inline in JSON, as the demo does. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}
