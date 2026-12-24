import type { ChatPhotoQuality } from '../types';

export interface PhotoQualityPreset {
  id: ChatPhotoQuality;
  label: string;
  shortLabel: string;
  description: string;
  maxDimension: number;
  initialQuality: number;
  minQuality: number;
  maxDataUrlChars: number;
}

export const PHOTO_QUALITY_PRESETS: Record<
  ChatPhotoQuality,
  PhotoQualityPreset
> = {
  standard: {
    id: 'standard',
    label: 'Standard (Compressed)',
    shortLabel: 'Standard',
    description: '1024px · Fast & light',
    maxDimension: 1024,
    initialQuality: 0.72,
    minQuality: 0.45,
    maxDataUrlChars: 160_000, // ~120 KB binary / ~160 KB data URL
  },
  hd: {
    id: 'hd',
    label: 'Full HD',
    shortLabel: 'Full HD',
    description: '1920px · Crisp detail',
    maxDimension: 1920,
    initialQuality: 0.88,
    minQuality: 0.55,
    maxDataUrlChars: 700_000, // ~525 KB binary / safely under Firestore 1 MiB limit
  },
};

export const MAX_RAW_UPLOAD_BYTES = 25 * 1024 * 1024; // 25 MB raw file guard

export interface EncodedChatPhoto {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  quality: ChatPhotoQuality;
  mimeType: string;
}

export interface EncodedVisionImage {
  /** Base64 image payload without the `data:image/jpeg;base64,` prefix */
  base64: string;
  mimeType: 'image/jpeg';
  /** Ephemeral in-memory data URL for modal thumbnail preview only */
  previewDataUrl: string;
  width: number;
  height: number;
  bytes: number;
}

export const TILE_SCAN_MAX_DIMENSION = 1600;
export const TILE_SCAN_INITIAL_QUALITY = 0.85;
export const TILE_SCAN_MIN_QUALITY = 0.55;
export const TILE_SCAN_MAX_BASE64_CHARS = 1_200_000; // ~900 KB binary payload

/**
 * Scales width/height proportionally so the longest side fits within maxDimension.
 * Never upscales images that are already smaller than maxDimension.
 */
export function computeScaledDimensions(
  width: number,
  height: number,
  maxDimension: number
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const maxSide = Math.max(safeW, safeH);

  if (maxSide <= maxDimension) {
    return { width: safeW, height: safeH };
  }

  const ratio = maxDimension / maxSide;
  return {
    width: Math.max(1, Math.round(safeW * ratio)),
    height: Math.max(1, Math.round(safeH * ratio)),
  };
}

/**
 * Estimates decoded binary byte size of a base64 data URL.
 */
export function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return dataUrl.length;
  const base64 = dataUrl.slice(commaIdx + 1);
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Unable to read image file. Please select a valid photo.'));
    };
    img.src = objectUrl;
  });
}

function detectPreferredMimeType(canvas: HTMLCanvasElement): string {
  try {
    const probe = canvas.toDataURL('image/webp', 0.8);
    if (probe.startsWith('data:image/webp')) {
      return 'image/webp';
    }
  } catch {
    // Fallback to JPEG below
  }
  return 'image/jpeg';
}

/**
 * Compresses and encodes a user-selected image into a Firestore-safe data URL
 * (WebP preferred with JPEG fallback) tailored to Standard or Full HD mode.
 */
