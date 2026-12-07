import type { Participant } from '../types';

export interface PresetParticipantFlag {
  id: string;
  label: string;
  badgeClass: string;
  activeButtonClass: string;
}

export const PAID_FLAG_ID = 'paid';

export const PRESET_PARTICIPANT_FLAGS: PresetParticipantFlag[] = [
  {
    id: 'paid',
    label: 'PAID',
    badgeClass:
      'border-emerald-300 bg-emerald-100 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
    activeButtonClass: 'border-emerald-500 bg-emerald-600 text-white',
  },
  {
    id: 'confirmed',
    label: 'Confirmed',
    badgeClass:
      'border-sky-300 bg-sky-100 text-sky-800 dark:border-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
    activeButtonClass: 'border-sky-600 bg-sky-600 text-white',
  },
  {
    id: 'late',
    label: 'Late',
    badgeClass:
      'border-amber-300 bg-amber-100 text-amber-800 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
    activeButtonClass: 'border-amber-500 bg-amber-500 text-white',
  },
  {
    id: 'balls',
    label: 'Balls',
    badgeClass:
      'border-violet-300 bg-violet-100 text-violet-800 dark:border-violet-800 dark:bg-violet-950/70 dark:text-violet-300',
    activeButtonClass: 'border-violet-600 bg-violet-600 text-white',
  },
];

const PRESET_BY_KEY = new Map(
  PRESET_PARTICIPANT_FLAGS.map((preset) => [preset.id.toLowerCase(), preset])
);

export const MAX_CUSTOM_FLAG_LENGTH = 20;

export function normalizeFlag(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ').slice(0, MAX_CUSTOM_FLAG_LENGTH);
  if (!cleaned) return '';
  const preset = PRESET_BY_KEY.get(cleaned.toLowerCase());
  return preset ? preset.id : cleaned;
}

export function hasParticipantFlag(
  participant: Pick<Participant, 'flags'>,
  flag: string
): boolean {
  const target = normalizeFlag(flag).toLowerCase();
  if (!target) return false;
  return (participant.flags ?? []).some(
    (item) => normalizeFlag(item).toLowerCase() === target
  );
}

export function toggleFlagInList(
  flags: string[] | undefined,
  rawFlag: string
): string[] {
  const normalized = normalizeFlag(rawFlag);
  if (!normalized) return [...(flags ?? [])];

  const targetKey = normalized.toLowerCase();
  const current = (flags ?? [])
    .map((item) => normalizeFlag(item))
    .filter(Boolean);

  const exists = current.some((item) => item.toLowerCase() === targetKey);
  if (exists) {
    return current.filter((item) => item.toLowerCase() !== targetKey);
  }
  return [...current, normalized];
}

export function countPaidParticipants(
  participants: Pick<Participant, 'flags'>[]
): number {
  return participants.filter((p) => hasParticipantFlag(p, PAID_FLAG_ID)).length;
}

export function getFlagDisplay(flag: string): {
  id: string;
  label: string;
  badgeClass: string;
  isPreset: boolean;
} {
  const normalized = normalizeFlag(flag);
  const preset = PRESET_BY_KEY.get(normalized.toLowerCase());
  if (preset) {
    return {
      id: preset.id,
      label: preset.label,
      badgeClass: preset.badgeClass,
      isPreset: true,
    };
  }
  return {
    id: normalized,
    label: normalized,
    badgeClass:
      'border-teal-200 bg-teal-50 text-teal-800 dark:border-teal-800 dark:bg-teal-950/70 dark:text-teal-300',
    isPreset: false,
  };
}
