import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  applyMahjongWinEditToEvents,
  computeMahjongMultiTableMeetSummary,
  computeMahjongTableState,
  computeSeatsAfterVoidingEvent,
  filterMahjongEventsForTable,
  getMahjongEventTableId,
  getOtherTablesSeatedPlayerMap,
  isMahjongSeatReplaceEvent,
  isZeroSumDeltas,
  normalizeMahjongSeats,
  resolveMahjongTables,
  resolveMeetMahjongConfig,
  sortEventsChronologically,
  type MahjongWinEditPayload,
  type ResolvedMahjongTable,
} from './mahjong';
import type {
  MahjongConfig,
  MahjongEvent,
  MahjongMeetSummary,
  MahjongPlayerRef,
  MahjongSeat,
  MahjongSeatIndex,
  MahjongTableRecord,
  Meet,
} from '../types';

function buildPersistedMahjongTablesMap(
  tables: readonly ResolvedMahjongTable[],
  perTableSummaries: ReadonlyMap<string, MahjongMeetSummary>,
  existingStored: Record<string, MahjongTableRecord> | undefined,
  now: number,
  touchedTableId?: string
): Record<string, MahjongTableRecord> {
  const map: Record<string, MahjongTableRecord> = {};
  for (const t of tables) {
    const existingRec = existingStored?.[t.tableId];
    const summary =
      perTableSummaries.get(t.tableId) ?? existingRec?.summary ?? null;
    if (t.seats && t.seats.length === 4) {
      map[t.tableId] = {
        tableId: t.tableId,
        label: t.label,
        seats: normalizeMahjongSeats(t.seats),
        summary,
        updatedAt:
          t.tableId === touchedTableId ? now : (existingRec?.updatedAt ?? now),
      };
    } else if (existingRec && existingRec.seats?.length === 4) {
      map[t.tableId] = existingRec;
    }
  }
  return map;
}

export function subscribeMahjongEvents(
  meetId: string,
  onData: (events: MahjongEvent[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !meetId) {
    onData([]);
    return () => {};
  }

  return onSnapshot(
    collection(db, 'meets', meetId, 'mahjongEvents'),
    (snap) => {
      const list: MahjongEvent[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<MahjongEvent, 'id'>),
        id: d.id,
      }));
      onData(sortEventsChronologically(list));
    },
    (err) => onError?.(err)
  );
}

export async function getMahjongEvents(meetId: string): Promise<MahjongEvent[]> {
  if (!db || !meetId) return [];
  const snap = await getDocs(collection(db, 'meets', meetId, 'mahjongEvents'));
  const list: MahjongEvent[] = snap.docs.map((d) => ({
    ...(d.data() as Omit<MahjongEvent, 'id'>),
    id: d.id,
  }));
  return sortEventsChronologically(list);
}

export async function saveMahjongSeats(
  meet: Meet,
  seats: MahjongSeat[],
  existingEvents: readonly MahjongEvent[],
  tableId?: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  if (seats.length !== 4) {
    throw new Error('Exactly 4 players must be seated (East, South, West, North).');
  }
  const uniqueIds = new Set(seats.map((s) => s.playerId));
  if (uniqueIds.size !== 4) {
    throw new Error('Each seat must be assigned to a different player.');
  }

  const tables = resolveMahjongTables(meet, existingEvents);
  const targetTable = tableId
    ? tables.find((t) => t.tableId === tableId)
    : tables[0];
  if (!targetTable) {
    throw new Error('Selected Mahjong table was not found.');
  }

  const orderedSeats: MahjongSeat[] = ([0, 1, 2, 3] as const).map((idx) => {
    const found = seats.find((s) => s.seatIndex === idx);
    if (!found) {
      throw new Error(`Seat ${idx + 1} is missing.`);
    }
    return {
      seatIndex: idx,
      playerId: found.playerId,
      displayName: found.displayName,
      isGuestWalkIn: Boolean(found.isGuestWalkIn),
    };
  });

  const busyOnOtherTables = getOtherTablesSeatedPlayerMap(
    tables,
    targetTable.tableId
  );
  for (const s of orderedSeats) {
    const otherLabel = busyOnOtherTables.get(s.playerId);
    if (otherLabel) {
      throw new Error(
        `${s.displayName} is already seated at ${otherLabel}. Replace them there first.`
      );
    }
  }

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const now = Date.now();
  const updatedTables = tables.map((t) =>
    t.tableId === targetTable.tableId ? { ...t, seats: orderedSeats } : t
  );
  const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
    updatedTables,
    existingEvents,
    config,
    now
  );
  const mahjongTables = buildPersistedMahjongTablesMap(
    updatedTables,
    perTableSummaries,
    meet.mahjongTables,
    now,
    targetTable.tableId
  );

  const meetUpdates: Record<string, unknown> = {
    mahjongTables,
    mahjongSummary: meetSummary,
    updatedAt: now,
  };
  if (updatedTables[0]?.seats && updatedTables[0].seats.length === 4) {
    meetUpdates.mahjongSeats = updatedTables[0].seats;
  }

  await updateDoc(doc(db, 'meets', meet.id), meetUpdates);
}

