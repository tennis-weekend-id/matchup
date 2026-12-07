import { useEffect, useMemo, useState, type SubmitEvent } from 'react';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Crown,
  FileDown,
  Flag,
  MapPin,
  MessageCircle,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  Zap,
} from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AddParticipantsModal } from '../components/AddParticipantsModal';
import { EditMeetModal } from '../components/EditMeetModal';
import { LeaderboardTable } from '../components/LeaderboardTable';
import { MatchCard } from '../components/MatchCard';
import { MatchGeneratorModal } from '../components/MatchGeneratorModal';
import { MeetChatPanel } from '../components/MeetChatPanel';
import { RegisteredUserPicker } from '../components/RegisteredUserPicker';
import { SportBadge } from '../components/SportBadge';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { useCurrentTimeMs } from '../hooks/useCurrentTimeMs';
import { buildGuestLinkMap } from '../lib/guestIdentity';
import { computeLeaderboard, getMatchFormat } from '../lib/leaderboard';
import {
  applyRecalculatedOop,
  reassignMatchCourt,
  returnMatchToQueue,
  startMatchOnCourt,
  submitMatchScore,
  subscribeMeetMatches,
  swapMatchOrder,
  updateMeetScheduleConfig,
} from '../lib/matchService';
import {
  buildCourtScheduleContext,
  buildScheduleHistory,
  evaluateOopAfterComplete,
  getCourtSlotAvailabilities,
  getMatchConflicts,
  getMatchOrder,
  getMatchPlayerIds,
  getMatchSignature,
  getOpenCourtsForSchedule,
  inferCourtsCount,
  recalculateRemainingOop,
} from '../lib/scheduleEngine';
import {
  addGuestParticipant,
  addParticipantToMeet,
  deleteMeet,
  joinMeet,
  leaveMeet,
  removeParticipant,
  splitRoster,
  subscribeMeet,
  toggleParticipantFlag,
  updateMeetStatus,
  type ParticipantInput,
} from '../lib/meetService';
import {
  getEffectiveMeetStatus,
  getMeetStartsAtMs,
} from '../lib/meetStatus';
import {
  MAX_CUSTOM_FLAG_LENGTH,
  PAID_FLAG_ID,
  PRESET_PARTICIPANT_FLAGS,
  countPaidParticipants,
  getFlagDisplay,
  hasParticipantFlag,
} from '../lib/participantFlags';
import {
  canManageMeet,
  canStartAndScoreMatch,
  isMeetRosterLocked,
} from '../lib/permissions';
import { downloadMeetScorePdf } from '../lib/pdfExport';
import {
  subscribeGuests,
  subscribeRegisteredUsers,
} from '../lib/playerService';
import {
  SPORT_META,
  formatCompactTimeRange,
  formatHour,
  formatTimeRange,
  getCourtDisplayLabel,
  getScoringPreset,
} from '../lib/sports';
import type {
  GuestPlayer,
  Match,
  MatchFormat,
  MatchScore,
  Meet,
  MeetStatus,
  Participant,
  UserProfile,
} from '../types';

type DetailTab = 'roster' | 'matches' | 'standings' | 'chat';

