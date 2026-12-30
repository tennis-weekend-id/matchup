import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bot,
  Clock,
  Eye,
  EyeOff,
  Flame,
  Gamepad2,
  Globe,
  HelpCircle,
  KeyRound,
  Lock,
  Play,
  Plus,
  RotateCcw,
  Settings2,
  Sparkles,
  Trash2,
  Users,
  WifiOff,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { ConfirmModal } from '../components/ConfirmModal';
import { MahjongConfigFields } from '../components/mahjong/MahjongConfigFields';
import { MahjongHandGuideModal } from '../components/mahjong/MahjongHandGuideModal';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../contexts/ToastContext';
import {
  ROOM_PASSWORD_MAX_LENGTH,
  ROOM_PASSWORD_MIN_LENGTH,
  WIND_BY_ID,
  getHotWeekStatus,
  getMahjongVariantLabel,
  getScheduledMahjongConfig,
  getScoreUnitLabel,
} from '../lib/mahjong';
import {
  cancelVirtualMahjongRoom,
  createVirtualMahjongRoom,
  findVirtualRoomByCode,
  isMahjongWorkerConfigured,
  normalizeRoomCode,
  subscribeActiveVirtualRooms,
  subscribeHostRecentEndedRooms,
} from '../lib/mahjongVirtualService';
import { isSuperAdmin } from '../lib/permissions';
import type {
  MahjongConfig,
  MahjongVariant,
  VirtualRoomDirectoryDoc,
} from '../types';

const TURN_TIMER_OPTIONS = [
  { sec: 15, label: '15s' },
  { sec: 30, label: '30s' },
  { sec: 60, label: '60s' },
  { sec: 0, label: 'No Limit' },
] as const;

export function VirtualMahjongLobbyPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const workerConfigured = isMahjongWorkerConfigured();
  const [rooms, setRooms] = useState<VirtualRoomDirectoryDoc[]>([]);
  const [endedRooms, setEndedRooms] = useState<VirtualRoomDirectoryDoc[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [roomsError, setRoomsError] = useState<string | null>(null);

  // Join by room code
  const [codeInput, setCodeInput] = useState('');
  const [joiningCode, setJoiningCode] = useState(false);

  // Create room panel
  const hotWeek = useMemo(() => getHotWeekStatus(), []);
  const [showCreate, setShowCreate] = useState(false);
  const [showHandGuide, setShowHandGuide] = useState(false);
  const [practiceVariant, setPracticeVariant] =
    useState<MahjongVariant>('singapore');
  const [title, setTitle] = useState('');
  const [isPrivate, setIsPrivate] = useState(false);
  const [roomPassword, setRoomPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [config, setConfig] = useState<MahjongConfig>(
    () => getScheduledMahjongConfig('singapore').config
  );
  const capManuallyEditedRef = useRef(false);
  const [spectatorOpenHands, setSpectatorOpenHands] = useState(false);
  const [turnTimeLimitSec, setTurnTimeLimitSec] = useState(30);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] =
    useState<VirtualRoomDirectoryDoc | null>(null);
  const [cancellingRoom, setCancellingRoom] = useState(false);

  useEffect(() => {
    const unsub = subscribeActiveVirtualRooms(
      (list) => {
        setRooms(list);
        setLoadingRooms(false);
      },
      (err) => {
        setRoomsError(err.message);
        setLoadingRooms(false);
      }
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!user?.uid) {
      setEndedRooms([]);
      return;
    }
    return subscribeHostRecentEndedRooms(user.uid, setEndedRooms);
  }, [user?.uid]);

  function handleConfigChange(next: MahjongConfig) {
    if (next.maxCap !== config.maxCap) {
      capManuallyEditedRef.current = true;
    }
    setConfig(next);
  }

  function handleVariantChange(variant: MahjongVariant) {
    if (config.variant === variant) return;
    const defaults = getScheduledMahjongConfig(variant).config;
    capManuallyEditedRef.current = false;
    setConfig({
      ...defaults,
      startingScore: config.startingScore,
      pointMultiplier: config.pointMultiplier,
      minScore: config.minScore === 0 ? 0 : defaults.minScore,
    });
  }

  async function handleJoinByCode(e: FormEvent) {
    e.preventDefault();
    const cleaned = normalizeRoomCode(codeInput);
    if (cleaned.length < 4) {
      toast.error('Enter a valid room code (e.g. K7P4M2).');
      return;
    }
    setJoiningCode(true);
    try {
      const found = await findVirtualRoomByCode(cleaned);
      if (!found) {
        toast.error(`No virtual room found with code "${cleaned}".`);
        return;
      }
      navigate(`/mahjong/rooms/${found.id}`);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to look up room code.'
      );
    } finally {
      setJoiningCode(false);
    }
  }

  async function handleCreateRoom(e: FormEvent) {
    e.preventDefault();
    if (!user || !profile) return;
    const trimmedPassword = roomPassword.trim();
    if (isPrivate) {
      if (trimmedPassword.length < ROOM_PASSWORD_MIN_LENGTH) {
        setCreateError(
          `Private room password must be at least ${ROOM_PASSWORD_MIN_LENGTH} characters.`
        );
        return;
      }
      if (trimmedPassword.length > ROOM_PASSWORD_MAX_LENGTH) {
        setCreateError(
          `Private room password must be at most ${ROOM_PASSWORD_MAX_LENGTH} characters.`
        );
        return;
      }
    }
    setCreating(true);
    setCreateError(null);
    try {
      const room = await createVirtualMahjongRoom({
        title,
        config,
        spectatorOpenHands,
        turnTimeLimitSec,
        isPrivate,
        ...(isPrivate ? { password: trimmedPassword } : {}),
        host: { uid: user.uid, displayName: profile.displayName },
      });
      toast.success(
        isPrivate
          ? `Private room ${room.roomCode} created!`
          : `Virtual room ${room.roomCode} created!`
      );
      navigate(`/mahjong/rooms/${room.id}`);
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : 'Failed to create virtual room.'
      );
      setCreating(false);
    }
  }

  async function handleConfirmCancelRoom() {
    if (!cancelTarget || cancellingRoom) return;
    setCancellingRoom(true);
    try {
      await cancelVirtualMahjongRoom({
        roomId: cancelTarget.id,
        meetId: cancelTarget.meetId,
        handsCompleted: cancelTarget.handsCompleted,
      });
      toast.success(`Removed "${cancelTarget.title}" from Live Virtual Tables.`);
      setCancelTarget(null);
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to cancel virtual room.'
      );
    } finally {
      setCancellingRoom(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      {/* Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <Link
            to="/"
            aria-label="Back to Meets"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <h1 className="flex items-center gap-1.5 text-lg font-black tracking-tight text-slate-900 dark:text-slate-100">
              <Gamepad2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              <span>Virtual Mahjong</span>
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              4-player games auto-save to Leaderboard
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowHandGuide(true)}
            title="Winning Hands Guide (SG / HK / MCR)"
            aria-label="Winning Hands Guide"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setShowCreate((p) => !p)}
            className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 text-xs font-extrabold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Plus className="h-4 w-4" />
            {showCreate ? 'Close' : 'New Room'}
          </button>
        </div>
      </header>

      {/* Hot Week Banner */}
      {hotWeek.isHotWeek && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300/80 bg-gradient-to-r from-amber-50 via-orange-50 to-rose-50 px-3.5 py-2.5 text-xs shadow-2xs dark:border-amber-700/70 dark:from-amber-950/55 dark:via-orange-950/45 dark:to-rose-950/45">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-orange-500/15 text-orange-600 dark:bg-amber-400/20 dark:text-amber-300">
            <Flame className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-black text-amber-950 dark:text-amber-200">
              <span>Hot Week Active!</span>
              <span className="rounded-md bg-orange-500/15 px-1.5 py-0.5 text-[10px] font-bold text-orange-700 dark:bg-amber-400/20 dark:text-amber-200">
                {hotWeek.rangeLabel}
              </span>
            </div>
            <p className="mt-0.5 text-[11px] font-medium text-amber-900/90 dark:text-amber-200/80">
              New SG &amp; HK tables default to <strong>No Cap (13 Tai/Fan)</strong> through the end of the month unless manually adjusted.
            </p>
          </div>
        </div>
      )}

      {/* Solo Practice vs Bots Card (Works Offline & Instant!) */}
      <section className="rounded-2xl border border-emerald-300/70 bg-gradient-to-br from-emerald-700 via-emerald-800 to-teal-900 p-4 text-white shadow-sm dark:border-emerald-700/70">
        <div className="flex items-start justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
              <Bot className="h-5 w-5 text-amber-300" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5">
                <h2 className="text-sm font-black tracking-tight">
                  Solo vs Bots (Practice)
                </h2>
                <span className="rounded-md bg-amber-400/20 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-amber-200 ring-1 ring-amber-300/35">
                  Instant · Offline-Ready
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-emerald-100/90">
                Play 1 vs 3 AI bots right away — test rules, tiles &amp; scoring
                without waiting for 3 friends. Does not affect ranked Leaderboard.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'singapore', label: 'Singapore', sub: 'Tai' },
              { id: 'hongkong', label: 'Hong Kong', sub: 'Fan' },
              { id: 'mcr', label: 'China MCR', sub: '8-Pt' },
            ] as const
          ).map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => setPracticeVariant(v.id)}
              className={`rounded-xl border px-2 py-1.5 text-left transition ${
                practiceVariant === v.id
                  ? 'border-amber-300 bg-white text-emerald-950 shadow-xs'
                  : 'border-white/15 bg-white/10 text-emerald-50 hover:bg-white/15'
              }`}
            >
              <div className="text-xs font-black">{v.label}</div>
              <div
                className={`text-[10px] font-bold ${
                  practiceVariant === v.id
                    ? 'text-emerald-700'
                    : 'text-emerald-200/80'
                }`}
              >
                {v.sub}
              </div>
            </button>
          ))}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() =>
              navigate(
                `/mahjong/practice?variant=${practiceVariant}&autodeal=1`
              )
            }
            className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3.5 text-xs font-black text-slate-950 shadow-sm transition hover:bg-amber-300"
          >
            <Play className="h-3.5 w-3.5" />
            <span>Deal Instant Table</span>
          </button>
          <button
            type="button"
            onClick={() =>
              navigate(
                `/mahjong/practice?variant=${practiceVariant}&autodeal=0`
              )
            }
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-extrabold text-white transition hover:bg-white/20"
            title="Configure rules & seats in lobby before dealing"
          >
            <Settings2 className="h-3.5 w-3.5" />
            <span>Custom Rules</span>
          </button>
        </div>
      </section>

      {!workerConfigured && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/50 dark:text-amber-200">
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-extrabold">Virtual Mahjong Server Not Connected</p>
            <p className="mt-0.5 text-[11px] opacity-90">
              Deploy <code className="font-mono">workers/mahjong-worker</code>{' '}
              and set <code className="font-mono">VITE_MAHJONG_WS_URL</code> in
              your environment to enable live multiplayer tables.
            </p>
          </div>
        </div>
      )}

      {/* Join by Room Code */}
      <form
        onSubmit={handleJoinByCode}
        className="flex items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
      >
        <div className="relative flex-1">
          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={codeInput}
            onChange={(e) => setCodeInput(normalizeRoomCode(e.target.value))}
            placeholder="Enter 6-letter Room Code..."
            maxLength={8}
            className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-9 pr-3 text-sm font-black uppercase tracking-widest text-slate-900 placeholder:font-medium placeholder:tracking-normal placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />
        </div>
        <button
          type="submit"
          disabled={joiningCode || codeInput.length < 4}
          className="inline-flex h-10 items-center gap-1 rounded-xl bg-slate-900 px-4 text-xs font-extrabold text-white transition hover:bg-slate-800 disabled:opacity-45 dark:bg-emerald-600 dark:hover:bg-emerald-500"
        >
          <span>{joiningCode ? 'Finding...' : 'Join'}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </form>

      {/* Create Room Form */}
      {showCreate && (
        <form
          onSubmit={handleCreateRoom}
          className="space-y-3.5 rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm dark:border-emerald-800/60 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black text-slate-900 dark:text-slate-100">
              Create Virtual Mahjong Room
            </h2>
            <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
              Auto-Saves Ranked
            </span>
          </div>

          <div>
            <label
              htmlFor="virtual-room-title"
              className="text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Room Name (Optional)
            </label>
            <input
              id="virtual-room-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Friday Night SG Mahjong"
              className="mt-1 h-10 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>

          {/* Rulebook Selector */}
          <div>
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Rulebook Variant
            </label>
            <div className="mt-1.5 grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'singapore', label: 'Singapore', sub: 'Tai · 144 tiles' },
                  { id: 'hongkong', label: 'Hong Kong', sub: 'Fan · 144 tiles' },
                  { id: 'mcr', label: 'China (MCR)', sub: '8-Pt · Fan + 8' },
                ] as const
              ).map((v) => {
                const active = config.variant === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleVariantChange(v.id)}
                    className={`rounded-xl border p-2.5 text-left transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-xs font-extrabold">{v.label}</div>
                    <div
                      className={`text-[10px] ${
                        active
                          ? 'text-emerald-100'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {v.sub}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Room Access: Public vs Private (Password) */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/50">
            <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
              Room Access
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={creating}
                onClick={() => {
                  setIsPrivate(false);
                  setCreateError(null);
                }}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                  !isPrivate
                    ? 'border-emerald-600 bg-emerald-600 text-white shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                <span>Public Room</span>
              </button>
              <button
                type="button"
                disabled={creating}
                onClick={() => {
                  setIsPrivate(true);
                  setCreateError(null);
                }}
                className={`flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                  isPrivate
                    ? 'border-amber-500 bg-amber-500 text-slate-950 shadow-2xs'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Private (Password)</span>
              </button>
            </div>

            {isPrivate && (
              <div className="pt-1">
                <label
                  htmlFor="virtual-room-password"
                  className="text-[11px] font-semibold text-slate-700 dark:text-slate-300"
                >
                  Room Password ({ROOM_PASSWORD_MIN_LENGTH}–{ROOM_PASSWORD_MAX_LENGTH} characters)
                </label>
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    id="virtual-room-password"
                    type={showPassword ? 'text' : 'password'}
                    required={isPrivate}
                    minLength={ROOM_PASSWORD_MIN_LENGTH}
                    maxLength={ROOM_PASSWORD_MAX_LENGTH}
                    autoComplete="new-password"
                    disabled={creating}
                    value={roomPassword}
                    onChange={(e) => {
                      setRoomPassword(e.target.value);
                      if (createError) setCreateError(null);
                    }}
                    placeholder="Set a password for players & spectators"
                    className="h-10 w-full rounded-xl border border-slate-300 bg-white pl-9 pr-10 text-sm font-medium text-slate-900 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((p) => !p)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p className="mt-1 text-[10px] font-medium text-slate-500 dark:text-slate-400">
                  Listed in Live Virtual Tables with a lock badge. Both players and spectators need this password to enter.
                </p>
              </div>
            )}
          </div>

          {/* Full MatchUp Mahjong Rules Config (Chicken Hand / Min Tai / Max Cap / etc.) */}
          <MahjongConfigFields
            config={config}
            onChange={handleConfigChange}
            disabled={creating}
            hotWeek={hotWeek}
          />

          {/* Spectator Visibility & Turn Timer */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                Spectator Hand Visibility
              </div>
              <button
                type="button"
                onClick={() => setSpectatorOpenHands((p) => !p)}
                className={`mt-1.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border text-xs font-bold transition ${
                  spectatorOpenHands
                    ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200'
                    : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                }`}
              >
                {spectatorOpenHands ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Open Hands (God View)</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Public Table Only</span>
                  </>
                )}
              </button>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/50">
              <div className="flex items-center gap-1 text-[11px] font-bold text-slate-700 dark:text-slate-300">
                <Clock className="h-3 w-3" />
                <span>Turn Timer</span>
              </div>
              <div className="mt-1.5 grid grid-cols-4 gap-1">
                {TURN_TIMER_OPTIONS.map((opt) => (
                  <button
                    key={opt.sec}
                    type="button"
                    onClick={() => setTurnTimeLimitSec(opt.sec)}
                    className={`h-9 rounded-lg border text-[11px] font-bold transition ${
                      turnTimeLimitSec === opt.sec
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {createError && (
            <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
              {createError}
            </div>
          )}

          <button
            type="submit"
            disabled={creating || !workerConfigured}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-emerald-600 px-4 text-sm font-extrabold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-55"
          >
            <Sparkles className="h-4 w-4" />
            {creating ? 'Creating Virtual Room...' : 'Create & Open Table'}
          </button>
        </form>
      )}

      {roomsError && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-700 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-300">
          {roomsError}
        </div>
      )}

      {/* Active Virtual Rooms List */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Live Virtual Tables ({rooms.length})
          </h2>
        </div>

        {loadingRooms ? (
          <div className="space-y-2.5">
            {[1, 2].map((i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
              />
            ))}
          </div>
        ) : rooms.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-5 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
            <Gamepad2 className="mx-auto h-8 w-8 text-emerald-500" />
            <p className="mt-2 text-sm font-extrabold text-slate-800 dark:text-slate-200">
              No active virtual Mahjong rooms
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Create a room, share the 6-letter code with 3 friends, and play SG,
              HK, or China MCR Mahjong right in your browser.
            </p>
            {!showCreate && (
              <button
                type="button"
                onClick={() => setShowCreate(true)}
                className="mt-4 inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-extrabold text-white hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                Create Virtual Room
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {rooms.map((room) => {
              const seatedCount = room.seats.filter(Boolean).length;
              const unit = getScoreUnitLabel(room.variant);
              const wind = WIND_BY_ID[room.tableWind];
              const isPlaying =
                room.status === 'playing' || room.status === 'hand_result';
              const isSeated = Boolean(
                user?.uid && room.seatUids.includes(user.uid)
              );

              return (
                <article
                  key={room.id}
                  className="rounded-2xl border border-slate-200 border-l-4 border-l-emerald-500 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                          {room.roomCode}
                        </span>
                        {room.isPrivate && (
                          <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                            <Lock className="h-2.5 w-2.5" />
                            Private
                          </span>
                        )}
                        <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                          {getMahjongVariantLabel(room.variant)}
                        </span>
                      </div>
                      <h3 className="mt-1 truncate text-sm font-black text-slate-900 dark:text-slate-100">
                        {room.title}
                      </h3>
                      <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                        Host: {room.hostName} ·{' '}
                        {room.config.minScore === 0
                          ? 'Chicken Hand'
                          : `Min ${room.config.minScore} ${unit}`}{' '}
                        ·{' '}
                        {room.config.maxCap > 0
                          ? `Cap ${room.config.maxCap} ${unit}`
                          : 'No Cap'}
                      </p>
                    </div>

                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase ${
                        isPlaying
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                          : 'bg-cyan-100 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300'
                      }`}
                    >
                      {isPlaying
                        ? `R${room.currentRound} · ${wind.zh}`
                        : 'Lobby'}
                    </span>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3 text-xs font-bold text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1">
                        <Users className="h-3.5 w-3.5 text-emerald-500" />
                        {seatedCount}/4 Players
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        {room.spectatorOpenHands ? (
                          <Eye className="h-3.5 w-3.5 text-amber-500" />
                        ) : (
                          <EyeOff className="h-3.5 w-3.5" />
                        )}
                        {room.spectatorCount} watching
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(user?.uid === room.hostId || isSuperAdmin(user?.uid)) && (
                        <button
                          type="button"
                          onClick={() => setCancelTarget(room)}
                          title="Cancel / delete virtual room"
                          aria-label={`Cancel ${room.title}`}
                          className="flex h-[38px] w-[38px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}

                      <Link
                        to={`/mahjong/rooms/${room.id}`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-extrabold text-white transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                      >
                        {room.isPrivate && !isSeated && user?.uid !== room.hostId && (
                          <Lock className="h-3.5 w-3.5 text-amber-300" />
                        )}
                        <span>
                          {isSeated
                            ? 'Rejoin Seat'
                            : seatedCount < 4 && !isPlaying
                            ? 'Join / Spectate'
                            : 'Watch Live'}
                        </span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Recently Ended Rooms Hosted by Current User (1-Tap Re-enter & Reopen) */}
      {endedRooms.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Your Recently Ended Rooms ({endedRooms.length})
            </h2>
          </div>

          <div className="space-y-2">
            {endedRooms.map((room) => (
              <article
                key={room.id}
                className="flex items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white/90 p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900/90"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-black tracking-wider text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {room.roomCode}
                    </span>
                    {room.isPrivate && (
                      <span className="inline-flex items-center gap-0.5 rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                        <Lock className="h-2.5 w-2.5" />
                        Private
                      </span>
                    )}
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                      {getMahjongVariantLabel(room.variant)} ·{' '}
                      {room.handsCompleted ?? 0}h
                    </span>
                  </div>
                  <h3 className="mt-1 truncate text-sm font-black text-slate-900 dark:text-slate-100">
                    {room.title}
                  </h3>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCancelTarget(room)}
                    title="Delete ended room"
                    aria-label={`Delete ${room.title}`}
                    className="flex h-[36px] w-[36px] items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 transition hover:bg-rose-100 dark:border-rose-900/70 dark:bg-rose-950/40 dark:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                  <Link
                    to={`/mahjong/rooms/${room.id}`}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 text-xs font-extrabold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    <span>Reopen</span>
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      <ConfirmModal
        open={Boolean(cancelTarget)}
        title={
          cancelTarget?.status === 'lobby' || cancelTarget?.status === 'countdown'
            ? 'Cancel & Delete Lobby?'
            : 'Close & Delete Virtual Table?'
        }
        message={
          cancelTarget
            ? `Remove "${cancelTarget.title}" (${cancelTarget.roomCode}) from Live Virtual Tables?${
                (cancelTarget.handsCompleted ?? 0) === 0
                  ? ' Any empty auto-created virtual meet will also be removed.'
                  : ' Already-synced hands remain on the meet ledger.'
              }`
            : ''
        }
        confirmLabel={cancellingRoom ? 'Deleting...' : 'Delete Lobby'}
        tone="danger"
        busy={cancellingRoom}
        onConfirm={() => void handleConfirmCancelRoom()}
        onCancel={() => setCancelTarget(null)}
      />

      <MahjongHandGuideModal
        open={showHandGuide}
        initialVariant={showCreate ? config.variant : practiceVariant}
        onClose={() => setShowHandGuide(false)}
      />
    </div>
  );
}
