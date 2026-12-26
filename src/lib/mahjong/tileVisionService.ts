import type { AI } from 'firebase/ai';
import { app, appCheckReady, isFirebaseConfigured } from '../firebase';
import type { EncodedVisionImage } from '../imageUpload';
import {
  parseTileVisionResponse,
  type ParsedTileScan,
} from './tileScanSolver';
import type { MahjongVariant } from '../../types';

export type TileScanErrorCode =
  | 'offline'
  | 'not_configured'
  | 'api_not_enabled'
  | 'rate_limited'
  | 'invalid_response'
  | 'aborted'
  | 'cooldown'
  | 'unknown';

export class TileScanError extends Error {
  readonly code: TileScanErrorCode;
  readonly consoleUrl?: string;

  constructor(code: TileScanErrorCode, message: string, consoleUrl?: string) {
    super(message);
    this.name = 'TileScanError';
    this.code = code;
    this.consoleUrl = consoleUrl;
  }
}

export interface TileVisionScanResult {
  scan: ParsedTileScan;
  modelUsed: string;
}

const DEFAULT_GEMINI_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
] as const;

const SCAN_COOLDOWN_MS = 2500;
const REQUEST_TIMEOUT_MS = 45_000;

let cachedAiInstance: AI | null = null;
let lastSuccessfulScanAt = 0;

export function getFirebaseAiLogicConsoleUrl(): string {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (projectId && !projectId.startsWith('your-')) {
    return `https://console.firebase.google.com/project/${projectId}/ailogic/`;
  }
  return 'https://console.firebase.google.com/';
}

export function getFirebaseAppCheckConsoleUrl(): string {
  const projectId = import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (projectId && !projectId.startsWith('your-')) {
    return `https://console.firebase.google.com/project/${projectId}/appcheck/apps`;
  }
  return 'https://console.firebase.google.com/';
}

export function isTileScannerAvailable(): boolean {
  return Boolean(isFirebaseConfigured && app);
}

function getCandidateModels(): string[] {
  const configured = import.meta.env.VITE_GEMINI_MODEL?.trim();
  if (configured) {
    return [configured];
  }
  return [...DEFAULT_GEMINI_MODELS];
}

function buildMahjongVisionPrompt(variant: MahjongVariant): string {
  const variantLine =
    variant === 'singapore'
      ? 'Variant: Singapore Mahjong (136 base tiles + 4 Flowers + 4 Seasons + 4 Animal tiles: cat, mouse, rooster, centipede).'
      : variant === 'hongkong'
      ? 'Variant: Hong Kong Mahjong (136 base tiles + 4 Flowers + 4 Seasons; no animal tiles — return animals as []).'
      : 'Variant: Chinese Official MCR Mahjong (136 base tiles + 4 Flowers + 4 Seasons; no animal tiles — return animals as []).';

  return [
    'You are an expert Mahjong tile reader. Inspect this photo of a physical winning Mahjong hand and transcribe EVERY visible winning tile accurately into structured JSON.',
    variantLine,
    '',
    'Canonical tile codes (use ONLY these exact codes):',
    '- Characters / Wan (万/萬): m1, m2, m3, m4, m5, m6, m7, m8, m9 (read the Chinese numeral 一..九 above 万/萬 or corner index 1..9).',
    '- Dots / Circles / Pin (筒/餅): p1, p2, p3, p4, p5, p6, p7, p8, p9 (count the circles carefully; 1 dot is a large ornate circle).',
    '- Bamboo / Sticks / Sou (索/條): s1, s2, s3, s4, s5, s6, s7, s8, s9 (s1 is the bird/peacock tile; count bamboo sticks carefully for s2..s9).',
    '- Winds (風): w1=East(東), w2=South(南), w3=West(西), w4=North(北).',
    '- Dragons (箭): d1=Red(中), d2=Green(發/发), d3=White(白 or blank rectangular frame).',
    '',
    'Bonus tiles (do NOT put bonus tiles into handTiles or exposedMelds):',
    '- flowers: integers 1..4 for 梅(1, Plum), 兰/蘭(2, Orchid), 菊(3, Chrysanthemum), 竹(4, Bamboo).',
    '- seasons: integers 1..4 for 春(1, Spring), 夏(2, Summer), 秋(3, Autumn), 冬(4, Winter).',
    variant === 'singapore'
      ? '- animals: strings from ["cat", "mouse", "rooster", "centipede"] for 猫, 鼠, 鸡, 蜈蚣.'
      : '- animals: always [].',
    '',
    'Reading rules:',
    '1. Scan carefully from left to right and count every tile once. A complete winning hand normally has 14 standard tiles (or 15–18 if it includes 1–4 kongs), plus any bonus tiles laid off to the side.',
    '2. Put clearly separated exposed/melded groups (chows, pongs, or 4-tile kongs) into exposedMelds. Put all remaining standing/concealed hand tiles (or all standard tiles if laid in one flat row) into handTiles.',
    '3. Ignore background discards, walls, table mat, chips, or dice that are not part of the player’s winning hand.',
    '4. Set isLikelyConcealed to true ONLY when there are no exposed open melds and the hand appears concealed; if all tiles are laid flat together and you cannot tell, set isLikelyConcealed to false.',
    '5. If there are no Mahjong tiles in the image, return empty arrays, confidence="low", and explain in notes.',
    '6. Set confidence ("high", "medium", "low") honestly and mention any glare, blur, cutoff, or ambiguous flower/season numbers in notes.',
  ].join('\n');
}