export type NewMahjongEventInput = Omit<
  MahjongEvent,
  'id' | 'meetId' | 'seq' | 'voided' | 'createdAt'
>;

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) out[k] = v;
  }
  return out as T;
}

export async function recordMahjongEvent(
  meet: Meet,
  existingEvents: readonly MahjongEvent[],
  input: NewMahjongEventInput,
  tableId?: string
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');
  const tables = resolveMahjongTables(meet, existingEvents);
  const resolvedId = tableId ?? input.tableId;
  const targetTable = resolvedId
    ? tables.find((t) => t.tableId === resolvedId)
    : tables[0];
  if (!targetTable || !targetTable.seats || targetTable.seats.length !== 4) {
    throw new Error('Assign 4 seated players before recording rounds.');
  }
  if (!isZeroSumDeltas(input.deltas)) {
    throw new Error('Transaction deltas must be 4 integers summing to 0.');
  }

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const now = Date.now();
  const nextSeq =
    existingEvents.reduce((max, ev) => Math.max(max, ev.seq || 0), 0) + 1;

  const eventRef = doc(collection(db, 'meets', meet.id, 'mahjongEvents'));
  const eventDoc: Omit<MahjongEvent, 'id'> = stripUndefined({
    ...input,
    meetId: meet.id,
    tableId: targetTable.tableId,
    seq: nextSeq,
    voided: false,
    createdAt: now,
  });

  const fullEvents: MahjongEvent[] = [
    ...existingEvents,
    { ...eventDoc, id: eventRef.id },
  ];
  const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
    tables,
    fullEvents,
    config,
    now
  );
  const mahjongTables = buildPersistedMahjongTablesMap(
    tables,
    perTableSummaries,
    meet.mahjongTables,
    now,
    targetTable.tableId
  );

  const batch = writeBatch(db);
  batch.set(eventRef, eventDoc);
  batch.update(doc(db, 'meets', meet.id), {
    mahjongTables,
    mahjongSummary: meetSummary,
    updatedAt: now,
  });
  await batch.commit();

  return eventRef.id;
}

