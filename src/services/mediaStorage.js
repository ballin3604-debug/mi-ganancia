import { supabase, isSupabaseConfigured } from './supabaseClient';

const MEDIA_BUCKET = 'product-images';

export function isDataImageUrl(value) {
  return typeof value === 'string' && value.startsWith('data:image/');
}

export function dataUrlToBlob(dataUrl) {
  if (!isDataImageUrl(dataUrl)) return null;
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;
  const header = dataUrl.slice(5, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mime = header.split(';')[0] || 'image/jpeg';
  const isBase64 = header.includes(';base64');
  if (!isBase64) {
    const decoded = decodeURIComponent(body);
    return new Blob([decoded], { type: mime });
  }
  const binary = atob(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function extensionForMime(mime) {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  return 'jpg';
}

async function warmCacheWithBlob(publicUrl, blob) {
  if (typeof caches === 'undefined' || !publicUrl || !blob) return;
  try {
    const names = await caches.keys();
    const targetName = names.find((n) => n.startsWith('mi-ganancia')) || 'mi-ganancia-media';
    const cache = await caches.open(targetName);
    await cache.put(
      publicUrl,
      new Response(blob, {
        status: 200,
        headers: { 'Content-Type': blob.type || 'image/jpeg' },
      })
    );
  } catch {
  }
}

export async function uploadDataUrlToStorage(dataUrl, basePath) {
  if (!isDataImageUrl(dataUrl) || !basePath) return null;
  if (!isSupabaseConfigured || !supabase?.storage) return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;

  try {
    const blob = dataUrlToBlob(dataUrl);
    if (!blob || blob.size === 0) return null;

    const ext = extensionForMime(blob.type);
    const fullPath = /\.[a-z0-9]+$/i.test(basePath) ? basePath : `${basePath}.${ext}`;
    const bucket = supabase.storage.from(MEDIA_BUCKET);
    const { error } = await bucket.upload(fullPath, blob, {
      contentType: blob.type || 'image/jpeg',
      cacheControl: '31536000',
      upsert: true,
    });
    if (error) return null;

    const { data } = bucket.getPublicUrl(fullPath);
    if (!data?.publicUrl) return null;
    const versionedUrl = `${data.publicUrl}?v=${Date.now()}`;
    await warmCacheWithBlob(versionedUrl, blob);
    return versionedUrl;
  } catch {
    return null;
  }
}

export async function resolveImageDataUrlForPrint(value, timeoutMs = 2500) {
  if (!value || typeof value !== 'string') return '';
  if (value.startsWith('data:image/')) return value;
  if (!/^https?:\/\//i.test(value)) return value;
  if (typeof fetch !== 'function' || typeof FileReader === 'undefined') return value;

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const response = await fetch(value, {
      signal: controller ? controller.signal : undefined,
    });
    if (!response.ok) return value;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : value);
      reader.onerror = () => resolve(value);
      reader.readAsDataURL(blob);
    });
  } catch {
    return value;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
