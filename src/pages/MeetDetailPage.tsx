import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { MessageCircle, X } from 'lucide-react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { AddToCalendarModal } from '../components/AddToCalendarModal';
import { ConfirmModal } from '../components/ConfirmModal';
import { MeetHeaderCard } from '../components/meet/MeetHeaderCard';
import { MeetMahjongStandingsTab } from '../components/meet/MeetMahjongStandingsTab';
import { MeetMahjongTab } from '../components/meet/MeetMahjongTab';
import { MeetMatchesTab } from '../components/meet/MeetMatchesTab';
import { MeetRosterTab } from '../components/meet/MeetRosterTab';
import { MeetStandingsTab } from '../components/meet/MeetStandingsTab';
import { useAppData } from '../contexts/AppDataContext';
import { useAuth } from '../contexts/AuthContext';
import { useChatReads } from '../contexts/ChatReadsContext';
import { useToast } from '../contexts/ToastContext';
import { useCurrentTimeMs } from '../hooks/useCurrentTimeMs';
import {
  resolveMahjongTables,
  type MahjongWinEditPayload,
} from '../lib/mahjong';
import {
  recordMahjongEvent,
  replaceMahjongSeatPlayer,
  saveMahjongSeats,
  subscribeMahjongEvents,
  updateMahjongWinEvent,
  voidMahjongEvent,
} from '../lib/mahjongService';
import { computeLeaderboard, getMatchFormat } from '../lib/leaderboard';
import { hasUserJoinedMeet, isMeetPast } from '../lib/meetHistory';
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
  addGuestParticipant,
  addParticipantToMeet,
  deleteMeet,
  joinMeet,
  leaveMeet,
  refreshMeetFromServer,
  removeParticipant,
  splitRoster,
  subscribeMeet,
  toggleParticipantFlag,
  transferMeetHost,
  updateMeetCoHosts,
  updateMeetStatus,
  type ParticipantInput,
} from '../lib/meetService';
import {
  getEffectiveMeetStatus,
  getMeetStartsAtMs,
} from '../lib/meetStatus';
import { exportMeetScorePdfWithAnalytics } from '../lib/pdfExport';
import {
  canDeleteOrAssignCoHosts,
  canEditMahjongWin,
  canManageMeet,
  canStartAndScoreMatch,
  isMeetRosterLocked,
  isSuperAdmin,
} from '../lib/permissions';
import {
  buildPushMeetSnapshot,
  notifyPushEvent,
  resolveNotificationRecipientUids,
} from '../lib/pushService';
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
import { getCourtDisplayLabel } from '../lib/sports';
import {
  MAX_WHATSAPP_URL_TEXT_LENGTH,
  buildWhatsAppShareUrl,
  copyTextToClipboard,
  formatMeetWhatsAppInvite,
  formatMeetWhatsAppResults,
} from '../lib/whatsappExport';
import type {
  CloneMeetTemplate,
  LeaderboardRow,
  MahjongBaoReason,
  MahjongBreakdownItem,
  MahjongEvent,
  MahjongHandComposition,
  MahjongInstantKind,
  MahjongPlayerRef,
  MahjongSeat,
  MahjongSeatIndex,
  MahjongWinMethod,
  MahjongWinSelection,
  MahjongWind,
  Match,
  MatchFormat,
  MatchScore,
  Meet,
  MeetStatus,
  Participant,
} from '../types';

const AddParticipantsModal = lazy(() =>
  import('../components/AddParticipantsModal').then((m) => ({
    default: m.AddParticipantsModal,
  }))
);
const EditMeetModal = lazy(() =>
  import('../components/EditMeetModal').then((m) => ({
    default: m.EditMeetModal,
  }))
);
const MatchGeneratorModal = lazy(() =>
  import('../components/MatchGeneratorModal').then((m) => ({
    default: m.MatchGeneratorModal,
  }))
);
const MeetChatPanel = lazy(() =>
  import('../components/MeetChatPanel').then((m) => ({
    default: m.MeetChatPanel,
  }))
);
const PlayerStatsModal = lazy(() =>
  import('../components/PlayerStatsModal').then((m) => ({
    default: m.PlayerStatsModal,
  }))
);

type DetailTab = 'roster' | 'matches' | 'standings' | 'chat';

