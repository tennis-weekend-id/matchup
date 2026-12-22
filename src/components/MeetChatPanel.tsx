import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent as ReactKeyboardEvent, type SubmitEvent } from 'react';
import {
  Crown,
  Download,
  ImagePlus,
  Loader2,
  MessageCircle,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { ConfirmModal } from './ConfirmModal';
import { useAppData } from '../contexts/AppDataContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import {
  DEFAULT_CHAT_PAGE_SIZE,
  buildChatPreviewText,
  deleteMeetMessage,
  sendMeetMessage,
  subscribeMeetMessages,
} from '../lib/chatService';
import {
  notifyPushEvent,
  resolveNotificationRecipientUids,
} from '../lib/pushService';
import {
  PHOTO_QUALITY_PRESETS,
  encodeChatPhoto,
  formatBytes,
  type EncodedChatPhoto,
} from '../lib/imageUpload';
import type { ChatMessage, ChatPhotoQuality, Meet } from '../types';

function formatMessageTime(ms: number): string {
  try {
    return new Date(ms).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatMessageDay(ms: number): string {
  try {
    const dt = new Date(ms);
    const today = new Date();
    const sameDay =
      dt.getFullYear() === today.getFullYear() &&
      dt.getMonth() === today.getMonth() &&
      dt.getDate() === today.getDate();
    if (sameDay) return 'Today';
    return dt.toLocaleDateString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return '';
  }
}

export function MeetChatPanel({
  meet,
  currentUser,
  isHost,
}: {
  meet: Meet;
  currentUser: { uid: string; displayName: string };
  isHost: boolean;
}) {
  const { guestLinks } = useAppData();
  const { markRead } = useChatReads();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [messageLimit, setMessageLimit] = useState(DEFAULT_CHAT_PAGE_SIZE);
  const [text, setText] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [photoQuality, setPhotoQuality] = useState<ChatPhotoQuality>('standard');
  const [encodedPhoto, setEncodedPhoto] = useState<EncodedChatPhoto | null>(null);
  const [encodingPhoto, setEncodingPhoto] = useState(false);
  const [sending, setSending] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmDeleteMsg, setConfirmDeleteMsg] = useState<ChatMessage | null>(
    null
  );
  const [lightboxMsg, setLightboxMsg] = useState<ChatMessage | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const prevCountRef = useRef(0);

  // Subscribe to latest N messages (Spark-optimized pagination)
  useEffect(() => {
    setLoading(true);
    const unsub = subscribeMeetMessages(
      meet.id,
      messageLimit,
      (list) => {
        setMessages(list);
        setLoading(false);
      },
      (err) => {
        setError(
          err.message.includes('permission')
            ? 'Chat unavailable until the latest firestore.rules are deployed in Firebase Console.'
            : err.message
        );
        setLoading(false);
      }
    );
    return unsub;
  }, [meet.id, messageLimit]);

  // Mark chat read on mount and whenever new messages arrive while viewing chat
  useEffect(() => {
    const latestFromMessages =
      messages.length > 0 ? messages[messages.length - 1].createdAt : 0;
    const latestTs = Math.max(latestFromMessages, meet.lastMessageAt ?? 0);
    if (latestTs > 0) {
      void markRead(meet.id, latestTs);
    }
  }, [meet.id, meet.lastMessageAt, messages, markRead]);

  // Auto-scroll to bottom when new messages arrive (not when loading older)
  useEffect(() => {
    if (messages.length > prevCountRef.current && messageLimit === DEFAULT_CHAT_PAGE_SIZE) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
    prevCountRef.current = messages.length;
  }, [messages.length, messageLimit]);

  // Re-encode preview whenever selected file or Standard/Full HD toggle changes
  useEffect(() => {
    if (!selectedFile) {
      setEncodedPhoto(null);
      setEncodingPhoto(false);
      return;
    }

    let cancelled = false;
    setEncodingPhoto(true);
    setError(null);

    encodeChatPhoto(selectedFile, photoQuality)
      .then((res) => {
        if (!cancelled) {
          setEncodedPhoto(res);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setEncodedPhoto(null);
          setError(
            err instanceof Error ? err.message : 'Failed to process selected photo.'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setEncodingPhoto(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedFile, photoQuality]);

  useEffect(() => {
    if (!lightboxMsg) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setLightboxMsg(null);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightboxMsg]);

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    e.target.value = '';
    if (!file) return;
    setSelectedFile(file);
  }

  function clearSelectedPhoto() {
    setSelectedFile(null);
    setEncodedPhoto(null);
    setError(null);
  }

  async function submitChatMessage() {
    if (sending || encodingPhoto) return;
    if (!text.trim() && !encodedPhoto) return;

    setSending(true);
    setError(null);
    const preview = buildChatPreviewText(
      text,
      Boolean(encodedPhoto),
      encodedPhoto?.quality ?? photoQuality
    );
    try {
      await sendMeetMessage(meet.id, currentUser, {
        text,
        encodedPhoto,
        photoQuality,
      });
      const recipientUids = resolveNotificationRecipientUids(
        [
          meet.hostId,
          ...(meet.coHostIds ?? []),
          ...(meet.participants ?? []).map((p) => p.id),
        ],
        guestLinks,
        currentUser.uid
      );
      if (recipientUids.length > 0) {
        void notifyPushEvent({
          type: 'chat_message',
          meetId: meet.id,
          meetTitle: meet.title,
          senderName: currentUser.displayName,
          preview,
          recipientUids,
        });
      }
      setText('');
      if (composerRef.current) {
        composerRef.current.style.height = 'auto';
      }
      setSelectedFile(null);
      setEncodedPhoto(null);
      setTimeout(() => {
        bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }, 60);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message.includes('permission')
            ? 'Unable to send message. Deploy the updated firestore.rules in Firebase Console.'
            : err.message
          : 'Failed to send message.'
      );
    } finally {
      setSending(false);
    }
  }

  async function handleSend(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    await submitChatMessage();
  }

  function handleComposerKeyDown(e: ReactKeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submitChatMessage();
    }
  }

  async function handleConfirmDelete() {
    if (!confirmDeleteMsg) return;
    const msg = confirmDeleteMsg;
    setDeletingId(msg.id);
    setError(null);
    try {
      await deleteMeetMessage(meet.id, msg.id);
      setConfirmDeleteMsg(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete message.');
    } finally {
      setDeletingId(null);
    }
  }

  const canSend =
    !sending && !encodingPhoto && (Boolean(text.trim()) || Boolean(encodedPhoto));

  return (
    <div className="flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      {/* Chat Header */}
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
        <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
          <MessageCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          Meet Chat
        </div>
        <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
          {messages.length} message{messages.length === 1 ? '' : 's'}
        </span>
      </div>

      {/* Message Stream */}
      <div className="max-h-[55vh] min-h-[260px] space-y-3 overflow-y-auto bg-slate-50/50 px-3.5 py-3 dark:bg-slate-950/50">
        {messages.length >= messageLimit && (
          <div className="flex justify-center">
            <button
              type="button"
              onClick={() => setMessageLimit((prev) => prev + DEFAULT_CHAT_PAGE_SIZE)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1 text-[11px] font-bold text-slate-600 shadow-2xs hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            >
              Load earlier messages
            </button>
          </div>
        )}

        {loading ? (
          <div className="space-y-2.5 py-4">
            <div className="h-12 w-3/4 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800" />
            <div className="ml-auto h-12 w-2/3 animate-pulse rounded-2xl bg-emerald-100/70 dark:bg-emerald-950/60" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-10 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">
              <MessageCircle className="h-5 w-5" />
            </div>
            <p className="mt-2.5 text-sm font-bold text-slate-700 dark:text-slate-200">
              No messages yet
            </p>
            <p className="mt-0.5 max-w-xs text-xs text-slate-500 dark:text-slate-400">
              Coordinate court numbers, payment QR, or share match photos in
              Standard or Full HD.
            </p>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isMine = msg.senderId === currentUser.uid;
            const isSenderHost = msg.senderId === meet.hostId;
            const canDelete = isMine || isHost;
            const prevMsg = idx > 0 ? messages[idx - 1] : null;
            const showDayDivider =
              !prevMsg ||
              formatMessageDay(prevMsg.createdAt) !==
                formatMessageDay(msg.createdAt);

            return (
              <div key={msg.id} className="space-y-2">
                {showDayDivider && (
                  <div className="flex justify-center">
                    <span className="rounded-full bg-slate-200/80 px-2.5 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                      {formatMessageDay(msg.createdAt)}
                    </span>
                  </div>
                )}

                <div
                  className={`flex flex-col ${
                    isMine ? 'items-end' : 'items-start'
                  }`}
                >
                  <div className="mb-0.5 flex items-center gap-1 px-1 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    <span>{isMine ? 'You' : msg.senderName}</span>
                    {isSenderHost && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.2 text-[9px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                        <Crown className="h-2.5 w-2.5" />
                        Host
                      </span>
                    )}
                    <span className="text-slate-400 dark:text-slate-500">
                      · {formatMessageTime(msg.createdAt)}
                    </span>
                  </div>

                  <div
                    className={`group relative max-w-[85%] rounded-2xl px-3 py-2 text-xs shadow-2xs ${
                      isMine
                        ? 'rounded-tr-sm bg-emerald-600 text-white'
                        : 'rounded-tl-sm border border-slate-200 bg-white text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.imageDataUrl && (
                      <button
                        type="button"
                        onClick={() => setLightboxMsg(msg)}
                        className="relative mb-1.5 block overflow-hidden rounded-xl bg-slate-900/10 text-left"
                      >
                        <img
                          src={msg.imageDataUrl}
                          alt={`Shared by ${msg.senderName}`}
                          loading="lazy"
                          className="max-h-60 w-auto max-w-full rounded-xl object-cover"
                        />
                        {msg.imageQuality === 'hd' && (
                          <span className="absolute right-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-md bg-slate-950/75 px-1.5 py-0.5 text-[9px] font-extrabold text-white backdrop-blur-xs">
                            <Sparkles className="h-2.5 w-2.5 text-cyan-300" />
                            Full HD
                          </span>
                        )}
                      </button>
                    )}

                    {msg.text && (
                      <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed">
                        {msg.text}
                      </p>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        disabled={deletingId === msg.id}
                        onClick={() => setConfirmDeleteMsg(msg)}
                        aria-label="Delete message"
                        className={`mt-1 inline-flex items-center gap-0.5 text-[10px] font-semibold opacity-70 transition hover:opacity-100 ${
                          isMine ? 'text-emerald-100' : 'text-slate-400 hover:text-rose-600'
                        }`}
                      >
                        <Trash2 className="h-2.5 w-2.5" />
                        {deletingId === msg.id ? 'Deleting...' : 'Delete'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Error Banner */}
      {error && (
        <div className="border-t border-rose-100 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Photo Preview & Quality Selector (Standard vs Full HD) */}
      {selectedFile && (
        <div className="space-y-2 border-t border-slate-200 bg-slate-50 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
          <div className="flex items-start gap-3">
            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900">
              {encodedPhoto ? (
                <img
                  src={encodedPhoto.dataUrl}
                  alt="Upload preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-slate-400 dark:text-slate-500">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-bold text-slate-800 dark:text-slate-200">
                  {selectedFile.name}
                </span>
                <button
                  type="button"
                  onClick={clearSelectedPhoto}
                  aria-label="Remove photo"
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-600 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Standard vs Full HD toggle */}
              <div className="grid grid-cols-2 gap-1.5">
                {(['standard', 'hd'] as const).map((q) => {
                  const preset = PHOTO_QUALITY_PRESETS[q];
                  const active = photoQuality === q;
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setPhotoQuality(q)}
                      className={`rounded-lg border px-2 py-1 text-left transition ${
                        active
                          ? 'border-emerald-600 bg-emerald-600 text-white'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                      }`}
                    >
                      <div className="text-[11px] font-bold">
                        {preset.shortLabel}
                      </div>
                      <div
                        className={`text-[9px] ${
                          active ? 'text-emerald-100' : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {preset.description}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                {encodingPhoto
                  ? 'Optimizing photo...'
                  : encodedPhoto
                  ? `Ready: ${encodedPhoto.width}×${encodedPhoto.height} · ${formatBytes(
                      encodedPhoto.bytes
                    )}`
                  : 'Unable to encode photo'}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Composer */}
      <form
        onSubmit={handleSend}
        className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={sending}
          aria-label="Attach photo"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-600 transition hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
        >
          <ImagePlus className="h-5 w-5" />
        </button>

        <textarea
          ref={composerRef}
          rows={1}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const el = e.currentTarget;
            el.style.height = 'auto';
            el.style.height = `${Math.min(112, el.scrollHeight)}px`;
          }}
          onKeyDown={handleComposerKeyDown}
          placeholder={
            selectedFile ? 'Add a caption (optional)...' : 'Message this meet...'
          }
          maxLength={2000}
          className="max-h-28 min-h-[44px] min-w-0 flex-1 resize-none rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-medium leading-snug text-slate-900 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:ring-emerald-900/60"
        />

        <button
          type="submit"
          disabled={!canSend}
          aria-label="Send message"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white transition hover:bg-emerald-700 disabled:opacity-40"
        >
          {sending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
        </button>
      </form>

      {/* Lightbox Modal for Photos */}
      {lightboxMsg?.imageDataUrl && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]"
          onClick={() => setLightboxMsg(null)}
        >
          <div
            className="flex w-full max-w-2xl items-center justify-between gap-2 pb-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0 text-xs">
              <div className="truncate font-bold">{lightboxMsg.senderName}</div>
              <div className="text-[11px] text-slate-300">
                {lightboxMsg.imageQuality === 'hd' ? 'Full HD' : 'Standard'}
                {lightboxMsg.imageWidth && lightboxMsg.imageHeight
                  ? ` · ${lightboxMsg.imageWidth}×${lightboxMsg.imageHeight}`
                  : ''}
                {lightboxMsg.imageBytes
                  ? ` · ${formatBytes(lightboxMsg.imageBytes)}`
                  : ''}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={lightboxMsg.imageDataUrl}
                download={`matchup-chat-${lightboxMsg.id}.webp`}
                className="inline-flex h-9 items-center gap-1 rounded-xl bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25"
              >
                <Download className="h-4 w-4" />
                Save
              </a>
              <button
                type="button"
                onClick={() => setLightboxMsg(null)}
                aria-label="Close photo preview"
                className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white hover:bg-white/25"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <img
            src={lightboxMsg.imageDataUrl}
            alt="Full size chat photo"
            className="max-h-[78vh] max-w-full rounded-2xl object-contain"
            onClick={(e) => e.stopPropagation()}
          />

          {lightboxMsg.text && (
            <p
              className="mt-3 max-w-lg text-center text-xs text-slate-200"
              onClick={(e) => e.stopPropagation()}
            >
              {lightboxMsg.text}
            </p>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDeleteMsg)}
        title="Delete Message?"
        message="Delete this message from meet chat? This cannot be undone."
        confirmLabel="Delete"
        busy={Boolean(confirmDeleteMsg && deletingId === confirmDeleteMsg.id)}
        onCancel={() => setConfirmDeleteMsg(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