export async function encodeChatPhoto(
  file: File,
  qualityMode: ChatPhotoQuality
): Promise<EncodedChatPhoto> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Only image files can be uploaded to chat.');
  }
  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('Image file is too large (max 25 MB).');
  }

  const preset = PHOTO_QUALITY_PRESETS[qualityMode];
  const img = await loadImageElement(file);
  const sourceW = img.naturalWidth || img.width;
  const sourceH = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image processing.');
  }

  canvas.width = 1;
  canvas.height = 1;
  const mimeType = detectPreferredMimeType(canvas);

  let currentMaxDim = preset.maxDimension;
  let finalDataUrl = '';
  let finalW = sourceW;
  let finalH = sourceH;

  // Adaptive loop: step down quality first, then dimension only if needed,
  // guaranteeing we stay safely inside Firestore's 1 MiB Spark document limit.
  for (let dimAttempt = 0; dimAttempt < 4; dimAttempt += 1) {
    const scaled = computeScaledDimensions(sourceW, sourceH, currentMaxDim);
    canvas.width = scaled.width;
    canvas.height = scaled.height;
    ctx.clearRect(0, 0, scaled.width, scaled.height);
    ctx.drawImage(img, 0, 0, scaled.width, scaled.height);

    finalW = scaled.width;
    finalH = scaled.height;

    let q = preset.initialQuality;
    while (q >= preset.minQuality - 0.001) {
      const candidate = canvas.toDataURL(mimeType, Math.max(0.35, q));
      finalDataUrl = candidate;
      if (candidate.length <= preset.maxDataUrlChars) {
        return {
          dataUrl: finalDataUrl,
          width: finalW,
          height: finalH,
          bytes: estimateDataUrlBytes(finalDataUrl),
          quality: qualityMode,
          mimeType,
        };
      }
      q -= 0.08;
    }

    currentMaxDim = Math.round(currentMaxDim * 0.8);
  }

  if (finalDataUrl.length > 740_000) {
    throw new Error(
      'This photo could not be compressed small enough for chat. Try Standard mode.'
    );
  }

  return {
    dataUrl: finalDataUrl,
    width: finalW,
    height: finalH,
    bytes: estimateDataUrlBytes(finalDataUrl),
    quality: qualityMode,
    mimeType,
  };
}

/**
 * Prepares a user-captured tile photo in memory for Gemini multimodal vision
 * analysis. Scales longest side to <= 1600px JPEG to keep tile characters and
 * corner numbers sharp while keeping upload size fast and ephemeral.
 */
export async function encodeTileScanImage(
  file: File
): Promise<EncodedVisionImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please select or capture a valid image file.');
  }
  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error('Image file is too large (max 25 MB).');
  }

  const img = await loadImageElement(file);
  const sourceW = img.naturalWidth || img.width;
  const sourceH = img.naturalHeight || img.height;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas is unavailable for image processing.');
  }

  let currentMaxDim = TILE_SCAN_MAX_DIMENSION;
  let finalDataUrl = '';
  let finalW = sourceW;
  let finalH = sourceH;

  for (let dimAttempt = 0; dimAttempt < 3; dimAttempt += 1) {
    const scaled = computeScaledDimensions(sourceW, sourceH, currentMaxDim);
    canvas.width = scaled.width;
    canvas.height = scaled.height;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, scaled.width, scaled.height);
    ctx.drawImage(img, 0, 0, scaled.width, scaled.height);

    finalW = scaled.width;
    finalH = scaled.height;

    let q = TILE_SCAN_INITIAL_QUALITY;
    while (q >= TILE_SCAN_MIN_QUALITY - 0.001) {
      const candidate = canvas.toDataURL('image/jpeg', Math.max(0.5, q));
      finalDataUrl = candidate;
      const commaIdx = candidate.indexOf(',');
      const base64 = commaIdx >= 0 ? candidate.slice(commaIdx + 1) : candidate;
      if (base64.length <= TILE_SCAN_MAX_BASE64_CHARS) {
        return {
          base64,
          mimeType: 'image/jpeg',
          previewDataUrl: candidate,
          width: finalW,
          height: finalH,
          bytes: estimateDataUrlBytes(candidate),
        };
      }
      q -= 0.1;
    }

    currentMaxDim = Math.round(currentMaxDim * 0.8);
  }

  const commaIdx = finalDataUrl.indexOf(',');
  const base64 = commaIdx >= 0 ? finalDataUrl.slice(commaIdx + 1) : finalDataUrl;
  return {
    base64,
    mimeType: 'image/jpeg',
    previewDataUrl: finalDataUrl,
    width: finalW,
    height: finalH,
    bytes: estimateDataUrlBytes(finalDataUrl),
  };
}