export function MeetDetailPage() {
  const { meetId } = useParams<{ meetId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, profile } = useAuth();
  const { isMeetUnread } = useChatReads();

  const [meet, setMeet] = useState<Meet | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [guests, setGuests] = useState<GuestPlayer[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<DetailTab>(() => {
    const param = searchParams.get('tab');
    if (
      param === 'roster' ||
      param === 'matches' ||
      param === 'standings' ||
      param === 'chat'
    ) {
      return param;
    }
    return 'roster';
  });
  const [guestName, setGuestName] = useState('');
  const [busy, setBusy] = useState(false);
  const [flagBusyId, setFlagBusyId] = useState<string | null>(null);
  const [openFlagTrayId, setOpenFlagTrayId] = useState<string | null>(null);
  const [customFlagInput, setCustomFlagInput] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [showPlayerPicker, setShowPlayerPicker] = useState(false);
  const [showEditMeet, setShowEditMeet] = useState(false);
  const [matchesView, setMatchesView] = useState<'oop' | 'rounds'>('oop');
  const [oopBusy, setOopBusy] = useState(false);
  const [standingsFormat, setStandingsFormat] = useState<MatchFormat | null>(
    null
  );
  const nowMs = useCurrentTimeMs(meet ? [meet] : []);

  useEffect(() => {
    const param = searchParams.get('tab');
    if (
      param === 'roster' ||
      param === 'matches' ||
      param === 'standings' ||
      param === 'chat'
    ) {
      setActiveTab(param);
    }
  }, [searchParams]);

  useEffect(() => {
    if (!meetId) return;
    const unsubMeet = subscribeMeet(
      meetId,
      (data) => {
        setMeet(data);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    const unsubMatches = subscribeMeetMatches(meetId, setMatches, (err) =>
      setError(err.message)
    );
    const unsubGuests = subscribeGuests(setGuests, () => {});
    const unsubUsers = subscribeRegisteredUsers(setUsers, () => {});
    return () => {
      unsubMeet();
      unsubMatches();
      unsubGuests();
      unsubUsers();
    };
  }, [meetId]);

  const { joined, waitlist } = useMemo(
    () => (meet ? splitRoster(meet) : { joined: [], waitlist: [] }),
    [meet]
  );

  const joinedIdSet = useMemo(
    () => new Set(joined.map((p) => p.id)),
    [joined]
  );
  const waitlistIdSet = useMemo(
    () => new Set(waitlist.map((p) => p.id)),
    [waitlist]
  );

  const paidJoinedCount = useMemo(
    () => countPaidParticipants(joined),
    [joined]
  );

  const matchesByRound = useMemo(() => {
    const grouped = new Map<number, Match[]>();
    for (const m of matches) {
      const list = grouped.get(m.round) ?? [];
      list.push(m);
      grouped.set(m.round, list);
    }
    return Array.from(grouped.entries()).sort((a, b) => a[0] - b[0]);
  }, [matches]);

  const scheduledMatches = useMemo(
    () =>
      matches
        .filter((m) => m.status === 'scheduled')
        .sort((a, b) => getMatchOrder(a) - getMatchOrder(b)),
    [matches]
  );

  const inProgressMatches = useMemo(
    () =>
      matches
        .filter((m) => m.status === 'in_progress')
        .sort((a, b) => a.court - b.court || getMatchOrder(a) - getMatchOrder(b)),
    [matches]
  );

  const completedMatches = useMemo(
    () =>
      matches
        .filter((m) => m.status === 'completed')
        .sort(
          (a, b) =>
            (b.completedAt ?? getMatchOrder(b)) -
            (a.completedAt ?? getMatchOrder(a))
        ),
    [matches]
  );

  const autoScheduledMatches = useMemo(
    () => scheduledMatches.filter((m) => m.generationMode !== 'manual'),
    [scheduledMatches]
  );

  const scheduledMatchCount = scheduledMatches.length;

  const activeFormat = useMemo(() => {
    if (meet?.scheduleConfig?.format) return meet.scheduleConfig.format;
    const firstAuto = autoScheduledMatches[0] ?? matches[0];
    if (firstAuto) return firstAuto.format;
    return joined.length >= 4 ? 'doubles' : 'singles';
  }, [meet?.scheduleConfig?.format, autoScheduledMatches, matches, joined.length]);

  const activeGenerationMode = useMemo(() => {
    const saved = meet?.scheduleConfig?.generationMode;
    if (saved && saved !== 'manual') return saved;
    const firstAuto = autoScheduledMatches[0];
    if (firstAuto && firstAuto.generationMode !== 'manual') {
      return firstAuto.generationMode;
    }
    return 'round_robin' as const;
  }, [meet?.scheduleConfig?.generationMode, autoScheduledMatches]);

  const activeCourtsCount = useMemo(
    () =>
      inferCourtsCount(
        matches,
        meet?.scheduleConfig?.courtsCount,
        joined.length,
        activeFormat,
        meet?.sport
      ),
    [
      matches,
      meet?.scheduleConfig?.courtsCount,
      joined.length,
      activeFormat,
      meet?.sport,
    ]
  );

  const autoAdjustOop = meet?.scheduleConfig?.autoAdjustOop ?? true;

  const scheduleHistory = useMemo(
    () => buildScheduleHistory(matches, joined),
    [matches, joined]
  );

  const courtSchedule = useMemo(
    () =>
      meet
        ? buildCourtScheduleContext(meet, activeCourtsCount, nowMs)
        : undefined,
    [meet, activeCourtsCount, nowMs]
  );

  const courtAvailabilities = useMemo(
    () =>
      getCourtSlotAvailabilities(
        activeCourtsCount,
        scheduleHistory.occupiedCourts,
        courtSchedule
      ),
    [activeCourtsCount, scheduleHistory.occupiedCourts, courtSchedule]
  );

  const availableCourts = useMemo(
    () =>
      getOpenCourtsForSchedule(
        activeCourtsCount,
        scheduleHistory.occupiedCourts,
        courtSchedule
      ),
    [activeCourtsCount, scheduleHistory.occupiedCourts, courtSchedule]
  );

  const nextReadyMatch = useMemo(
    () =>
      scheduledMatches.find(
        (m) => !getMatchConflicts(m, scheduleHistory).hasConflict
      ) ?? null,
    [scheduledMatches, scheduleHistory]
  );

  const scheduledIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    scheduledMatches.forEach((m, idx) => map.set(m.id, idx));
    return map;
  }, [scheduledMatches]);

  const compactScheduledScores = scheduledMatches.length > 4;

  const guestLinks = useMemo(
    () => buildGuestLinkMap(guests, users),
    [guests, users]
  );

  const singlesCompletedCount = useMemo(
    () =>
      completedMatches.filter((m) => getMatchFormat(m) === 'singles').length,
    [completedMatches]
  );

  const doublesCompletedCount = useMemo(
    () =>
      completedMatches.filter((m) => getMatchFormat(m) === 'doubles').length,
    [completedMatches]
  );

  const effectiveStandingsFormat: MatchFormat = useMemo(() => {
    if (standingsFormat) return standingsFormat;
    if (doublesCompletedCount > 0 && singlesCompletedCount === 0) {
      return 'doubles';
    }
    if (singlesCompletedCount > 0 && doublesCompletedCount === 0) {
      return 'singles';
    }
    return activeFormat;
  }, [
    standingsFormat,
    doublesCompletedCount,
    singlesCompletedCount,
    activeFormat,
  ]);

  const standings = useMemo(
    () =>
      computeLeaderboard(matches, meet?.sport ?? 'all', {
        formatFilter: effectiveStandingsFormat,
        guestLinks,
      }),
    [matches, meet?.sport, effectiveStandingsFormat, guestLinks]
  );

  function selectTab(nextTab: DetailTab) {
    setActiveTab(nextTab);
    if (nextTab === 'chat') {
      setSearchParams({ tab: 'chat' }, { replace: true });
    } else if (searchParams.has('tab')) {
      setSearchParams({}, { replace: true });
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-lg px-4 pb-24 pt-6">
        <div className="h-48 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
      </div>
    );
  }

  if (!meet) {
    return (
      <div className="mx-auto max-w-lg px-4 pb-24 pt-8 text-center">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
          Meet not found.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex min-h-[44px] items-center rounded-xl bg-slate-900 px-4 text-xs font-bold text-white dark:bg-emerald-600"
        >
          Back to Meets
        </Link>
      </div>
    );
  }

  const isHost = canManageMeet(meet, user?.uid);
  const canStartAndScore = canStartAndScoreMatch(meet, user?.uid);
  const preset = getScoringPreset(meet.scoringPresetId);
  const padelMeta = SPORT_META.padel;
  const isJoined = joined.some((p) => p.id === user?.uid);
  const waitlistIdx = waitlist.findIndex((p) => p.id === user?.uid);
  const isWaitlisted = waitlistIdx !== -1;
  const isRosterLocked = isMeetRosterLocked(meet);
  const effectiveStatus = getEffectiveMeetStatus(meet, nowMs);
  const hasStartTimePassed = nowMs >= getMeetStartsAtMs(meet);
  const hasUnreadChat = activeTab !== 'chat' && isMeetUnread(meet);

  async function handleJoinOrLeave() {
    if (!user || !profile || !meet || isRosterLocked) return;
    setBusy(true);
    setError(null);
    try {
      if (isJoined || isWaitlisted) {
        await leaveMeet(meet.id, user.uid);
      } else {
        await joinMeet(meet.id, {
          uid: user.uid,
          displayName: profile.displayName,
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update roster.');
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickAddRegistered(participant: ParticipantInput) {
    if (!meet) return;
    setError(null);
    setNotice(null);
    try {
      const outcome = await addParticipantToMeet(meet.id, participant);
      if (outcome === 'already') {
        setNotice(`"${participant.displayName}" is already in this meet.`);
      } else if (outcome === 'waitlist') {
        setNotice(
          `Added registered player "${participant.displayName}" to waitlist.`
        );
      } else {
        setNotice(
          `Added registered player "${participant.displayName}" to active roster.`
        );
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to add registered player.'
      );
    }
  }

  async function handleAddGuest(e: SubmitEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!meet || !guestName.trim()) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { outcome, resolvedName, linkedToRegistered } =
        await addGuestParticipant(meet.id, guestName, user?.uid ?? 'host');
      if (outcome === 'already') {
        setNotice(
          linkedToRegistered
            ? `"${resolvedName}" (linked registered account) is already in this meet.`
            : `"${resolvedName}" is already in this meet.`
        );
      } else if (linkedToRegistered) {
        setNotice(
          outcome === 'waitlist'
            ? `Matched linked account "${resolvedName}" — added to waitlist.`
            : `Matched linked account "${resolvedName}" — added to roster.`
        );
      } else {
        setNotice(
          outcome === 'waitlist'
            ? `Added guest "${resolvedName}" to waitlist (persistent ID).`
            : `Added guest "${resolvedName}" to roster (persistent ID).`
        );
      }
      setGuestName('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add guest.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRemovePlayer(participantId: string) {
    if (!meet) return;
    setBusy(true);
    setError(null);
    try {
      await removeParticipant(meet.id, participantId);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove participant.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleFlag(participantId: string, flag: string) {
    if (!meet || !flag.trim()) return;
    setFlagBusyId(participantId);
    setError(null);
    try {
      await toggleParticipantFlag(meet.id, participantId, flag);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update player flag.'
      );
    } finally {
      setFlagBusyId(null);
    }
  }

  async function handleAddCustomFlag(e: SubmitEvent<HTMLFormElement>, participantId: string) {
    e.preventDefault();
    const cleaned = customFlagInput.trim();
    if (!cleaned) return;
    await handleToggleFlag(participantId, cleaned);
    setCustomFlagInput('');
  }

  async function handleStatusChange(status: MeetStatus) {
    if (!meet) return;
    try {
      await updateMeetStatus(meet.id, status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  async function handleDeleteMeet() {
    if (!meet) return;
    if (!window.confirm('Delete this meet and all its matches?')) return;
    try {
      await deleteMeet(meet.id);
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete meet.');
    }
  }

  async function runOopRecalculation(
    snapshotMatches: Match[],
    options?: {
      deferPlayerIds?: ReadonlySet<string>;
      deferMatchSignature?: string;
      noticeText?: string;
    }
  ) {
    if (!meet) return;
    const targetAuto = snapshotMatches
      .filter((m) => m.status === 'scheduled' && m.generationMode !== 'manual')
      .sort((a, b) => getMatchOrder(a) - getMatchOrder(b));
    if (targetAuto.length === 0) return;

    const genMode =
      meet.scheduleConfig?.generationMode &&
      meet.scheduleConfig.generationMode !== 'manual'
        ? meet.scheduleConfig.generationMode
        : targetAuto[0].generationMode !== 'manual'
        ? targetAuto[0].generationMode
        : 'round_robin';
    const fmt = meet.scheduleConfig?.format ?? targetAuto[0].format;

    const drafts = recalculateRemainingOop({
      players: joined,
      allMatches: snapshotMatches,
      courtsCount: activeCourtsCount,
      format: fmt,
      generationMode: genMode,
      targetScheduledCount: targetAuto.length,
      courtSchedule: buildCourtScheduleContext(
        meet,
        activeCourtsCount,
        Date.now()
      ),
      fixedTeamPlayerIds: meet.scheduleConfig?.fixedTeamPlayerIds,
      deferPlayerIds: options?.deferPlayerIds,
      deferMatchSignature: options?.deferMatchSignature,
    });

    if (drafts.length === 0) return;
    await applyRecalculatedOop(meet, targetAuto, drafts);
    if (options?.noticeText) {
      setNotice(options.noticeText);
    }
  }

  async function handleToggleAutoOop() {
    if (!meet) return;
    setOopBusy(true);
    setError(null);
    try {
      await updateMeetScheduleConfig(meet.id, {
        courtsCount: activeCourtsCount,
        format: activeFormat,
        generationMode: activeGenerationMode,
        autoAdjustOop: !autoAdjustOop,
        fixedTeamPlayerIds: meet.scheduleConfig?.fixedTeamPlayerIds,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update OOP setting.'
      );
    } finally {
      setOopBusy(false);
    }
  }

  async function handleManualRecalculateOop() {
    if (!meet) return;
    setOopBusy(true);
    setError(null);
    setNotice(null);
    try {
      await runOopRecalculation(matches, {
        noticeText:
          'Recalculated upcoming Order of Play while preserving played & ongoing combinations.',
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to recalculate OOP.'
      );
    } finally {
      setOopBusy(false);
    }
  }

  async function handleStartMatch(match: Match, court: number) {
    if (!meet) return;
    const courtLabel = getCourtDisplayLabel(
      meet.sport,
      court,
      meet.courtBookings
    );
    const conflict = getMatchConflicts(match, scheduleHistory);
    if (conflict.hasConflict) {
      setError(
        `Cannot start: ${conflict.busyPlayers
          .map(
            (p) =>
              `${p.playerName} is still on ${getCourtDisplayLabel(
                meet.sport,
                p.court,
                meet.courtBookings
              )}`
          )
          .join(', ')}.`
      );
      return;
    }
    if (scheduleHistory.occupiedCourts.has(court)) {
      setError(`${courtLabel} already has an ongoing match.`);
      return;
    }

    setOopBusy(true);
    setError(null);
    setNotice(null);
    try {
      const startedOutOfOrder = scheduledMatches[0]?.id !== match.id;
      await startMatchOnCourt(match.id, court);

      const now = Date.now();
      const nextMatches = matches.map((m) =>
        m.id === match.id
          ? {
              ...m,
              status: 'in_progress' as const,
              court,
              startedAt: now,
              updatedAt: now,
            }
          : m
      );

      if (isHost && autoAdjustOop) {
        const nextHistory = buildScheduleHistory(nextMatches, joined);
        const remainingAuto = nextMatches
          .filter(
            (m) => m.status === 'scheduled' && m.generationMode !== 'manual'
          )
          .sort((a, b) => getMatchOrder(a) - getMatchOrder(b));
        const nextSchedule = buildCourtScheduleContext(
          meet,
          activeCourtsCount,
          now
        );
        const nextOpenCount = Math.max(
          1,
          getOpenCourtsForSchedule(
            activeCourtsCount,
            nextHistory.occupiedCourts,
            nextSchedule
          ).length
        );
        const frontHasConflict = remainingAuto
          .slice(0, nextOpenCount)
          .some((m) => getMatchConflicts(m, nextHistory).hasConflict);

        if (remainingAuto.length > 0 && (startedOutOfOrder || frontHasConflict)) {
          await runOopRecalculation(nextMatches, {
            noticeText: startedOutOfOrder
              ? `Started on ${courtLabel} & auto-updated next OOP.`
              : `Started on ${courtLabel} & cleared busy-player conflict in next OOP.`,
          });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start match.');
    } finally {
      setOopBusy(false);
    }
  }

  async function handleReturnToQueue(match: Match) {
    setOopBusy(true);
    setError(null);
    try {
      await returnMatchToQueue(match.id);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to return match to queue.'
      );
    } finally {
      setOopBusy(false);
    }
  }

  async function handleSkipMatch(match: Match) {
    if (!meet) return;
    setOopBusy(true);
    setError(null);
    setNotice(null);
    try {
      const conflict = getMatchConflicts(match, scheduleHistory);
      const deferSignature = getMatchSignature(
        match.teamA.playerIds,
        match.teamB.playerIds
      );
      // If blocked by busy players, only busy players stay excluded so waiting
      // players can immediately play; if all players are free, defer all 4 for slot #1.
      const deferPlayerIds = conflict.hasConflict
        ? new Set(conflict.busyPlayers.map((bp) => bp.playerId))
        : new Set(getMatchPlayerIds(match));

      await runOopRecalculation(matches, {
        deferPlayerIds,
        deferMatchSignature: deferSignature,
        noticeText:
          'Skipped match & recalculated next OOP (played combinations preserved).',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to skip match.');
    } finally {
      setOopBusy(false);
    }
  }

  async function handleMoveScheduledMatch(
    match: Match,
    direction: 'up' | 'down'
  ) {
    const idx = scheduledMatches.findIndex((m) => m.id === match.id);
    if (idx === -1) return;
    const neighborIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (neighborIdx < 0 || neighborIdx >= scheduledMatches.length) return;

    setOopBusy(true);
    setError(null);
    try {
      await swapMatchOrder(match, scheduledMatches[neighborIdx]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder match.');
    } finally {
      setOopBusy(false);
    }
  }

  async function handleCompleteMatch(match: Match, score: MatchScore) {
    if (!meet || !user) return;
    setError(null);
    await submitMatchScore(match.id, score, user.uid);

    if (!isHost || !autoAdjustOop) return;

    const now = Date.now();
    const nextMatches = matches.map((m) =>
      m.id === match.id
        ? {
            ...m,
            score,
            status: 'completed' as const,
            completedAt: now,
            completedBy: user.uid,
            updatedAt: now,
          }
        : m
    );

    const action = evaluateOopAfterComplete(
      nextMatches,
      activeCourtsCount,
      buildCourtScheduleContext(meet, activeCourtsCount, now)
    );
    if (action.type === 'recalculate') {
      await runOopRecalculation(nextMatches, {
        noticeText: `${getCourtDisplayLabel(
          meet.sport,
          match.court,
          meet.courtBookings
        )} opened — next OOP auto-adjusted around busy players.`,
      });
    } else if (action.type === 'reassign_court') {
      await reassignMatchCourt(action.matchId, action.court);
    }
  }

  function handleExportPdf() {
    if (!meet || meet.status !== 'completed') return;
    setError(null);
    try {
      const filename = downloadMeetScorePdf({
        meet,
        matches,
        guestLinks,
      });
      setNotice(`Exported score report (${filename}).`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to export PDF report.'
      );
    }
  }

  function renderParticipantRow(
    p: Participant,
    badgeLabel: string,
    isWaitlistRow: boolean
  ) {
    const isPaid = hasParticipantFlag(p, PAID_FLAG_ID);
    const activeFlags = p.flags ?? [];
    const flagTrayOpen = openFlagTrayId === p.id;
    const isUpdatingFlags = flagBusyId === p.id;

    return (
      <li key={p.id} className="px-4 py-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-start gap-2.5">
            <span
              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                isWaitlistRow
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
              }`}
            >
              {badgeLabel}
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {p.displayName}
                </span>
                {p.id === meet?.hostId && (
                  <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                    <Crown className="h-2.5 w-2.5" />
                    Host
                  </span>
                )}
                {p.id === user?.uid && (
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                    You
                  </span>
                )}
                {p.isGuestWalkIn ? (
                  <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                    Guest
                  </span>
                ) : (
                  p.id !== user?.uid &&
                  p.id !== meet?.hostId && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                      <UserCheck className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400" />
                      Registered
                    </span>
                  )
                )}
              </div>

              {/* Player Flags (visible to everyone) */}
              {activeFlags.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {activeFlags.map((flag) => {
                    const display = getFlagDisplay(flag);
                    return (
                      <span
                        key={display.id}
                        className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-extrabold ${display.badgeClass}`}
                      >
                        {display.id === PAID_FLAG_ID && (
                          <Check className="h-2.5 w-2.5 stroke-[3]" />
                        )}
                        {display.label}
                      </span>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Host Controls: 1-tap PAID + Extra Flag tray + Remove */}
          {isHost && (
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={isUpdatingFlags}
                onClick={() => handleToggleFlag(p.id, PAID_FLAG_ID)}
                aria-label={
                  isPaid
                    ? `Unmark ${p.displayName} as paid`
                    : `Mark ${p.displayName} as paid`
                }
                className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2 text-[10px] font-extrabold transition disabled:opacity-50 ${
                  isPaid
                    ? 'border-emerald-500 bg-emerald-600 text-white hover:bg-emerald-700'
                    : 'border-slate-200 bg-white text-slate-500 hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:border-emerald-700 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-300'
                }`}
              >
                {isPaid && <Check className="h-3 w-3 stroke-[3]" />}
                PAID
              </button>

              <button
                type="button"
                disabled={isUpdatingFlags}
                onClick={() => {
                  setOpenFlagTrayId((prev) => (prev === p.id ? null : p.id));
                  setCustomFlagInput('');
                }}
                aria-label={`Manage flags for ${p.displayName}`}
                className={`flex h-8 w-8 items-center justify-center rounded-lg border transition ${
                  flagTrayOpen
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 bg-white text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-200'
                }`}
              >
                <Flag className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => handleRemovePlayer(p.id)}
                disabled={busy}
                aria-label={`Remove ${p.displayName}`}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:text-slate-500 dark:hover:bg-rose-950/60 dark:hover:text-rose-400"
              >
                <UserMinus className="h-4 w-4" />
              </button>
            </div>
          )}
        </div>

        {/* Expandable Flag Tray for Host */}
        {isHost && flagTrayOpen && (
          <div className="mt-2.5 space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-800/70">
            <div className="flex flex-wrap gap-1.5">
              {PRESET_PARTICIPANT_FLAGS.map((presetFlag) => {
                const active = hasParticipantFlag(p, presetFlag.id);
                return (
                  <button
                    key={presetFlag.id}
                    type="button"
                    disabled={isUpdatingFlags}
                    onClick={() => handleToggleFlag(p.id, presetFlag.id)}
                    className={`inline-flex h-7 items-center gap-1 rounded-lg border px-2 text-[11px] font-bold transition disabled:opacity-50 ${
                      active
                        ? presetFlag.activeButtonClass
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                    {presetFlag.label}
                  </button>
                );
              })}

              {/* Custom flags currently on this player (tap to remove) */}
              {activeFlags
                .filter((f) => !getFlagDisplay(f).isPreset)
                .map((custom) => (
                  <button
                    key={custom}
                    type="button"
                    disabled={isUpdatingFlags}
                    onClick={() => handleToggleFlag(p.id, custom)}
                    className="inline-flex h-7 items-center gap-1 rounded-lg border border-teal-300 bg-teal-600 px-2 text-[11px] font-bold text-white dark:border-teal-700"
                  >
                    <span>{custom}</span>
                    <span className="text-teal-200">×</span>
                  </button>
                ))}
            </div>

            <form
              onSubmit={(e) => handleAddCustomFlag(e, p.id)}
              className="flex gap-1.5"
            >
              <input
                type="text"
                maxLength={MAX_CUSTOM_FLAG_LENGTH}
                value={customFlagInput}
                onChange={(e) => setCustomFlagInput(e.target.value)}
                placeholder="Custom flag (e.g. Need Racket)..."
                className="h-8 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={isUpdatingFlags || !customFlagInput.trim()}
                className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-2.5 text-[11px] font-bold text-white disabled:opacity-40 dark:bg-emerald-600"
              >
                <Plus className="h-3 w-3" />
                Add
              </button>
            </form>
          </div>
        )}
      </li>
    );
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-2">
        <Link
          to="/"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-white px-3 text-xs font-bold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-800 dark:hover:bg-slate-800"
        >
          <ArrowLeft className="h-4 w-4" />
          Meets
        </Link>

        {isHost && (
          <div className="flex items-center gap-1.5">
            <select
              aria-label="Meet status"
              value={effectiveStatus}
              onChange={(e) => handleStatusChange(e.target.value as MeetStatus)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-800 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
            >
              <option value="upcoming" disabled={hasStartTimePassed}>
                {hasStartTimePassed
                  ? 'Upcoming (start time passed)'
                  : 'Upcoming'}
              </option>
              <option value="live">Live</option>
              <option value="completed">Completed</option>
            </select>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setError(null);
                setShowEditMeet(true);
              }}
              aria-label="Edit meet"
              className="inline-flex h-10 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Pencil className="h-3.5 w-3.5" />
              Edit
            </button>
            <button
              type="button"
              onClick={handleDeleteMeet}
              aria-label="Delete meet"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 dark:border-rose-800/70 dark:bg-rose-950/60 dark:text-rose-400 dark:hover:bg-rose-950"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Meet Summary Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <SportBadge sport={meet.sport} />
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {preset?.label}
            </span>
            {meet.sport === 'padel' && meet.padelGoldenPoint && (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${padelMeta.softBadgeClass}`}
              >
                Golden Point
              </span>
            )}
            {meet.sport === 'padel' &&
              meet.scoringPresetId === 'pad_americano' && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${padelMeta.softBadgeClass}`}
                >
                  Target {meet.padelTargetPoints ?? 24} pts
                </span>
              )}
          </div>
          <span
            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
              effectiveStatus === 'live'
                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                : effectiveStatus === 'completed'
                ? 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                : 'bg-cyan-50 text-cyan-800 dark:bg-cyan-950/70 dark:text-cyan-300'
            }`}
          >
            {effectiveStatus}
          </span>
        </div>

        <h1 className="mt-2.5 text-xl font-black tracking-tight text-slate-900 dark:text-slate-100">
          {meet.title}
        </h1>
        <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
          Hosted by {meet.hostName}
        </p>

        <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-400">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-slate-400 dark:text-slate-500" />
            <span>{meet.clubName}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              {meet.date}
            </span>
            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
              <Clock className="h-4 w-4 text-slate-400 dark:text-slate-500" />
              {formatTimeRange(meet.startHour, meet.durationHours)}
            </span>
          </div>
          {meet.courtBookings && meet.courtBookings.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {meet.courtBookings.map((cb) => (
                <span
                  key={cb.id}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300"
                >
                  <span>{cb.courtLabel}</span>
                  <span className="font-semibold text-emerald-700/80 dark:text-emerald-400/80">
                    {formatCompactTimeRange(cb.startHour, cb.durationHours)}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900 dark:text-slate-100">
              <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              {joined.length} / {meet.maxPlayers} Joined
            </div>
            {waitlist.length > 0 && (
              <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                {waitlist.length} on Waitlist (auto-promotes)
              </p>
            )}
          </div>

          {isRosterLocked ? (
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleExportPdf}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 text-xs font-bold text-white shadow-2xs transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <FileDown className="h-4 w-4" />
                Export PDF
              </button>
              <span
                className={`inline-flex min-h-[44px] items-center rounded-xl border px-3.5 text-xs font-bold ${
                  isJoined
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : isWaitlisted
                    ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    : 'border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {isJoined
                  ? 'Joined'
                  : isWaitlisted
                  ? `Waitlist #${waitlistIdx + 1}`
                  : 'Completed'}
              </span>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleJoinOrLeave}
              className={`min-h-[44px] rounded-xl px-4 text-xs font-bold transition disabled:opacity-60 ${
                isJoined
                  ? 'border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                  : isWaitlisted
                  ? 'border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300 dark:hover:bg-amber-950'
                  : joined.length >= meet.maxPlayers
                  ? 'bg-amber-500 text-white hover:bg-amber-600'
                  : 'bg-emerald-600 text-white hover:bg-emerald-700'
              }`}
            >
              {isJoined
                ? 'Leave Meet'
                : isWaitlisted
                ? `Waitlist #${waitlistIdx + 1} · Leave`
                : joined.length >= meet.maxPlayers
                ? 'Join Waitlist'
                : 'Join Meet'}
            </button>
          )}
        </div>
      </section>

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/60 dark:text-rose-300">
          {error}
        </div>
      )}

      {/* Section Tabs (4 tabs including Chat with Unread Red Dot) */}
      <div className="grid grid-cols-4 gap-1 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800">
        {(
          [
            { id: 'roster', label: `Roster (${joined.length})` },
            { id: 'matches', label: `Matches (${matches.length})` },
            { id: 'standings', label: 'Standings' },
            { id: 'chat', label: 'Chat' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => selectTab(tab.id)}
            className={`relative flex min-h-[42px] items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-bold transition ${
              activeTab === tab.id
                ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
            }`}
          >
            {tab.id === 'chat' && <MessageCircle className="h-3.5 w-3.5" />}
            <span className="truncate">{tab.label}</span>
            {tab.id === 'chat' && hasUnreadChat && (
              <span
                aria-label="Unread chat messages"
                className="h-2 w-2 shrink-0 rounded-full bg-rose-500"
              />
            )}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === 'roster' && (
        <div className="space-y-4">
          {isHost && (
            <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
              {/* 1-Tap Quick-Add Registered Users */}
              <RegisteredUserPicker
                mode="quick-add"
                users={users}
                existingJoinedIds={joinedIdSet}
                existingWaitlistIds={waitlistIdSet}
                onQuickAdd={handleQuickAddRegistered}
                busy={busy}
              />

              <div className="h-px bg-slate-100 dark:bg-slate-800" />

              <button
                type="button"
                onClick={() => {
                  setNotice(null);
                  setError(null);
                  setShowPlayerPicker(true);
                }}
                className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950"
              >
                <Users className="h-4 w-4" />
                Browse All Players &amp; Guests (Multi-Select)
              </button>

              <form onSubmit={handleAddGuest} className="flex gap-2">
                <input
                  type="text"
                  value={guestName}
                  onChange={(e) => setGuestName(e.target.value)}
                  placeholder="Quick add walk-in guest name..."
                  className="h-10 min-w-0 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={busy || !guestName.trim()}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-bold text-white disabled:opacity-50 dark:bg-emerald-600"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Guest
                </button>
              </form>
            </div>
          )}

          {/* Joined Roster */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/70">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Active Roster ({joined.length} / {meet.maxPlayers})
              </span>
              {joined.length > 0 && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-extrabold ${
                    paidJoinedCount === joined.length
                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300'
                      : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                  }`}
                >
                  {paidJoinedCount === joined.length && (
                    <Check className="h-3 w-3 stroke-[3]" />
                  )}
                  {paidJoinedCount}/{joined.length} PAID
                </span>
              )}
            </div>
            {joined.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No players joined yet. Tap Join Meet above!
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                {joined.map((p, idx) =>
                  renderParticipantRow(p, String(idx + 1), false)
                )}
              </ul>
            )}
          </div>

          {/* Waitlist */}
          {waitlist.length > 0 && (
            <div className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-2xs dark:border-amber-800/70 dark:bg-slate-900">
              <div className="border-b border-amber-100 bg-amber-50 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/60 dark:text-amber-300">
                Waitlist Queue ({waitlist.length})
              </div>
              <ul className="divide-y divide-amber-50 dark:divide-amber-950/50">
                {waitlist.map((p, idx) =>
                  renderParticipantRow(p, `W${idx + 1}`, true)
                )}
              </ul>
            </div>
          )}
        </div>
      )}

      {activeTab === 'matches' && (
        <div className="space-y-4">
          {isHost && (
            <button
              type="button"
              onClick={() => setShowGenerator(true)}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl bg-slate-900 px-4 text-sm font-bold text-white shadow-xs transition hover:bg-slate-800 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Sparkles className="h-4 w-4 text-emerald-400 dark:text-white" />
              Generate / Add Matches
            </button>
          )}

          {matches.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-4 py-10 text-center dark:border-slate-700 dark:bg-slate-900">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                No matches generated yet
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isHost
                  ? 'Tap "Generate / Add Matches" to create Singles or Doubles rounds.'
                  : 'Waiting for the host to generate matches.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* View & Live OOP Controls Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="inline-flex rounded-xl bg-slate-100 p-0.5 dark:bg-slate-800">
                  <button
                    type="button"
                    onClick={() => setMatchesView('oop')}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold transition ${
                      matchesView === 'oop'
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    Order of Play
                  </button>
                  <button
                    type="button"
                    onClick={() => setMatchesView('rounds')}
                    className={`min-h-[34px] rounded-lg px-2.5 text-xs font-bold transition ${
                      matchesView === 'rounds'
                        ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    By Round
                  </button>
                </div>

                {isHost && autoScheduledMatches.length > 0 && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={oopBusy}
                      onClick={handleToggleAutoOop}
                      title="Automatically adjust next Order of Play when skipping, starting out-of-order, or completing a court with conflicts"
                      className={`inline-flex h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition disabled:opacity-50 ${
                        autoAdjustOop
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300 dark:hover:bg-emerald-950'
                          : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-400 dark:hover:bg-slate-700'
                      }`}
                    >
                      <Zap className="h-3 w-3" />
                      Auto-OOP {autoAdjustOop ? 'ON' : 'OFF'}
                    </button>
                    <button
                      type="button"
                      disabled={oopBusy}
                      onClick={handleManualRecalculateOop}
                      title="Recalculate upcoming scheduled matches using played & ongoing history"
                      className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 text-[11px] font-bold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${oopBusy ? 'animate-spin' : ''}`}
                      />
                      Recalc
                    </button>
                  </div>
                )}
              </div>

              {matchesView === 'oop' ? (
                <div className="space-y-5">
                  {/* Live Courts Strip */}
                  {(activeCourtsCount > 1 || inProgressMatches.length > 0) && (
                    <section className="space-y-2">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Live {SPORT_META[meet.sport].venueUnitPlural} ({inProgressMatches.length}/{activeCourtsCount} active)
                        </h2>
                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                          {scheduleHistory.busyPlayerIds.size} on court ·{' '}
                          {Math.max(
                            0,
                            joined.length - scheduleHistory.busyPlayerIds.size
                          )}{' '}
                          free
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {courtAvailabilities.map((slot) => {
                          const courtNum = slot.court;
                          const liveMatch =
                            scheduleHistory.occupiedCourts.get(courtNum);
                          const courtLabel = getCourtDisplayLabel(
                            meet.sport,
                            courtNum,
                            meet.courtBookings
                          );
                          const booking = meet.courtBookings?.[courtNum - 1];
                          const isUpcoming = slot.state === 'upcoming';
                          const isEnded = slot.state === 'ended';
                          return (
                            <div
                              key={courtNum}
                              className={`rounded-2xl border p-2.5 transition ${
                                liveMatch
                                  ? 'border-sky-200 bg-sky-50/70 dark:border-sky-800/70 dark:bg-sky-950/40'
                                  : isUpcoming || isEnded
                                  ? 'border-slate-200 bg-slate-50/80 dark:border-slate-800 dark:bg-slate-900/70'
                                  : 'border-emerald-200 bg-emerald-50/50 dark:border-emerald-800/70 dark:bg-emerald-950/35'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-xs font-extrabold text-slate-900 dark:text-slate-100">
                                  {courtLabel}
                                </span>
                                {liveMatch ? (
                                  <span className="inline-flex items-center gap-1 rounded-full bg-sky-600 px-2 py-0.5 text-[10px] font-bold text-white">
                                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" />
                                    LIVE
                                  </span>
                                ) : isUpcoming && booking ? (
                                  <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-950/70 dark:text-amber-300">
                                    Opens {formatHour(booking.startHour)}
                                  </span>
                                ) : isEnded && booking ? (
                                  <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                                    Ended{' '}
                                    {formatHour(
                                      (booking.startHour +
                                        booking.durationHours) %
                                        24
                                    )}
                                  </span>
                                ) : (
                                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                                    OPEN
                                  </span>
                                )}
                              </div>
                              {booking && (
                                <p className="mt-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                                  {formatCompactTimeRange(
                                    booking.startHour,
                                    booking.durationHours
                                  )}
                                </p>
                              )}
                              {liveMatch ? (
                                <p className="mt-1.5 truncate text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                                  {liveMatch.teamA.playerNames.join(' & ')} vs{' '}
                                  {liveMatch.teamB.playerNames.join(' & ')}
                                </p>
                              ) : canStartAndScore && nextReadyMatch ? (
                                <button
                                  type="button"
                                  disabled={oopBusy}
                                  onClick={() =>
                                    handleStartMatch(nextReadyMatch, courtNum)
                                  }
                                  className={`mt-1.5 inline-flex h-7 w-full items-center justify-center gap-1 rounded-lg px-2 text-[11px] font-bold transition disabled:opacity-50 ${
                                    isUpcoming || isEnded
                                      ? 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  }`}
                                >
                                  <Play className="h-3 w-3 fill-current" />
                                  {isUpcoming
                                    ? 'Start Early'
                                    : isEnded
                                    ? 'Use Overtime'
                                    : 'Start Next Ready'}
                                </button>
                              ) : (
                                <p className="mt-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                  {scheduledMatches.length > 0
                                    ? 'Waiting for ready players'
                                    : 'No queued matches'}
                                </p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  )}

                  {/* On Court Now */}
                  {inProgressMatches.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                          On {SPORT_META[meet.sport].venueUnit} Now ({inProgressMatches.length})
                        </h2>
                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                          Enter score when finished
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {inProgressMatches.map((m) => (
                          <MatchCard
                            key={m.id}
                            match={m}
                            isHost={isHost}
                            canStartAndScore={canStartAndScore}
                            currentUserId={user?.uid ?? ''}
                            showRoundBadge
                            courtBookings={meet.courtBookings}
                            actionBusy={oopBusy}
                            onReturnToQueue={handleReturnToQueue}
                            onComplete={handleCompleteMatch}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Up Next: Order of Play Queue */}
                  {scheduledMatches.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Up Next · Order of Play ({scheduledMatches.length})
                        </h2>
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {
                            scheduledMatches.filter(
                              (m) =>
                                !getMatchConflicts(m, scheduleHistory).hasConflict
                            ).length
                          }{' '}
                          ready
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {scheduledMatches.map((m, idx) => (
                          <MatchCard
                            key={m.id}
                            match={m}
                            isHost={isHost}
                            canStartAndScore={canStartAndScore}
                            currentUserId={user?.uid ?? ''}
                            oopPosition={idx + 1}
                            showRoundBadge
                            conflicts={getMatchConflicts(m, scheduleHistory)}
                            availableCourts={availableCourts}
                            courtBookings={meet.courtBookings}
                            compactScoreEntry={compactScheduledScores}
                            actionBusy={oopBusy}
                            canMoveUp={idx > 0}
                            canMoveDown={idx < scheduledMatches.length - 1}
                            onStartOnCourt={handleStartMatch}
                            onSkip={handleSkipMatch}
                            onMoveUp={(item) =>
                              handleMoveScheduledMatch(item, 'up')
                            }
                            onMoveDown={(item) =>
                              handleMoveScheduledMatch(item, 'down')
                            }
                            onComplete={handleCompleteMatch}
                          />
                        ))}
                      </div>
                    </section>
                  )}

                  {/* Completed Matches */}
                  {completedMatches.length > 0 && (
                    <section className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Completed ({completedMatches.length})
                        </h2>
                      </div>
                      <div className="space-y-2.5">
                        {completedMatches.map((m) => (
                          <MatchCard
                            key={m.id}
                            match={m}
                            isHost={isHost}
                            canStartAndScore={canStartAndScore}
                            currentUserId={user?.uid ?? ''}
                            showRoundBadge
                            courtBookings={meet.courtBookings}
                            actionBusy={oopBusy}
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>
              ) : (
                /* By Round View */
                <div className="space-y-5">
                  {matchesByRound.map(([roundNum, roundMatches]) => (
                    <div key={roundNum} className="space-y-2.5">
                      <div className="flex items-center justify-between px-1">
                        <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                          Round {roundNum}
                        </h2>
                        <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                          {
                            roundMatches.filter((m) => m.status === 'completed')
                              .length
                          }{' '}
                          / {roundMatches.length} completed
                        </span>
                      </div>
                      <div className="space-y-2.5">
                        {roundMatches.map((m) => {
                          const schedIdx = scheduledIndexMap.get(m.id);
                          return (
                            <MatchCard
                              key={m.id}
                              match={m}
                              isHost={isHost}
                              canStartAndScore={canStartAndScore}
                              currentUserId={user?.uid ?? ''}
                              oopPosition={
                                schedIdx !== undefined ? schedIdx + 1 : undefined
                              }
                              conflicts={
                                m.status === 'scheduled'
                                  ? getMatchConflicts(m, scheduleHistory)
                                  : undefined
                              }
                              availableCourts={
                                m.status === 'scheduled'
                                  ? availableCourts
                                  : undefined
                              }
                              courtBookings={meet.courtBookings}
                              compactScoreEntry={compactScheduledScores}
                              actionBusy={oopBusy}
                              canMoveUp={
                                schedIdx !== undefined && schedIdx > 0
                              }
                              canMoveDown={
                                schedIdx !== undefined &&
                                schedIdx < scheduledMatches.length - 1
                              }
                              onStartOnCourt={handleStartMatch}
                              onReturnToQueue={handleReturnToQueue}
                              onSkip={handleSkipMatch}
                              onMoveUp={(item) =>
                                handleMoveScheduledMatch(item, 'up')
                              }
                              onMoveDown={(item) =>
                                handleMoveScheduledMatch(item, 'down')
                              }
                              onComplete={handleCompleteMatch}
                            />
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {activeTab === 'standings' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Meet Standings
            </h2>
            <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500">
              Ranked by Win % → Wins → Diff
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl bg-slate-200/70 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => setStandingsFormat('singles')}
              className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                effectiveStandingsFormat === 'singles'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Singles (1v1) · {singlesCompletedCount}
            </button>
            <button
              type="button"
              onClick={() => setStandingsFormat('doubles')}
              className={`min-h-[38px] rounded-xl text-xs font-bold transition ${
                effectiveStandingsFormat === 'doubles'
                  ? 'bg-white text-slate-900 shadow-2xs dark:bg-slate-700 dark:text-white'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Doubles (2v2) · {doublesCompletedCount}
            </button>
          </div>
          <LeaderboardTable
            rows={standings}
            showSportBadge={false}
            emptyMessage={`No completed ${
              effectiveStandingsFormat === 'singles'
                ? 'Singles (1v1)'
                : 'Doubles (2v2)'
            } matches in this meet yet.`}
          />
        </div>
      )}

      {activeTab === 'chat' && user && profile && (
        <MeetChatPanel
          meet={meet}
          currentUser={{ uid: user.uid, displayName: profile.displayName }}
          isHost={isHost}
        />
      )}

      {showGenerator && (
        <MatchGeneratorModal
          meet={meet}
          joinedPlayers={joined}
          matches={matches}
          onClose={() => setShowGenerator(false)}
        />
      )}

      {showPlayerPicker && user && (
        <AddParticipantsModal
          meet={meet}
          currentUserId={user.uid}
          onClose={() => setShowPlayerPicker(false)}
        />
      )}

      {showEditMeet && (
        <EditMeetModal
          meet={meet}
          matchCount={matches.length}
          scheduledMatchCount={scheduledMatchCount}
          registeredUsers={users}
          onClose={() => setShowEditMeet(false)}
          onSaved={(msg) => setNotice(msg)}
        />
      )}
    </div>
  );
}