export function MeetDetailPage() {
  const { meetId } = useParams<{ meetId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const { user, profile } = useAuth();
  const { users, guests, guestLinks, guestNames, userNames } = useAppData();
  const { isMeetUnread } = useChatReads();

  const [meet, setMeet] = useState<Meet | null>(null);
  const [matches, setMatches] = useState<Match[]>([]);
  const [mahjongEvents, setMahjongEvents] = useState<MahjongEvent[]>([]);
  const [mahjongBusy, setMahjongBusy] = useState(false);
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
  const [busy, setBusy] = useState(false);
  const [flagBusyId, setFlagBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showGenerator, setShowGenerator] = useState(false);
  const [showPlayerPicker, setShowPlayerPicker] = useState(false);
  const [showEditMeet, setShowEditMeet] = useState(false);
  const [showCalendarModal, setShowCalendarModal] = useState(false);
  const [confirmDeleteMeet, setConfirmDeleteMeet] = useState(false);
  const [confirmRemoveTarget, setConfirmRemoveTarget] =
    useState<Participant | null>(null);
  const [transferHostTarget, setTransferHostTarget] =
    useState<Participant | null>(null);
  const [oopBusy, setOopBusy] = useState(false);
  const lastAutoOopSigRef = useRef<string>('');
  const [standingsFormat, setStandingsFormat] = useState<MatchFormat | null>(
    null
  );
  const [selectedStandingsPlayer, setSelectedStandingsPlayer] =
    useState<LeaderboardRow | null>(null);
  const nowMs = useCurrentTimeMs(meet ? [meet] : []);

  const linkedGuestIds = useMemo(() => {
    if (!user?.uid) return new Set<string>();
    return new Set(
      guests.filter((g) => g.linkedUserId === user.uid).map((g) => g.id)
    );
  }, [guests, user?.uid]);

  const myPlayerIds = useMemo(() => {
    const ids = new Set<string>(linkedGuestIds);
    if (user?.uid) ids.add(user.uid);
    return ids;
  }, [linkedGuestIds, user?.uid]);

  const justCreatedHandledRef = useRef(false);
  useEffect(() => {
    const state = location.state as { justCreated?: boolean } | null;
    if (!state?.justCreated || !meet || justCreatedHandledRef.current) return;
    justCreatedHandledRef.current = true;
    toast.success(`Created "${meet.title}"`, {
      actionLabel: 'Add to Calendar',
      durationMs: 6500,
      onAction: () => setShowCalendarModal(true),
    });
    navigate(location.pathname + location.search, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, meet, navigate, toast]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const coHostNames = useMemo(() => {
    if (!meet?.coHostIds || meet.coHostIds.length === 0) return [];
    const participantNameById = new Map(
      (meet.participants ?? []).map((p) => [p.id, p.displayName])
    );
    return meet.coHostIds.map(
      (id) => userNames.get(id) ?? participantNameById.get(id) ?? 'Co-Host'
    );
  }, [meet?.coHostIds, meet?.participants, userNames]);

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
    const unsubMahjong = subscribeMahjongEvents(
      meetId,
      setMahjongEvents,
      (err) => setError(err.message)
    );

    const refreshFromServer = () => {
      if (!navigator.onLine) return;
      void refreshMeetFromServer(meetId)
        .then((fresh) => {
          if (fresh) setMeet(fresh);
        })
        .catch(() => {
          // Keep cached view if server refresh fails
        });
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        refreshFromServer();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', refreshFromServer);

    return () => {
      unsubMeet();
      unsubMatches();
      unsubMahjong();
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', refreshFromServer);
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
        guestNames,
        userNames,
      }),
    [matches, meet?.sport, effectiveStandingsFormat, guestLinks, guestNames, userNames]
  );

  const meetStartsAtMsById = useMemo(
    () => (meet ? new Map([[meet.id, getMeetStartsAtMs(meet)]]) : undefined),
    [meet]
  );

  // Reconcile Auto-OOP on the host/co-host device if a non-host member starts or scores a match
  useEffect(() => {
    if (!meet || !user?.uid || meet.sport === 'mahjong') return;
    if (!canManageMeet(meet, user.uid) || !autoAdjustOop || oopBusy) return;
    if (autoScheduledMatches.length === 0) return;

    const sig = [
      inProgressMatches.map((m) => `${m.id}@${m.court}`).join(','),
      autoScheduledMatches
        .slice(0, Math.max(1, availableCourts.length))
        .map((m) => `${m.id}@${m.court}`)
        .join(','),
    ].join('|');

    if (lastAutoOopSigRef.current === sig) return;

    const action = evaluateOopAfterComplete(
      matches,
      activeCourtsCount,
      buildCourtScheduleContext(meet, activeCourtsCount, Date.now())
    );
    if (action.type === 'noop') return;

    lastAutoOopSigRef.current = sig;
    if (action.type === 'recalculate') {
      void (async () => {
        setOopBusy(true);
        try {
          await runOopRecalculation(matches, {
            noticeText:
              'Auto-adjusted upcoming Order of Play around active courts.',
          });
        } catch {
          // Clear signature on transient failure so reconciliation can retry
          if (lastAutoOopSigRef.current === sig) {
            lastAutoOopSigRef.current = '';
          }
        } finally {
          setOopBusy(false);
        }
      })();
    } else if (action.type === 'reassign_court') {
      void reassignMatchCourt(action.matchId, action.court).catch(() => {
        if (lastAutoOopSigRef.current === sig) {
          lastAutoOopSigRef.current = '';
        }
      });
    }
  }, [
    meet,
    user?.uid,
    matches,
    inProgressMatches,
    autoScheduledMatches,
    availableCourts.length,
    activeCourtsCount,
    autoAdjustOop,
    oopBusy,
  ]);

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
  const isSuperAdminUser = isSuperAdmin(user?.uid);
  const canDeleteMeet = canDeleteOrAssignCoHosts(meet, user?.uid);
  const canStartAndScore = canStartAndScoreMatch(meet, user?.uid);
  const isJoined = joined.some((p) => p.id === user?.uid);
  const waitlistIdx = waitlist.findIndex((p) => p.id === user?.uid);
  const isWaitlisted = waitlistIdx !== -1;
  const isJoinedViaGuest = Boolean(
    user?.uid &&
      !isJoined &&
      !isWaitlisted &&
      hasUserJoinedMeet(meet, user.uid, linkedGuestIds)
  );
  const isRosterLocked = isMeetRosterLocked(meet);
  const canExportPdf = isMeetPast(meet, nowMs);
  const effectiveStatus = getEffectiveMeetStatus(meet, nowMs);
  const hasStartTimePassed = nowMs >= getMeetStartsAtMs(meet);
  const hasUnreadChat = activeTab !== 'chat' && isMeetUnread(meet);

  async function handleJoinOrLeave() {
    if (!user || !profile || !meet || isRosterLocked || isJoinedViaGuest) return;
    setBusy(true);
    setError(null);
    try {
      if (isJoined || isWaitlisted) {
        const { promotedParticipant } = await leaveMeet(meet.id, user.uid);
        const remainingParticipants = (meet.participants ?? []).filter(
          (p) => p.id !== user.uid
        );
        const snapshot = buildPushMeetSnapshot(
          {
            ...meet,
            participants: remainingParticipants,
            participantUids: remainingParticipants.map((p) => p.id),
          },
          guestLinks
        );
        const promotedUid = promotedParticipant
          ? resolveNotificationRecipientUids(
              [promotedParticipant.id],
              guestLinks
            )[0]
          : undefined;
        if (promotedParticipant && promotedUid) {
          void notifyPushEvent({
            type: 'waitlist_promoted',
            meet: snapshot,
            promotedUid,
            promotedName: promotedParticipant.displayName,
          });
        } else {
          void notifyPushEvent({
            type: 'roster_changed',
            meet: snapshot,
            action: 'left',
            playerName: profile.displayName,
            recipientUids: [],
          });
        }
        toast.info(`Left "${meet.title}"`);
      } else {
        const outcome = await joinMeet(meet.id, {
          uid: user.uid,
          displayName: profile.displayName,
        });
        if (outcome === 'joined' || outcome === 'waitlist') {
          const nextParticipants = [
            ...(meet.participants ?? []),
            {
              id: user.uid,
              displayName: profile.displayName,
              isGuestWalkIn: false,
              joinedAt: Date.now(),
            },
          ];
          const snapshot = buildPushMeetSnapshot(
            {
              ...meet,
              participants: nextParticipants,
              participantUids: nextParticipants.map((p) => p.id),
            },
            guestLinks
          );
          const managerUids = resolveNotificationRecipientUids(
            [meet.hostId, ...(meet.coHostIds ?? [])],
            guestLinks,
            user.uid
          );
          void notifyPushEvent({
            type: 'roster_changed',
            meet: snapshot,
            action: outcome,
            playerName: profile.displayName,
            recipientUids: managerUids,
          });
        }
        if (outcome === 'waitlist') {
          toast.info(`Joined waitlist for "${meet.title}"`);
        } else if (outcome === 'joined') {
          toast.success(`Joined "${meet.title}"`, {
            actionLabel: 'Add to Calendar',
            durationMs: 6000,
            onAction: () => setShowCalendarModal(true),
          });
        }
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

  async function handleAddGuest(guestName: string): Promise<boolean> {
    if (!meet || !guestName.trim()) return false;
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
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add guest.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function executeRemovePlayer(participantId: string) {
    if (!meet) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const { promotedParticipant } = await removeParticipant(
        meet.id,
        participantId,
        {
          stripCoHost: canDeleteMeet,
        }
      );

      const remainingParticipants = (meet.participants ?? []).filter(
        (p) => p.id !== participantId
      );
      const snapshot = buildPushMeetSnapshot(
        {
          ...meet,
          participants: remainingParticipants,
          participantUids: remainingParticipants.map((p) => p.id),
        },
        guestLinks
      );
      const promotedUid = promotedParticipant
        ? resolveNotificationRecipientUids(
            [promotedParticipant.id],
            guestLinks
          )[0]
        : undefined;
      if (promotedParticipant && promotedUid) {
        void notifyPushEvent({
          type: 'waitlist_promoted',
          meet: snapshot,
          promotedUid,
          promotedName: promotedParticipant.displayName,
        });
      } else {
        void notifyPushEvent({
          type: 'roster_changed',
          meet: snapshot,
          action: 'left',
          playerName:
            (meet.participants ?? []).find((p) => p.id === participantId)
              ?.displayName ?? 'Player',
          recipientUids: [],
        });
      }

      const wasInScheduled = scheduledMatches.some((m) =>
        getMatchPlayerIds(m).includes(participantId)
      );
      if (wasInScheduled) {
        if (autoAdjustOop && autoScheduledMatches.length > 0) {
          const remainingJoined = splitRoster({
            ...meet,
            participants: (meet.participants ?? []).filter(
              (p) => p.id !== participantId
            ),
          }).joined;
          await runOopRecalculation(matches, {
            playersOverride: remainingJoined,
            noticeText:
              'Removed player and updated upcoming Order of Play for remaining players.',
          });
        } else {
          setNotice(
            'Removed player still appears in scheduled matches — tap Recalc in Matches tab to update OOP.'
          );
        }
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to remove participant.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleRemovePlayer(participantId: string) {
    if (!meet) return;
    const isInActiveOrQueuedMatch = matches.some(
      (m) =>
        (m.status === 'in_progress' || m.status === 'scheduled') &&
        getMatchPlayerIds(m).includes(participantId)
    );
    if (isInActiveOrQueuedMatch) {
      const target = (meet.participants ?? []).find(
        (p) => p.id === participantId
      );
      if (target) {
        setConfirmRemoveTarget(target);
        return;
      }
    }
    await executeRemovePlayer(participantId);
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

  async function handleToggleCoHost(participantId: string) {
    if (!meet || !canDeleteMeet) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const current = meet.coHostIds ?? [];
      const exists = current.includes(participantId);
      const next = exists
        ? current.filter((id) => id !== participantId)
        : [...current, participantId];
      await updateMeetCoHosts(meet.id, next);
      const playerName =
        meet.participants.find((p) => p.id === participantId)?.displayName ??
        'Player';
      setNotice(
        exists
          ? `Removed ${playerName} as Co-Host.`
          : `Assigned ${playerName} as Co-Host.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update co-hosts.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleStatusChange(status: MeetStatus) {
    if (!meet) return;
    setError(null);
    setNotice(null);
    try {
      await updateMeetStatus(meet.id, status);
      void notifyPushEvent({
        type: 'meet_updated',
        notifyParticipants: false,
        meet: buildPushMeetSnapshot({ ...meet, status }, guestLinks),
      });
      const label =
        status === 'completed'
          ? 'Completed'
          : status === 'live'
          ? 'Live'
          : 'Upcoming';
      setNotice(`Meet marked as ${label} and synced to cloud.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  }

  async function handleConfirmDeleteMeet() {
    if (!meet || !canDeleteMeet) return;
    setBusy(true);
    try {
      const recipientUids = resolveNotificationRecipientUids(
        [
          meet.hostId,
          ...(meet.coHostIds ?? []),
          ...(meet.participants ?? []).map((p) => p.id),
        ],
        guestLinks,
        user?.uid
      );
      await deleteMeet(meet.id);
      void notifyPushEvent({
        type: 'meet_cancelled',
        meetId: meet.id,
        title: meet.title,
        recipientUids,
      });
      navigate('/');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete meet.');
      setBusy(false);
      setConfirmDeleteMeet(false);
    }
  }

  async function handleConfirmTransferHost() {
    if (!meet || !canDeleteMeet || !transferHostTarget) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await transferMeetHost(
        meet.id,
        {
          uid: transferHostTarget.id,
          displayName: transferHostTarget.displayName,
        },
        meet.coHostIds ?? []
      );
      setNotice(
        `Transferred primary host role to ${transferHostTarget.displayName}.`
      );
      setTransferHostTarget(null);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to transfer meet host.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function runOopRecalculation(
    snapshotMatches: Match[],
    options?: {
      deferPlayerIds?: ReadonlySet<string>;
      deferMatchSignature?: string;
      playersOverride?: Participant[];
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
      players: options?.playersOverride ?? joined,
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

      const matchSummary = `${match.teamA.playerNames.join(' / ')} vs ${match.teamB.playerNames.join(' / ')}`;
      const matchRecipientUids = resolveNotificationRecipientUids(
        [...match.teamA.playerIds, ...match.teamB.playerIds],
        guestLinks,
        user?.uid
      );
      if (matchRecipientUids.length > 0) {
        void notifyPushEvent({
          type: 'match_started',
          meetId: meet.id,
          meetTitle: meet.title,
          courtLabel,
          matchSummary,
          recipientUids: matchRecipientUids,
        });
      }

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

  async function handleReassignCourt(match: Match, court: number) {
    if (!meet) return;
    if (scheduleHistory.occupiedCourts.has(court)) {
      const courtLabel = getCourtDisplayLabel(
        meet.sport,
        court,
        meet.courtBookings
      );
      setError(`${courtLabel} already has an ongoing match.`);
      return;
    }
    setOopBusy(true);
    setError(null);
    try {
      await reassignMatchCourt(match.id, court);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to switch match court.'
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

    const scoreSummary =
      score.sets.length > 0
        ? score.sets.map((s) => `${s.a}-${s.b}`).join(', ')
        : `${score.teamATotal}-${score.teamBTotal}`;
    const completedSummary = `${match.teamA.playerNames.join(' / ')} vs ${match.teamB.playerNames.join(' / ')}`;
    const completedRecipients = resolveNotificationRecipientUids(
      [...match.teamA.playerIds, ...match.teamB.playerIds],
      guestLinks,
      user.uid
    );
    const nextReady = scheduledMatches.find((m) => m.id !== match.id);
    const nextUpSummary = nextReady
      ? `${nextReady.teamA.playerNames.join(' / ')} vs ${nextReady.teamB.playerNames.join(' / ')}`
      : undefined;
    const nextUpRecipients = nextReady
      ? resolveNotificationRecipientUids(
          [...nextReady.teamA.playerIds, ...nextReady.teamB.playerIds],
          guestLinks,
          user.uid
        )
      : undefined;
    if (
      completedRecipients.length > 0 ||
      (nextUpRecipients && nextUpRecipients.length > 0)
    ) {
      void notifyPushEvent({
        type: 'match_completed',
        meetId: meet.id,
        meetTitle: meet.title,
        matchSummary: completedSummary,
        scoreSummary,
        recipientUids: completedRecipients,
        ...(nextUpSummary && nextUpRecipients && nextUpRecipients.length > 0
          ? {
              nextUpMatchSummary: nextUpSummary,
              nextUpRecipientUids: nextUpRecipients,
            }
          : {}),
      });
    }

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
    try {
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
    } catch {
      setNotice(
        'Score saved, but Auto-OOP could not adjust the queue. Tap Recalc in Matches if needed.'
      );
    }
  }

  async function handleExportPdf() {
    if (!meet || !canExportPdf) return;
    setError(null);
    try {
      const filename = await exportMeetScorePdfWithAnalytics({
        meet,
        matches,
        mahjongEvents,
        guestLinks,
        guestNames,
        userNames,
      });
      setNotice(`Exported score report (${filename}).`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to export PDF report.'
      );
    }
  }

  async function handleCopyWhatsAppInvite() {
    if (!meet) return;
    setError(null);
    try {
      await copyTextToClipboard(formatMeetWhatsAppInvite(meet));
      setNotice('Copied WhatsApp lineup & meet details to clipboard.');
    } catch {
      setError('Unable to copy text to clipboard.');
    }
  }

  async function handleCopyWhatsAppResults() {
    if (!meet) return;
    setError(null);
    try {
      const text = formatMeetWhatsAppResults(meet, matches, {
        guestLinks,
        guestNames,
        userNames,
        standings,
        mahjongEvents,
      });
      await copyTextToClipboard(text);
      setNotice('Copied WhatsApp results & standings to clipboard.');
    } catch {
      setError('Unable to copy text to clipboard.');
    }
  }

  async function handleShareWhatsAppResults() {
    if (!meet) return;
    setError(null);
    try {
      const text = formatMeetWhatsAppResults(meet, matches, {
        guestLinks,
        guestNames,
        userNames,
        standings,
        mahjongEvents,
      });
      if (text.length > MAX_WHATSAPP_URL_TEXT_LENGTH) {
        await copyTextToClipboard(text);
        setNotice(
          'Results text is long for a direct WhatsApp link — copied to clipboard so you can paste into WhatsApp.'
        );
        return;
      }
      window.open(buildWhatsAppShareUrl(text), '_blank', 'noopener,noreferrer');
    } catch {
      setError('Unable to open WhatsApp share.');
    }
  }

  function handleCloneMeet() {
    if (!meet) return;
    const template: CloneMeetTemplate = {
      title: meet.title,
      clubName: meet.clubName,
      sport: meet.sport,
      scoringPresetId: meet.scoringPresetId,
      padelGoldenPoint: meet.padelGoldenPoint,
      padelTiebreak: meet.padelTiebreak,
      padelTargetPoints: meet.padelTargetPoints,
      mahjongConfig: meet.mahjongConfig,
      date: meet.date,
      startHour: meet.startHour,
      durationHours: meet.durationHours,
      maxPlayers: meet.maxPlayers,
      courtBookings: meet.courtBookings,
      participants: (meet.participants ?? []).map((p) => ({
        id: p.id,
        displayName: p.displayName,
        isGuestWalkIn: p.isGuestWalkIn,
      })),
    };
    navigate('/create', { state: { cloneFrom: template } });
  }

  const isMahjongMeet = meet.sport === 'mahjong';
  const mahjongTables = isMahjongMeet
    ? resolveMahjongTables(meet, mahjongEvents)
    : [];
  const activeMahjongEventsCount = mahjongEvents.filter((e) => !e.voided).length;

  async function handleSaveMahjongSeats(
    nextSeats: MahjongSeat[],
    tableId: string
  ) {
    if (!meet) return;
    setMahjongBusy(true);
    setError(null);
    setNotice(null);
    try {
      await saveMahjongSeats(meet, nextSeats, mahjongEvents, tableId);
      const tableLabel =
        mahjongTables.find((t) => t.tableId === tableId)?.label ?? 'Table';
      setNotice(`${tableLabel} seats saved (East, South, West, North).`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save seats.');
      throw err;
    } finally {
      setMahjongBusy(false);
    }
  }

  async function handleReplaceMahjongPlayer(
    seatIndex: MahjongSeatIndex,
    incomingPlayer: MahjongPlayerRef,
    tableId: string
  ) {
    if (!meet || !user || !profile) return;
    setMahjongBusy(true);
    setError(null);
    setNotice(null);
    try {
      const targetTable = mahjongTables.find((t) => t.tableId === tableId);
      const outgoingName =
        targetTable?.seats?.find((s) => s.seatIndex === seatIndex)?.displayName ??
        `Seat ${seatIndex + 1}`;
      await replaceMahjongSeatPlayer(meet, mahjongEvents, {
        tableId,
        seatIndex,
        incomingPlayer,
        actorUid: user.uid,
        actorName: profile.displayName,
      });
      setNotice(
        `Replaced ${outgoingName} with ${incomingPlayer.displayName} in ${
          mahjongTables.length > 1 && targetTable
            ? `${targetTable.label} · `
            : ''
        }Seat ${seatIndex + 1}.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to replace player.'
      );
      throw err;
    } finally {
      setMahjongBusy(false);
    }
  }

  async function handleRecordMahjongWin(payload: {
    tableId: string;
    winnerSeat: MahjongSeatIndex;
    winMethod: MahjongWinMethod;
    shooterSeat: MahjongSeatIndex | null;
    baoSeat: MahjongSeatIndex | null;
    baoReason: MahjongBaoReason | null;
    selection: MahjongWinSelection;
    composition: MahjongHandComposition | null;
    breakdown: MahjongBreakdownItem[];
    primaryHandName: string;
    calculatedScore: number;
    effectiveScore: number;
    overrideScore: number | null;
    overrideNote: string | null;
    basePoints: number;
    deltas: [number, number, number, number];
    roundNumber: number;
    tableWind: MahjongWind;
    dealerSeat: MahjongSeatIndex;
  }) {
    if (!meet || !user || !profile) return;
    setMahjongBusy(true);
    setError(null);
    setNotice(null);
    try {
      await recordMahjongEvent(
        meet,
        mahjongEvents,
        {
          type: 'win',
          deltas: payload.deltas,
          roundNumber: payload.roundNumber,
          tableWind: payload.tableWind,
          dealerSeat: payload.dealerSeat,
          createdBy: user.uid,
          createdByName: profile.displayName,
          winnerSeat: payload.winnerSeat,
          winMethod: payload.winMethod,
          shooterSeat: payload.shooterSeat,
          baoSeat: payload.baoSeat,
          baoReason: payload.baoReason,
          selection: payload.selection,
          composition: payload.composition,
          breakdown: payload.breakdown,
          primaryHandName: payload.primaryHandName,
          calculatedScore: payload.calculatedScore,
          effectiveScore: payload.effectiveScore,
          overrideScore: payload.overrideScore,
          overrideNote: payload.overrideNote,
          basePoints: payload.basePoints,
        },
        payload.tableId
      );
      const tableLabel =
        mahjongTables.length > 1
          ? `${
              mahjongTables.find((t) => t.tableId === payload.tableId)?.label ??
              'Table'
            } · `
          : '';
      setNotice(`Recorded ${tableLabel}Round ${payload.roundNumber} win.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record win.');
      throw err;
    } finally {
      setMahjongBusy(false);
    }
  }

  async function handleEditMahjongWin(
    eventId: string,
    payload: MahjongWinEditPayload
  ) {
    if (!meet || !user || !profile) return;
    setMahjongBusy(true);
    setError(null);
    setNotice(null);
    try {
      const target = mahjongEvents.find((e) => e.id === eventId);
      await updateMahjongWinEvent(meet, mahjongEvents, eventId, {
        ...payload,
        editedBy: user.uid,
        editedByName: profile.displayName,
      });
      const tableLabel =
        mahjongTables.length > 1 && target?.tableId
          ? `${
              mahjongTables.find((t) => t.tableId === target.tableId)?.label ??
              'Table'
            } · `
          : '';
      const roundLabel = target ? `Round ${target.roundNumber} ` : '';
      setNotice(
        `Updated ${tableLabel}${roundLabel}win and recalculated scores.`
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to update winning hand.'
      );
      throw err;
    } finally {
      setMahjongBusy(false);
    }
  }

  async function handleRecordMahjongInstant(payload: {
    tableId: string;
    instantKind: MahjongInstantKind;
    receiverSeat: MahjongSeatIndex;
    payerSeat: MahjongSeatIndex | null;
    fromDeal: boolean;
    unitAmount: number;
    deltas: [number, number, number, number];
    roundNumber: number;
    tableWind: MahjongWind;
    dealerSeat: MahjongSeatIndex;
  }) {
    if (!meet || !user || !profile) return;
    setMahjongBusy(true);
    setError(null);
    setNotice(null);
    try {
      await recordMahjongEvent(
        meet,
        mahjongEvents,
        {
          type: 'instant',
          deltas: payload.deltas,
          roundNumber: payload.roundNumber,
          tableWind: payload.tableWind,
          dealerSeat: payload.dealerSeat,
          createdBy: user.uid,
          createdByName: profile.displayName,
          instantKind: payload.instantKind,
          receiverSeat: payload.receiverSeat,
          payerSeat: payload.payerSeat,
          fromDeal: payload.fromDeal,
          unitAmount: payload.unitAmount,
        },
        payload.tableId
      );
      setNotice('Recorded instant payout.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record payout.');
      throw err;
    } finally {
      setMahjongBusy(false);
    }
  }

  async function handleRecordMahjongDraw(payload: {
    tableId: string;
    roundNumber: number;
    tableWind: MahjongWind;
    dealerSeat: MahjongSeatIndex;
  }) {
    if (!meet || !user || !profile) return;
    setMahjongBusy(true);
    setError(null);
    setNotice(null);
    try {
      await recordMahjongEvent(
        meet,
        mahjongEvents,
        {
          type: 'draw',
          deltas: [0, 0, 0, 0],
          roundNumber: payload.roundNumber,
          tableWind: payload.tableWind,
          dealerSeat: payload.dealerSeat,
          createdBy: user.uid,
          createdByName: profile.displayName,
          note: 'Draw round',
        },
        payload.tableId
      );
      const tableLabel =
        mahjongTables.length > 1
          ? `${
              mahjongTables.find((t) => t.tableId === payload.tableId)?.label ??
              'Table'
            } · `
          : '';
      setNotice(`Recorded ${tableLabel}Round ${payload.roundNumber} draw.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record draw.');
    } finally {
      setMahjongBusy(false);
    }
  }

  async function handleVoidMahjongEvent(eventId: string) {
    if (!meet || !user) return;
    setMahjongBusy(true);
    setError(null);
    setNotice(null);
    try {
      await voidMahjongEvent(meet, mahjongEvents, eventId, user.uid);
      setNotice('Entry voided and scores recalculated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to void entry.');
    } finally {
      setMahjongBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg space-y-4 px-4 pb-24 pt-4">
      <MeetHeaderCard
        meet={meet}
        joined={joined}
        waitlist={waitlist}
        isJoined={isJoined}
        isJoinedViaGuest={isJoinedViaGuest}
        isWaitlisted={isWaitlisted}
        waitlistIdx={waitlistIdx}
        coHostNames={coHostNames}
        isHost={isHost}
        canDeleteMeet={canDeleteMeet}
        isRosterLocked={isRosterLocked}
        canExportPdf={canExportPdf}
        effectiveStatus={effectiveStatus}
        hasStartTimePassed={hasStartTimePassed}
        hasCompletedMatches={
          isMahjongMeet
            ? activeMahjongEventsCount > 0
            : completedMatches.length > 0
        }
        busy={busy}
        onStatusChange={handleStatusChange}
        onOpenEdit={() => {
          setNotice(null);
          setError(null);
          setShowEditMeet(true);
        }}
        onDeleteMeet={() => setConfirmDeleteMeet(true)}
        onJoinOrLeave={handleJoinOrLeave}
        onExportPdf={handleExportPdf}
        onCopyWhatsAppInvite={handleCopyWhatsAppInvite}
        onCopyWhatsAppResults={handleCopyWhatsAppResults}
        onShareWhatsAppResults={handleShareWhatsAppResults}
        onCloneMeet={handleCloneMeet}
      />

      {notice && (
        <div className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-300">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Dismiss notice"
            className="shrink-0 text-emerald-600 hover:text-emerald-900 dark:text-emerald-400 dark:hover:text-emerald-200"
          >
            <X className="h-3.5 w-3.5" />
          </button>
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
            {
              id: 'matches',
              label: isMahjongMeet
                ? mahjongTables.length > 1
                  ? `Tables (${mahjongTables.length})`
                  : `Table${
                      meet.mahjongSummary?.totalHands
                        ? ` (${meet.mahjongSummary.totalHands})`
                        : ''
                    }`
                : `Matches (${matches.length})`,
            },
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

      {activeTab === 'roster' && (
        <MeetRosterTab
          meet={meet}
          joined={joined}
          waitlist={waitlist}
          joinedIdSet={joinedIdSet}
          waitlistIdSet={waitlistIdSet}
          users={users}
          currentUserId={user?.uid}
          isHost={isHost}
          canAssignCoHosts={canDeleteMeet}
          busy={busy}
          flagBusyId={flagBusyId}
          onQuickAddRegistered={handleQuickAddRegistered}
          onOpenPlayerPicker={() => {
            setNotice(null);
            setError(null);
            setShowPlayerPicker(true);
          }}
          onAddGuest={handleAddGuest}
          onRemovePlayer={handleRemovePlayer}
          onToggleFlag={handleToggleFlag}
          onToggleCoHost={handleToggleCoHost}
          onTransferHost={(p) => setTransferHostTarget(p)}
        />
      )}

      {activeTab === 'matches' &&
        (isMahjongMeet ? (
          <MeetMahjongTab
            meet={meet}
            joined={joined}
            allParticipants={meet.participants ?? []}
            waitlistIdSet={waitlistIdSet}
            events={mahjongEvents}
            currentUserId={user?.uid}
            isHost={isHost}
            canScore={canStartAndScore}
            canEditWin={canEditMahjongWin(meet, user?.uid)}
            isCompleted={isRosterLocked}
            busy={mahjongBusy}
            onSaveSeats={handleSaveMahjongSeats}
            onReplacePlayer={handleReplaceMahjongPlayer}
            onRecordWin={handleRecordMahjongWin}
            onEditWin={handleEditMahjongWin}
            onRecordInstant={handleRecordMahjongInstant}
            onRecordDraw={handleRecordMahjongDraw}
            onVoidEvent={handleVoidMahjongEvent}
            onGoToRoster={() => selectTab('roster')}
            onManageTables={() => {
              setNotice(null);
              setError(null);
              setShowEditMeet(true);
            }}
          />
        ) : (
          <MeetMatchesTab
            meet={meet}
            joined={joined}
            matches={matches}
            scheduledMatches={scheduledMatches}
            inProgressMatches={inProgressMatches}
            completedMatches={completedMatches}
            matchesByRound={matchesByRound}
            autoScheduledMatches={autoScheduledMatches}
            scheduledIndexMap={scheduledIndexMap}
            activeCourtsCount={activeCourtsCount}
            autoAdjustOop={autoAdjustOop}
            courtAvailabilities={courtAvailabilities}
            availableCourts={availableCourts}
            scheduleHistory={scheduleHistory}
            nextReadyMatch={nextReadyMatch}
            isHost={isHost}
            isSuperAdmin={isSuperAdminUser}
            canStartAndScore={canStartAndScore}
            currentUserId={user?.uid ?? ''}
            myPlayerIds={myPlayerIds}
            oopBusy={oopBusy}
            nowMs={nowMs}
            onOpenGenerator={() => setShowGenerator(true)}
            onToggleAutoOop={handleToggleAutoOop}
            onManualRecalculateOop={handleManualRecalculateOop}
            onStartMatch={handleStartMatch}
            onReassignCourt={handleReassignCourt}
            onReturnToQueue={handleReturnToQueue}
            onSkipMatch={handleSkipMatch}
            onMoveScheduledMatch={handleMoveScheduledMatch}
            onCompleteMatch={handleCompleteMatch}
          />
        ))}

      {activeTab === 'standings' &&
        (isMahjongMeet ? (
          <MeetMahjongStandingsTab meet={meet} events={mahjongEvents} />
        ) : (
          <MeetStandingsTab
            standings={standings}
            effectiveStandingsFormat={effectiveStandingsFormat}
            singlesCompletedCount={singlesCompletedCount}
            doublesCompletedCount={doublesCompletedCount}
            onSelectFormat={setStandingsFormat}
            onSelectPlayer={(row) => setSelectedStandingsPlayer(row)}
          />
        ))}

      {activeTab === 'chat' && user && profile && (
        <Suspense
          fallback={
            <div className="h-64 animate-pulse rounded-2xl bg-white dark:bg-slate-900" />
          }
        >
          <MeetChatPanel
            meet={meet}
            currentUser={{ uid: user.uid, displayName: profile.displayName }}
            isHost={isHost}
          />
        </Suspense>
      )}

      {showGenerator && (
        <Suspense fallback={null}>
          <MatchGeneratorModal
            meet={meet}
            joinedPlayers={joined}
            matches={matches}
            onClose={() => setShowGenerator(false)}
          />
        </Suspense>
      )}

      {showPlayerPicker && user && (
        <Suspense fallback={null}>
          <AddParticipantsModal
            meet={meet}
            currentUserId={user.uid}
            onClose={() => setShowPlayerPicker(false)}
          />
        </Suspense>
      )}

      {selectedStandingsPlayer && (
        <Suspense fallback={null}>
          <PlayerStatsModal
            row={selectedStandingsPlayer}
            matches={matches}
            sportFilter={meet.sport}
            formatFilter={effectiveStandingsFormat}
            meetStartsAtMsById={meetStartsAtMsById}
            guestLinks={guestLinks}
            guestNames={guestNames}
            userNames={userNames}
            onClose={() => setSelectedStandingsPlayer(null)}
          />
        </Suspense>
      )}

      {showEditMeet && (
        <Suspense fallback={null}>
          <EditMeetModal
            meet={meet}
            matchCount={
              isMahjongMeet ? activeMahjongEventsCount : matches.length
            }
            scheduledMatchCount={scheduledMatchCount}
            registeredUsers={users}
            onClose={() => setShowEditMeet(false)}
            onSaved={(msg) => setNotice(msg)}
          />
        </Suspense>
      )}

      {showCalendarModal && (
        <AddToCalendarModal
          meet={meet}
          onClose={() => setShowCalendarModal(false)}
        />
      )}

      <ConfirmModal
        open={confirmDeleteMeet}
        title="Delete Meet?"
        message={`Delete "${meet.title}" and all its matches and chat messages? This cannot be undone.`}
        confirmLabel="Delete Meet"
        busy={busy}
        onCancel={() => setConfirmDeleteMeet(false)}
        onConfirm={handleConfirmDeleteMeet}
      />

      <ConfirmModal
        open={Boolean(confirmRemoveTarget)}
        title="Remove Active Player?"
        message={
          confirmRemoveTarget
            ? `${confirmRemoveTarget.displayName} is still in scheduled or live matches. Removing them will update the roster${
                autoAdjustOop && autoScheduledMatches.length > 0
                  ? ' and recalculate upcoming Order of Play'
                  : ''
              }.`
            : ''
        }
        confirmLabel="Remove Player"
        busy={busy}
        onCancel={() => setConfirmRemoveTarget(null)}
        onConfirm={async () => {
          if (!confirmRemoveTarget) return;
          const targetId = confirmRemoveTarget.id;
          setConfirmRemoveTarget(null);
          await executeRemovePlayer(targetId);
        }}
      />

      <ConfirmModal
        open={Boolean(transferHostTarget)}
        title="Transfer Primary Host?"
        message={
          transferHostTarget
            ? `Transfer primary host ownership of "${meet.title}" to ${transferHostTarget.displayName}? Only the primary host can delete this meet or manage co-hosts.`
            : ''
        }
        confirmLabel="Transfer Host"
        tone="primary"
        busy={busy}
        onCancel={() => setTransferHostTarget(null)}
        onConfirm={handleConfirmTransferHost}
      />
    </div>
  );
}
