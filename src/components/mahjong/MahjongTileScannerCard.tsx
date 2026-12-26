import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Loader2,
  RefreshCw,
  Sparkles,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  encodeTileScanImage,
  formatBytes,
  type EncodedVisionImage,
} from '../../lib/imageUpload';
import type {
  ParsedTileScan,
  TileScanConfidence,
  TileScanSolveResult,
} from '../../lib/mahjong/tileScanSolver';
import {
  isTileScannerAvailable,
  scanMahjongTilesWithGemini,
  TileScanError,
  type TileScanErrorCode,
} from '../../lib/mahjong/tileVisionService';
import type { MahjongVariant } from '../../types';

type ScanPhase = 'idle' | 'encoding' | 'analyzing' | 'done' | 'error';

const CONFIDENCE_STYLES: Record<
  TileScanConfidence,
  { label: string; className: string }
> = {
  high: {
    label: 'High confidence',
    className:
      'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  medium: {
    label: 'Medium confidence',
    className:
      'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  },
  low: {
    label: 'Low confidence',
    className:
      'bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300',
  },
};

export function MahjongTileScannerCard({
  variant,
  winnerLabel,
  winMethodLabel,
  initialFile = null,
  solveResult,
  needsRescore,
  disabled = false,
  onScanComplete,
  onRescoreForContext,
  onClearScan,
}: {
  variant: MahjongVariant;
  winnerLabel: string;
  winMethodLabel: string;
  initialFile?: File | null;
  solveResult: TileScanSolveResult | null;
  needsRescore: boolean;
  disabled?: boolean;
  onScanComplete: (scan: ParsedTileScan, modelUsed: string) => void;
  onRescoreForContext: () => void;
  onClearScan: () => void;
}) {
  const scannerAvailable = isTileScannerAvailable();
  const [phase, setPhase] = useState<ScanPhase>('idle');
  const [encodedImage, setEncodedImage] = useState<EncodedVisionImage | null>(
    null
  );
  const [expandedPreview, setExpandedPreview] = useState(false);
  const [modelUsed, setModelUsed] = useState<string | null>(null);
  const [errorState, setErrorState] = useState<{
    code: TileScanErrorCode;
    message: string;
    consoleUrl?: string;
  } | null>(null);

  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const initialFileStartedRef = useRef<File | null>(null);
  const onScanCompleteRef = useRef(onScanComplete);
  onScanCompleteRef.current = onScanComplete;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  async function runGeminiScan(image: EncodedVisionImage) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setPhase('analyzing');
    setErrorState(null);

    try {
      const { scan, modelUsed: used } = await scanMahjongTilesWithGemini({
        image,
        variant,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setModelUsed(used);
      setPhase('done');
      onScanCompleteRef.current(scan, used);
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof TileScanError) {
        if (err.code === 'aborted') {
          setPhase(solveResult ? 'done' : 'idle');
          return;
        }
        setErrorState({
          code: err.code,
          message: err.message,
          consoleUrl: err.consoleUrl,
        });
      } else {
        setErrorState({
          code: 'unknown',
          message:
            err instanceof Error
              ? err.message
              : 'Failed to detect tiles with Gemini.',
        });
      }
      setPhase('error');
    }
  }

  async function processFile(file: File) {
    abortRef.current?.abort();
    setPhase('encoding');
    setErrorState(null);
    setExpandedPreview(false);

    try {
      const encoded = await encodeTileScanImage(file);
      setEncodedImage(encoded);
      await runGeminiScan(encoded);
    } catch (err) {
      setEncodedImage(null);
      setErrorState({
        code: 'unknown',
        message:
          err instanceof Error
            ? err.message
            : 'Unable to process the selected photo.',
      });
      setPhase('error');
    }
  }

  useEffect(() => {
    if (initialFile && initialFileStartedRef.current !== initialFile) {
      initialFileStartedRef.current = initialFile;
      void processFile(initialFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFile]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
    void processFile(file);
  }

  function handleCancelScan() {
    abortRef.current?.abort();
    setPhase(solveResult ? 'done' : 'idle');
    setErrorState(null);
  }

  function handleClear() {
    abortRef.current?.abort();
    setPhase('idle');
    setEncodedImage(null);
    setExpandedPreview(false);
    setModelUsed(null);
    setErrorState(null);
    onClearScan();
  }

  if (!scannerAvailable) {
    return null;
  }

  const isBusy = phase === 'encoding' || phase === 'analyzing';
  const confStyle = solveResult
    ? CONFIDENCE_STYLES[solveResult.confidence]
    : null;

  return (
    <div className="space-y-2.5 rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-white to-emerald-50/50 p-3 dark:border-indigo-800/60 dark:from-indigo-950/35 dark:via-slate-900 dark:to-emerald-950/25">
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleFileChange}
        className="hidden"
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />

      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-xs font-extrabold text-slate-900 dark:text-slate-100">
            <Sparkles className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
            <span>Scan Winning Tiles</span>
            <span className="rounded-md bg-indigo-100 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
              Gemini AI
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
            Capture or upload the winning tiles to auto-detect melds &amp; score.
            Photo stays in memory only (never stored).
          </p>
        </div>

        {(encodedImage || solveResult || errorState) && !isBusy && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear tile scan"
            title="Clear scan"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Capture / Upload Buttons */}
      {!isBusy && (
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => cameraInputRef.current?.click()}
            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-extrabold text-white shadow-2xs transition hover:bg-indigo-700 disabled:opacity-50"
          >
            <Camera className="h-3.5 w-3.5" />
            {encodedImage ? 'Retake Photo' : 'Take Photo'}
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => galleryInputRef.current?.click()}
            className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-white px-3 text-xs font-bold text-indigo-800 transition hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-800 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-indigo-950/50"
          >
            <ImagePlus className="h-3.5 w-3.5" />
            Choose Photo
          </button>
        </div>
      )}

      {/* Busy / Scanning Indicator */}
      {isBusy && (
        <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-white/90 p-2.5 dark:border-indigo-800/80 dark:bg-slate-900/90">
          {encodedImage ? (
            <img
              src={encodedImage.previewDataUrl}
              alt="Captured mahjong tiles"
              className="h-14 w-20 shrink-0 rounded-lg object-cover ring-1 ring-slate-200 dark:ring-slate-700"
            />
          ) : (
            <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-indigo-50 dark:bg-indigo-950/60">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-600 dark:text-indigo-400" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-indigo-900 dark:text-indigo-200">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600 dark:text-indigo-400" />
              <span>
                {phase === 'encoding'
                  ? 'Preparing photo...'
                  : 'Identifying tiles with Gemini...'}
              </span>
            </div>
            <p className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
              {encodedImage
                ? `${encodedImage.width}×${encodedImage.height} · ${formatBytes(
                    encodedImage.bytes
                  )}`
                : 'Optimizing image resolution in memory'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancelScan}
            className="shrink-0 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-bold text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Ephemeral Preview + Scan Result */}
      {!isBusy && solveResult && (
        <div className="space-y-2 rounded-xl border border-slate-200/90 bg-white/95 p-2.5 dark:border-slate-700/80 dark:bg-slate-900/90">
          <div className="flex items-start gap-2.5">
            {encodedImage && (
              <button
                type="button"
                onClick={() => setExpandedPreview((prev) => !prev)}
                title={expandedPreview ? 'Hide larger photo' : 'Tap to zoom photo'}
                className="group relative h-14 w-20 shrink-0 overflow-hidden rounded-lg ring-1 ring-slate-200 dark:ring-slate-700"
              >
                <img
                  src={encodedImage.previewDataUrl}
                  alt="Scanned mahjong tiles"
                  className="h-full w-full object-cover"
                />
                <span className="absolute right-1 bottom-1 flex h-5 w-5 items-center justify-center rounded-md bg-slate-950/70 text-white">
                  <ZoomIn className="h-3 w-3" />
                </span>
              </button>
            )}

            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5">
                {solveResult.status === 'complete' ? (
                  <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                    <CheckCircle2 className="h-3 w-3" />
                    Hand Detected
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                    <AlertTriangle className="h-3 w-3" />
                    {solveResult.status === 'empty'
                      ? 'No Tiles Found'
                      : solveResult.status === 'below_min'
                      ? 'Below Min Score'
                      : `Partial (${solveResult.totalTileSlots}/14)`}
                  </span>
                )}
                {confStyle && (
                  <span
                    className={`rounded-md px-1.5 py-0.5 text-[10px] font-bold ${confStyle.className}`}
                  >
                    {confStyle.label}
                  </span>
                )}
              </div>

              <p className="text-[11px] font-semibold leading-snug text-slate-800 dark:text-slate-200">
                {solveResult.summaryMessage}
              </p>

              {solveResult.aiNotes && (
                <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                  Gemini note: {solveResult.aiNotes}
                </p>
              )}

              {solveResult.warnings.length > 0 && (
                <p className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                  {solveResult.warnings[0]}
                </p>
              )}
            </div>
          </div>

          {expandedPreview && encodedImage && (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950/5 dark:border-slate-700">
              <img
                src={encodedImage.previewDataUrl}
                alt="Zoomed mahjong tiles"
                className="max-h-64 w-full object-contain"
              />
            </div>
          )}

          {needsRescore && (
            <button
              type="button"
              onClick={onRescoreForContext}
              className="flex min-h-[34px] w-full items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 text-[11px] font-extrabold text-sky-800 transition hover:bg-sky-100 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-200"
            >
              <RefreshCw className="h-3 w-3" />
              Re-score scanned tiles for {winnerLabel} · {winMethodLabel} (instant)
            </button>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
            <span>
              Verify Winner, Win Method, Concealed Hand &amp; tiles below.
            </span>
            {modelUsed && (
              <span className="shrink-0 font-mono text-[9px] opacity-75">
                {modelUsed}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Error State */}
      {!isBusy && errorState && (
        <div className="space-y-2 rounded-xl border border-rose-200 bg-rose-50/90 p-2.5 text-[11px] text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-semibold leading-snug">{errorState.message}</p>
              {errorState.consoleUrl && (
                <a
                  href={errorState.consoleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-extrabold underline hover:opacity-80"
                >
                  {errorState.consoleUrl.includes('/appcheck/')
                    ? 'Open Firebase App Check Console'
                    : 'Open Firebase AI Logic Console'}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {encodedImage && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => void runGeminiScan(encodedImage)}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-lg bg-rose-600 px-3 text-[11px] font-extrabold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              <RefreshCw className="h-3 w-3" />
              Retry Scan
            </button>
          )}
        </div>
      )}
    </div>
  );
}
