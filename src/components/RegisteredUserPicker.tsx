import { useId, useMemo, useState } from 'react';
import { Check, ChevronDown, Search, UserCheck, UserPlus, X } from 'lucide-react';
import type { ParticipantInput } from '../lib/meetService';
import type { UserProfile } from '../types';

function getInitials(name: string): string {
  return (name || 'P')
    .split(' ')
    .filter(Boolean)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

interface SelectModeProps {
  mode: 'select';
  users: UserProfile[];
  excludeIds?: ReadonlySet<string>;
  selected: ParticipantInput[];
  onChange: (next: ParticipantInput[]) => void;
  maxPlayers?: number;
  baseParticipantCount?: number;
  title?: string;
  subtitle?: string;
}

interface QuickAddModeProps {
  mode: 'quick-add';
  users: UserProfile[];
  existingJoinedIds: ReadonlySet<string>;
  existingWaitlistIds: ReadonlySet<string>;
  onQuickAdd: (participant: ParticipantInput) => Promise<void>;
  busy?: boolean;
  collapsible?: boolean;
  defaultExpanded?: boolean;
}

type RegisteredUserPickerProps = SelectModeProps | QuickAddModeProps;

export function RegisteredUserPicker(props: RegisteredUserPickerProps) {
  const [search, setSearch] = useState('');
  const [addingId, setAddingId] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(
    props.mode === 'quick-add' ? (props.defaultExpanded ?? false) : true
  );
  const contentId = useId();

  const registeredUsers = useMemo(
    () => props.users.filter((u) => !u.isAnonymous && Boolean(u.uid)),
    [props.users]
  );

  if (props.mode === 'quick-add') {
    const isCollapsible = props.collapsible ?? true;
    const isExpanded = !isCollapsible || expanded;
    const term = search.trim().toLowerCase();
    const unassignedUsers = registeredUsers.filter(
      (u) => !props.existingJoinedIds.has(u.uid) && !props.existingWaitlistIds.has(u.uid)
    );
    const availableUsers = term
      ? unassignedUsers.filter((u) => {
          const hay = `${u.displayName} ${u.email ?? ''}`.toLowerCase();
          return hay.includes(term);
        })
      : unassignedUsers;

    const visibleUsers = term ? availableUsers.slice(0, 8) : availableUsers.slice(0, 5);
    const countLabel = isExpanded ? availableUsers.length : unassignedUsers.length;

    return (
      <div className="space-y-2">
        {isCollapsible ? (
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={isExpanded}
            aria-controls={contentId}
            className="-mx-1.5 -my-1 flex min-h-[36px] w-[calc(100%+0.75rem)] items-center justify-between gap-2 rounded-xl px-1.5 py-1 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
          >
            <span className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">Quick-Add Registered Players</span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5 text-[10px] font-semibold text-slate-400 dark:text-slate-500">
              <span>{countLabel} available</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform duration-200 dark:text-slate-500 ${
                  isExpanded ? 'rotate-180' : ''
                }`}
              />
            </span>
          </button>
        ) : (
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200">
              <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              Quick-Add Registered Players
            </div>
            <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500">
              {countLabel} available
            </span>
          </div>
        )}

        {isExpanded && (
          <div id={contentId} className="space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search registered player to add immediately..."
                className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
              />
            </div>

            {registeredUsers.length === 0 ? (
              <p className="text-[11px] text-slate-400 dark:text-slate-500">
                No registered users found yet.
              </p>
            ) : availableUsers.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {term
                  ? 'No matching registered player outside this meet.'
                  : 'All registered players are already in this meet.'}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {visibleUsers.map((u) => {
                  const isAdding = addingId === u.uid;
                  return (
                    <li
                      key={u.uid}
                      className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-2.5 py-2 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[10px] font-extrabold text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700">
                          {getInitials(u.displayName)}
                        </span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                            {u.displayName}
                          </div>
                          {u.email && (
                            <div className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                              {u.email}
                            </div>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={Boolean(props.busy) || isAdding}
                        onClick={async () => {
                          setAddingId(u.uid);
                          try {
                            await props.onQuickAdd({
                              id: u.uid,
                              displayName: u.displayName,
                              isGuestWalkIn: false,
                            });
                          } finally {
                            setAddingId(null);
                          }
                        }}
                        className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-2.5 text-[11px] font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <UserPlus className="h-3 w-3" />
                        {isAdding ? 'Adding...' : 'Add'}
                      </button>
                    </li>
                  );
                })}
                {availableUsers.length > visibleUsers.length && (
                  <li className="text-center text-[10px] font-medium text-slate-400 dark:text-slate-500">
                    +{availableUsers.length - visibleUsers.length} more — search above or browse full player list
                  </li>
                )}
              </ul>
            )}
          </div>
        )}
      </div>
    );
  }

  // Select mode (CreateMeetPage / EditMeetModal)
  const {
    selected,
    onChange,
    excludeIds,
    maxPlayers,
    baseParticipantCount,
    title,
    subtitle,
  } = props;
  const selectedIds = new Set(selected.map((p) => p.id));
  const term = search.trim().toLowerCase();

  const selectableUsers = registeredUsers.filter((u) => {
    if (excludeIds?.has(u.uid)) return false;
    if (!term) return true;
    const hay = `${u.displayName} ${u.email ?? ''}`.toLowerCase();
    return hay.includes(term);
  });

  const totalAfterAdd = (baseParticipantCount ?? 0) + selected.length;
  const waitlistOverflow =
    maxPlayers !== undefined ? Math.max(0, totalAfterAdd - maxPlayers) : 0;

  function toggleUser(u: UserProfile) {
    if (selectedIds.has(u.uid)) {
      onChange(selected.filter((p) => p.id !== u.uid));
    } else {
      onChange([
        ...selected,
        {
          id: u.uid,
          displayName: u.displayName,
          isGuestWalkIn: false,
        },
      ]);
    }
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            <UserCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {title ?? 'Pre-Add Registered Players'}
          </div>
          {subtitle && (
            <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{subtitle}</p>
          )}
        </div>
        {selected.length > 0 && (
          <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
            +{selected.length} selected
          </span>
        )}
      </div>

      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() =>
                onChange(selected.filter((p) => p.id !== item.id))
              }
              className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900 hover:bg-emerald-200 dark:bg-emerald-950/70 dark:text-emerald-300 dark:hover:bg-emerald-900/70"
            >
              <span>{item.displayName}</span>
              <X className="h-3 w-3" />
            </button>
          ))}
        </div>
      )}

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search registered players..."
          className="h-10 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:bg-white focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:placeholder:text-slate-500 dark:focus:bg-slate-900"
        />
      </div>

      {selectableUsers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-slate-200 px-3 py-3 text-center text-[11px] text-slate-500 dark:border-slate-700 dark:text-slate-400">
          {term
            ? 'No matching registered players.'
            : 'No additional registered players available to add.'}
        </p>
      ) : (
        <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-0.5">
          {selectableUsers.map((u) => {
            const active = selectedIds.has(u.uid);
            return (
              <li key={u.uid}>
                <button
                  type="button"
                  onClick={() => toggleUser(u)}
                  className={`flex w-full items-center justify-between gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                    active
                      ? 'border-emerald-500 bg-emerald-50/70 dark:border-emerald-500 dark:bg-emerald-950/50'
                      : 'border-slate-200 bg-white hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/70 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-[10px] font-extrabold text-emerald-400 dark:bg-slate-800 dark:ring-1 dark:ring-slate-700">
                      {getInitials(u.displayName)}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-slate-900 dark:text-slate-100">
                        {u.displayName}
                      </div>
                      {u.email && (
                        <div className="truncate text-[10px] text-slate-400 dark:text-slate-500">
                          {u.email}
                        </div>
                      )}
                    </div>
                  </div>
                  <span
                    className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition ${
                      active
                        ? 'border-emerald-600 bg-emerald-600 text-white'
                        : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                    }`}
                  >
                    {active && <Check className="h-3 w-3" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {waitlistOverflow > 0 && (
        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
          {waitlistOverflow} player(s) exceed current max capacity ({maxPlayers}) and will be placed on the waitlist.
        </p>
      )}
    </div>
  );
}
