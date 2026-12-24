import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import { WIND_BY_ID } from '../../../lib/mahjong';
import type { VirtualChatMessage } from '../../../lib/mahjong/virtual';
import type { VirtualSeatPublicView } from '../../../types';

const QUICK_PHRASES = [
  'Ready!',
  'Nice!',
  'Wait a sec',
  'Good luck!',
  'GG!',
] as const;

function formatTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function VirtualChatPanel({
  messages,
  currentUid,
  seats,
  onSendChat,
  variant = 'sidebar',
  onClose,
  className = '',
}: {
  messages: VirtualChatMessage[];
  currentUid: string;
  seats: readonly VirtualSeatPublicView[];
  onSendChat: (text: string) => void;
  variant?: 'sidebar' | 'embedded' | 'drawer';
  onClose?: () => void;
  className?: string;
}) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [messages.length]);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = draft.replace(/\s+/g, ' ').trim();
    if (!trimmed) return;
    onSendChat(trimmed.slice(0, 240));
    setDraft('');
  }

  function handleQuickPhrase(phrase: string) {
    onSendChat(phrase);
  }

  const body = (
    <div
      className={`flex flex-col overflow-hidden border border-white/15 bg-slate-950/90 text-white shadow-2xl backdrop-blur-md ${
        variant === 'drawer'
          ? 'h-[70dvh] w-full max-w-lg rounded-t-3xl sm:rounded-3xl'
          : variant === 'sidebar'
          ? 'h-full rounded-2xl'
          : 'rounded-2xl'
      } ${className}`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <MessageCircle className="h-4 w-4 text-emerald-400" />
          <div>
            <h3 className="text-xs font-black tracking-wide text-white">
              Room Chat
            </h3>
            <p className="text-[10px] font-medium text-emerald-200/70">
              Live only · Clears when room closes
            </p>
          </div>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close room chat"
            className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/15 bg-white/10 text-slate-200 hover:bg-white/20"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Messages Feed */}
      <div
        ref={listRef}
        className={`flex-1 space-y-2 overflow-y-auto px-3 py-2.5 ${
          variant === 'embedded' ? 'max-h-56 min-h-[140px]' : 'min-h-[180px]'
        }`}
      >
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[110px] flex-col items-center justify-center text-center text-xs text-emerald-200/55">
            <MessageCircle className="mb-1.5 h-5 w-5 opacity-60" />
            <p className="font-bold">No messages yet</p>
            <p className="mt-0.5 text-[11px] opacity-80">
              Say hi or coordinate seats before dealing
            </p>
          </div>
        ) : (
          messages.map((msg) => {
            const isMe = msg.uid === currentUid;
            const seat =
              msg.seatIndex !== null ? seats[msg.seatIndex] ?? null : null;
            const windZh = seat ? WIND_BY_ID[seat.seatWind].zh : null;

            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}
              >
                <div className="mb-0.5 flex items-center gap-1 text-[10px] font-bold text-slate-300/90">
                  {windZh ? (
                    <span className="rounded bg-emerald-500/25 px-1 text-[9px] font-black text-emerald-200">
                      {windZh}
                    </span>
                  ) : (
                    <span className="rounded bg-white/10 px-1 text-[9px] font-bold text-slate-300">
                      SPEC
                    </span>
                  )}
                  <span className="max-w-[9rem] truncate">
                    {isMe ? 'You' : msg.displayName}
                  </span>
                  <span className="text-[9px] font-medium text-slate-400">
                    {formatTime(msg.sentAt)}
                  </span>
                </div>
                <div
                  className={`max-w-[88%] break-words rounded-2xl px-3 py-1.5 text-xs leading-snug ${
                    isMe
                      ? 'rounded-tr-sm bg-emerald-500 font-semibold text-slate-950'
                      : 'rounded-tl-sm border border-white/10 bg-white/10 text-slate-100'
                  }`}
                >
                  {msg.text}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Quick Phrases Strip */}
      <div className="flex gap-1 overflow-x-auto border-t border-white/10 px-2.5 py-1.5">
        {QUICK_PHRASES.map((phrase) => (
          <button
            key={phrase}
            type="button"
            onClick={() => handleQuickPhrase(phrase)}
            className="shrink-0 rounded-full border border-white/15 bg-white/8 px-2.5 py-0.5 text-[10px] font-bold text-emerald-100 transition hover:border-emerald-400/50 hover:bg-emerald-500/20"
          >
            {phrase}
          </button>
        ))}
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className={`flex items-center gap-1.5 border-t border-white/10 p-2 ${
          variant === 'drawer' ? 'pb-safe' : ''
        }`}
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={240}
          placeholder="Message table..."
          className="h-9 min-w-0 flex-1 rounded-xl border border-white/15 bg-white/10 px-3 text-xs font-medium text-white placeholder:text-slate-400 focus:border-emerald-400 focus:bg-white/15 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send message"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-slate-950 shadow transition hover:bg-emerald-400 disabled:opacity-40"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );

  if (variant === 'drawer') {
    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/70 p-0 backdrop-blur-xs sm:items-center sm:p-4"
        onClick={onClose}
      >
        <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
          {body}
        </div>
      </div>
    );
  }

  return body;
}