export async function replaceMahjongSeatPlayer(
  meet: Meet,
  existingEvents: readonly MahjongEvent[],
  params: {
    tableId?: string;
    seatIndex: MahjongSeatIndex;
    incomingPlayer: MahjongPlayerRef;
    actorUid: string;
    actorName: string;
    note?: string | null;
  }
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');
  const tables = resolveMahjongTables(meet, existingEvents);
  const targetTable = params.tableId
    ? tables.find((t) => t.tableId === params.tableId)
    : tables[0];
  if (!targetTable || !targetTable.seats || targetTable.seats.length !== 4) {
    throw new Error('Assign 4 seated players before replacing a player.');
  }

  const orderedSeats = normalizeMahjongSeats(targetTable.seats);
  const outgoingSeat = orderedSeats[params.seatIndex];
  if (!outgoingSeat) {
    throw new Error('Selected seat was not found.');
  }

  if (outgoingSeat.playerId === params.incomingPlayer.playerId) {
    throw new Error('Select a different player to replace this seat.');
  }

  const alreadySeatedHere = orderedSeats.some(
    (s) => s.playerId === params.incomingPlayer.playerId
  );
  if (alreadySeatedHere) {
    throw new Error(
      `${params.incomingPlayer.displayName} is already seated at ${targetTable.label}.`
    );
  }

  const busyOnOtherTables = getOtherTablesSeatedPlayerMap(
    tables,
    targetTable.tableId
  );
  const otherLabel = busyOnOtherTables.get(params.incomingPlayer.playerId);
  if (otherLabel) {
    throw new Error(
      `${params.incomingPlayer.displayName} is already seated at ${otherLabel}. Replace them there first.`
    );
  }

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const tableEvents = filterMahjongEventsForTable(
    existingEvents,
    targetTable.tableId,
    tables
  );
  const tableState = computeMahjongTableState(tableEvents, config);
  const now = Date.now();
  const nextSeq =
    existingEvents.reduce((max, ev) => Math.max(max, ev.seq || 0), 0) + 1;

  const outgoingPlayer: MahjongPlayerRef = {
    playerId: outgoingSeat.playerId,
    displayName: outgoingSeat.displayName,
    isGuestWalkIn: Boolean(outgoingSeat.isGuestWalkIn),
  };
  const incomingPlayer: MahjongPlayerRef = {
    playerId: params.incomingPlayer.playerId,
    displayName: params.incomingPlayer.displayName,
    isGuestWalkIn: Boolean(params.incomingPlayer.isGuestWalkIn),
  };

  const nextSeats: MahjongSeat[] = orderedSeats.map((s) =>
    s.seatIndex === params.seatIndex
      ? {
          seatIndex: params.seatIndex,
          playerId: incomingPlayer.playerId,
          displayName: incomingPlayer.displayName,
          isGuestWalkIn: incomingPlayer.isGuestWalkIn,
        }
      : s
  );

  const eventRef = doc(collection(db, 'meets', meet.id, 'mahjongEvents'));
  const eventDoc: Omit<MahjongEvent, 'id'> = stripUndefined({
    meetId: meet.id,
    tableId: targetTable.tableId,
    seq: nextSeq,
    type: 'adjustment',
    adjustmentKind: 'seat_replace',
    deltas: [0, 0, 0, 0],
    voided: false,
    roundNumber: tableState.roundNumber,
    tableWind: tableState.tableWind,
    dealerSeat: tableState.dealerSeat,
    createdAt: now,
    createdBy: params.actorUid,
    createdByName: params.actorName,
    replacedSeat: params.seatIndex,
    outgoingPlayer,
    incomingPlayer,
    note:
      params.note?.trim() ||
      `${outgoingPlayer.displayName} → ${incomingPlayer.displayName}`,
  });

  const fullEvents: MahjongEvent[] = [
    ...existingEvents,
    { ...eventDoc, id: eventRef.id },
  ];
  const updatedTables = tables.map((t) =>
    t.tableId === targetTable.tableId ? { ...t, seats: nextSeats } : t
  );
  const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
    updatedTables,
    fullEvents,
    config,
    now
  );
  const mahjongTables = buildPersistedMahjongTablesMap(
    updatedTables,
    perTableSummaries,
    meet.mahjongTables,
    now,
    targetTable.tableId
  );

  const meetUpdates: Record<string, unknown> = {
    mahjongTables,
    mahjongSummary: meetSummary,
    updatedAt: now,
  };
  if (updatedTables[0]?.seats && updatedTables[0].seats.length === 4) {
    meetUpdates.mahjongSeats = updatedTables[0].seats;
  }

  const batch = writeBatch(db);
  batch.set(eventRef, eventDoc);
  batch.update(doc(db, 'meets', meet.id), meetUpdates);
  await batch.commit();

  return eventRef.id;
}

export type EditMahjongWinInput = MahjongWinEditPayload & {
  editedBy: string;
  editedByName: string;
};

export async function updateMahjongWinEvent(
  meet: Meet,
  existingEvents: readonly MahjongEvent[],
  eventId: string,
  input: EditMahjongWinInput
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  const { target, eventPatch, updatedEvents } = applyMahjongWinEditToEvents(
    existingEvents,
    eventId,
    input,
    now
  );

  const tables = resolveMahjongTables(meet, existingEvents);
  const targetTableId = getMahjongEventTableId(target, tables);
  const targetTable = tables.find((t) => t.tableId === targetTableId);
  if (!targetTable || !targetTable.seats || targetTable.seats.length !== 4) {
    throw new Error('Meet seats are not configured.');
  }

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
    tables,
    updatedEvents,
    config,
    now
  );
  const mahjongTables = buildPersistedMahjongTablesMap(
    tables,
    perTableSummaries,
    meet.mahjongTables,
    now,
    targetTableId
  );

  const sanitizedPatch = stripUndefined(
    eventPatch as unknown as Record<string, unknown>
  );

  const batch = writeBatch(db);
  batch.update(
    doc(db, 'meets', meet.id, 'mahjongEvents', eventId),
    sanitizedPatch
  );
  batch.update(doc(db, 'meets', meet.id), {
    mahjongTables,
    mahjongSummary: meetSummary,
    updatedAt: now,
  });
  await batch.commit();
}