function getHttpStatus(err: unknown): number | null {
  if (!err || typeof err !== 'object') return null;
  const custom = (err as { customErrorData?: { status?: number } }).customErrorData;
  if (typeof custom?.status === 'number') return custom.status;
  const msg = err instanceof Error ? err.message : '';
  const match = msg.match(/\[(\d{3})\s/);
  return match ? Number(match[1]) : null;
}

export function mapAiError(err: unknown): TileScanError {
  if (err instanceof TileScanError) return err;

  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  const message =
    err instanceof Error
      ? err.message
      : err &&
        typeof err === 'object' &&
        'message' in err &&
        typeof (err as { message?: unknown }).message === 'string'
      ? (err as { message: string }).message
      : String(err ?? '');
  const lower = message.toLowerCase();
  const status = getHttpStatus(err);

  if (
    code === 'api-not-enabled' ||
    code === 'ai/api-not-enabled' ||
    lower.includes('service_disabled') ||
    lower.includes('firebasevertexai.googleapis.com') ||
    (lower.includes('generativelanguage.googleapis.com') &&
      (lower.includes('disabled') || lower.includes('not enabled'))) ||
    lower.includes('api not enabled')
  ) {
    return new TileScanError(
      'api_not_enabled',
      'Firebase AI Logic is not enabled yet for this project. Open Firebase Console → AI Services → AI Logic → Get started → choose Gemini Developer API (Spark free plan).',
      getFirebaseAiLogicConsoleUrl()
    );
  }

  if (
    status === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return new TileScanError(
      'rate_limited',
      'Gemini free-tier rate limit reached. Wait a few seconds and retry, or enter tiles manually.'
    );
  }

  if (
    lower.includes('aborted') ||
    lower.includes('abort') ||
    (err instanceof DOMException && err.name === 'AbortError')
  ) {
    return new TileScanError('aborted', 'Tile scan cancelled.');
  }

  if (
    lower.includes('failed to fetch') ||
    lower.includes('networkerror') ||
    lower.includes('network request failed')
  ) {
    return new TileScanError(
      'offline',
      'Network error contacting Gemini. Check your connection and retry.'
    );
  }

  if (
    (status === 401 || status === 403 || code.toLowerCase().includes('app-check')) &&
    (lower.includes('app check') ||
      lower.includes('appcheck') ||
      lower.includes('app-check') ||
      lower.includes('attestation') ||
      lower.includes('recaptcha'))
  ) {
    return new TileScanError(
      'unknown',
      'Firebase App Check rejected this request. Verify reCAPTCHA v3 is registered in Firebase Console → App Check and VITE_FIREBASE_RECAPTCHA_SITE_KEY is set for this build.',
      getFirebaseAppCheckConsoleUrl()
    );
  }

  return new TileScanError(
    'unknown',
    message || 'Failed to detect tiles with Gemini. Try again or enter tiles manually.'
  );
}

/**
 * Sends an ephemeral in-memory JPEG image to Gemini via Firebase AI Logic
 * (`GoogleAIBackend` — works on the no-cost Firebase Spark plan) and returns
 * a sanitized `ParsedTileScan`.
 */
export async function scanMahjongTilesWithGemini(params: {
  image: EncodedVisionImage;
  variant: MahjongVariant;
  signal?: AbortSignal;
}): Promise<TileVisionScanResult> {
  const { image, variant, signal } = params;

  if (signal?.aborted) {
    throw new TileScanError('aborted', 'Tile scan cancelled.');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new TileScanError(
      'offline',
      "You're offline — reconnect to scan with Gemini, or enter tiles manually below."
    );
  }
  if (!isFirebaseConfigured || !app) {
    throw new TileScanError(
      'not_configured',
      'Firebase is not configured in this build, so AI tile scanning is unavailable.'
    );
  }

  const now = Date.now();
  if (lastSuccessfulScanAt > 0 && now - lastSuccessfulScanAt < SCAN_COOLDOWN_MS) {
    throw new TileScanError(
      'cooldown',
      'Please wait a moment before scanning again to protect free-tier quota.'
    );
  }

  await appCheckReady;
  if (signal?.aborted) {
    throw new TileScanError('aborted', 'Tile scan cancelled.');
  }

  const firebaseAi = await import('firebase/ai');
  const { getAI, getGenerativeModel, GoogleAIBackend, Schema } = firebaseAi;

  if (!cachedAiInstance) {
    cachedAiInstance = getAI(app, { backend: new GoogleAIBackend() });
  }

  const responseSchema = Schema.object({
    properties: {
      exposedMelds: Schema.array({
        description:
          'Open or exposed melds visually separated from the standing hand.',
        items: Schema.object({
          properties: {
            kind: Schema.enumString({ enum: ['chow', 'pong', 'kong'] }),
            tiles: Schema.array({ items: Schema.string() }),
            concealed: Schema.boolean({
              description:
                'True only for concealed kongs (e.g. outer tiles face down).',
            }),
          },
        }),
      }),
      handTiles: Schema.array({
        description:
          'Remaining standard tiles (or all standard tiles if laid in one flat row).',
        items: Schema.string(),
      }),
      flowers: Schema.array({
        description:
          'Flower numbers 1..4 (1=Plum 梅, 2=Orchid 兰, 3=Chrysanthemum 菊, 4=Bamboo 竹).',
        items: Schema.integer(),
      }),
      seasons: Schema.array({
        description:
          'Season numbers 1..4 (1=Spring 春, 2=Summer 夏, 3=Autumn 秋, 4=Winter 冬).',
        items: Schema.integer(),
      }),
      animals: Schema.array({
        description:
          'Singapore Mahjong animal tiles if present: cat, mouse, rooster, centipede.',
        items: Schema.enumString({
          enum: ['cat', 'mouse', 'rooster', 'centipede'],
        }),
      }),
      isLikelyConcealed: Schema.boolean({
        description:
          'True only if the photo clearly shows a concealed hand with no open exposed melds.',
      }),
      confidence: Schema.enumString({ enum: ['high', 'medium', 'low'] }),
      notes: Schema.string({
        description:
          'Brief note about blurry, cut-off, or uncertain tiles; empty string if clear.',
      }),
    },
  });

  const prompt = buildMahjongVisionPrompt(variant);
  const imagePart = {
    inlineData: {
      mimeType: image.mimeType,
      data: image.base64,
    },
  };

  const models = getCandidateModels();
  let lastErr: unknown = null;

  for (let i = 0; i < models.length; i += 1) {
    const modelName = models[i];
    if (signal?.aborted) {
      throw new TileScanError('aborted', 'Tile scan cancelled.');
    }

    try {
      const model = getGenerativeModel(
        cachedAiInstance,
        {
          model: modelName,
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
            responseSchema,
          },
        },
        { timeout: REQUEST_TIMEOUT_MS }
      );

      const result = await model.generateContent([prompt, imagePart]);
      if (signal?.aborted) {
        throw new TileScanError('aborted', 'Tile scan cancelled.');
      }

      const rawText = result.response.text();
      if (!rawText || !rawText.trim()) {
        throw new TileScanError(
          'invalid_response',
          'Gemini returned an empty response. Try retaking the photo with better lighting.'
        );
      }

      const scan = parseTileVisionResponse(rawText, variant);
      lastSuccessfulScanAt = Date.now();
      return { scan, modelUsed: modelName };
    } catch (err) {
      lastErr = err;
      const status = getHttpStatus(err);
      const isModelNotFound =
        status === 404 ||
        (err instanceof Error &&
          err.message.toLowerCase().includes('not found') &&
          err.message.toLowerCase().includes('model'));

      if (isModelNotFound && i < models.length - 1) {
        continue;
      }

      if (err instanceof Error && err.message.startsWith('Could not parse Gemini')) {
        throw new TileScanError(
          'invalid_response',
          'Gemini response could not be read cleanly. Try retaking a sharper photo.'
        );
      }
      throw mapAiError(err);
    }
  }

  throw mapAiError(lastErr);
}