export async function voidMahjongEvent(
  meet: Meet,
  existingEvents: readonly MahjongEvent[],
  eventId: string,
  actorUid: string,
  reason = 'voided'
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const tables = resolveMahjongTables(meet, existingEvents);
  const target = existingEvents.find((e) => e.id === eventId);
  if (!target) throw new Error('Event not found.');
  if (target.voided) return;

  const targetTableId = getMahjongEventTableId(target, tables);
  const targetTable = tables.find((t) => t.tableId === targetTableId);
  if (!targetTable || !targetTable.seats || targetTable.seats.length !== 4) {
    throw new Error('Meet seats are not configured.');
  }

  const tableOrdered = sortEventsChronologically(
    filterMahjongEventsForTable(existingEvents, targetTableId, tables)
  );
  const targetIdx = tableOrdered.findIndex((e) => e.id === eventId);
  const isSeatReplace = isMahjongSeatReplaceEvent(target);
  if (isSeatReplace) {
    const hasLaterActiveEvent = tableOrdered
      .slice(targetIdx + 1)
      .some((e) => !e.voided);
    if (hasLaterActiveEvent) {
      throw new Error(
        'Void later rounds on this table first before undoing this player replacement, or use Replace Player instead.'
      );
    }
  }

  const config = resolveMeetMahjongConfig(
    meet.scoringPresetId,
    meet.mahjongConfig
  );
  const now = Date.now();
  const nextSeats = isSeatReplace
    ? computeSeatsAfterVoidingEvent(targetTable.seats, tableOrdered, eventId)
    : normalizeMahjongSeats(targetTable.seats);

  if (isSeatReplace) {
    const busyOnOtherTables = getOtherTablesSeatedPlayerMap(
      tables,
      targetTableId
    );
    for (const s of nextSeats) {
      const otherLabel = busyOnOtherTables.get(s.playerId);
      if (otherLabel) {
        throw new Error(
          `Cannot undo replacement because ${s.displayName} is currently seated at ${otherLabel}.`
        );
      }
    }
  }

  const updatedEvents = existingEvents.map((e) =>
    e.id === eventId
      ? {
          ...e,
          voided: true,
          voidedAt: now,
          voidedBy: actorUid,
          voidReason: reason,
        }
      : e
  );
  const updatedTables = tables.map((t) =>
    t.tableId === targetTableId ? { ...t, seats: nextSeats } : t
  );
  const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
    updatedTables,
    updatedEvents,
    config,
    now
  );
  const mahjongTables = buildPersistedMahjongTablesMap(
    updatedTables,
    perTableSummaries,
    meet.mahjongTables,
    now,
    targetTableId
  );

  const meetUpdates: Record<string, unknown> = {
    mahjongTables,
    mahjongSummary: meetSummary,
    updatedAt: now,
  };
  if (
    isSeatReplace &&
    updatedTables[0]?.seats &&
    updatedTables[0].seats.length === 4
  ) {
    meetUpdates.mahjongSeats = updatedTables[0].seats;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'meets', meet.id, 'mahjongEvents', eventId), {
    voided: true,
    voidedAt: now,
    voidedBy: actorUid,
    voidReason: reason,
  });
  batch.update(doc(db, 'meets', meet.id), meetUpdates);
  await batch.commit();
}

export async function updateMeetMahjongConfig(
  meet: Meet,
  nextConfig: MahjongConfig,
  existingEvents: readonly MahjongEvent[]
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const now = Date.now();
  const tables = resolveMahjongTables(meet, existingEvents);
  const updates: Record<string, unknown> = {
    mahjongConfig: nextConfig,
    updatedAt: now,
  };
  const { meetSummary, perTableSummaries } = computeMahjongMultiTableMeetSummary(
    tables,
    existingEvents,
    nextConfig,
    now
  );
  if (meetSummary) {
    updates.mahjongSummary = meetSummary;
    updates.mahjongTables = buildPersistedMahjongTablesMap(
      tables,
      perTableSummaries,
      meet.mahjongTables,
      now
    );
  }
  await updateDoc(doc(db, 'meets', meet.id), updates);
}
