import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  limitToLast,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import { encodeChatPhoto, type EncodedChatPhoto } from './imageUpload';
import type { ChatMessage, ChatPhotoQuality, Meet } from '../types';

export const DEFAULT_CHAT_PAGE_SIZE = 20;
const LOCAL_READS_PREFIX = 'matchup_chat_reads_v1_';

function getLocalStorageKey(uid: string): string {
  return `${LOCAL_READS_PREFIX}${uid}`;
}

export function loadLocalChatReads(uid: string): Record<string, number> {
  if (typeof window === 'undefined' || !uid) return {};
  try {
    const raw = window.localStorage.getItem(getLocalStorageKey(uid));
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const result: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        result[key] = val;
      }
    }
    return result;
  } catch {
    return {};
  }
}

export function saveLocalChatReads(
  uid: string,
  reads: Record<string, number>
): void {
  if (typeof window === 'undefined' || !uid) return;
  try {
    window.localStorage.setItem(getLocalStorageKey(uid), JSON.stringify(reads));
  } catch {
    // Ignore private-mode / quota errors
  }
}

export function mergeChatReadMaps(
  a: Record<string, number>,
  b: Record<string, number>
): Record<string, number> {
  const merged: Record<string, number> = { ...a };
  for (const [meetId, ts] of Object.entries(b)) {
    if (typeof ts !== 'number' || !Number.isFinite(ts)) continue;
    merged[meetId] = Math.max(merged[meetId] ?? 0, ts);
  }
  return merged;
}

/**
 * Returns true if the meet has an unread chat message from someone other than currentUserId.
 */
export function hasUnreadChat(
  meet: Pick<Meet, 'lastMessageAt' | 'lastMessageSenderId'>,
  currentUserId: string | null | undefined,
  lastReadAt?: number | null
): boolean {
  if (!currentUserId || !meet.lastMessageAt) return false;
  if (meet.lastMessageSenderId === currentUserId) return false;
  return meet.lastMessageAt > (lastReadAt ?? 0);
}

/**
 * Subscribes to the single-document chatReads map (`users/{uid}/meta/chatReads`)
 * to minimize Spark plan reads (1 read per session instead of 1 per meet).
 */
export function subscribeChatReads(
  uid: string,
  onData: (reads: Record<string, number>) => void
): Unsubscribe {
  const initialLocal = loadLocalChatReads(uid);
  onData(initialLocal);

  if (!db || !uid) {
    return () => {};
  }

  return onSnapshot(
    doc(db, 'users', uid, 'meta', 'chatReads'),
    (snap) => {
      const remoteData = snap.exists()
        ? ((snap.data() as { reads?: Record<string, number> }).reads ?? {})
        : {};
      const merged = mergeChatReadMaps(loadLocalChatReads(uid), remoteData);
      saveLocalChatReads(uid, merged);
      onData(merged);
    },
    () => {
      // Gracefully keep local read state if firestore.rules hasn't been deployed yet
      onData(loadLocalChatReads(uid));
    }
  );
}

/**
 * Marks a meet chat as read for the user. Skips Firestore write when the user's
 * known read timestamp is already >= timestamp (saves Spark writes).
 */
export async function markMeetChatRead(
  uid: string,
  meetId: string,
  timestamp: number,
  currentKnownReadAt = 0
): Promise<void> {
  if (!uid || !meetId) return;
  const safeTs = Math.max(timestamp, Date.now());
  if (currentKnownReadAt >= timestamp && currentKnownReadAt > 0) {
    return;
  }

  const nextLocal = mergeChatReadMaps(loadLocalChatReads(uid), {
    [meetId]: safeTs,
  });
  saveLocalChatReads(uid, nextLocal);

  if (!db) return;

  try {
    await setDoc(
      doc(db, 'users', uid, 'meta', 'chatReads'),
      {
        reads: { [meetId]: safeTs },
        updatedAt: Date.now(),
      },
      { merge: true }
    );
  } catch {
    // Local cache already updated; ignore permission errors before rules deploy
  }
}

export function subscribeMeetMessages(
  meetId: string,
  messageLimit: number,
  onData: (messages: ChatMessage[]) => void,
  onError?: (error: Error) => void
): Unsubscribe {
  if (!db || !meetId) {
    onData([]);
    return () => {};
  }

  const q = query(
    collection(db, 'meets', meetId, 'messages'),
    orderBy('createdAt', 'asc'),
    limitToLast(Math.max(10, messageLimit))
  );

  return onSnapshot(
    q,
    (snap) => {
      const list: ChatMessage[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<ChatMessage, 'id'>),
        id: d.id,
      }));
      onData(list);
    },
    (err) => onError?.(err)
  );
}

export interface SendChatMessagePayload {
  text?: string;
  encodedPhoto?: EncodedChatPhoto | null;
  photoFile?: File | null;
  photoQuality?: ChatPhotoQuality;
}

export function buildChatPreviewText(
  text: string,
  hasPhoto: boolean,
  photoQuality?: ChatPhotoQuality | null
): string {
  const trimmed = text.trim();
  const preview = trimmed
    ? hasPhoto
      ? `Photo · ${trimmed}`
      : trimmed
    : photoQuality === 'hd'
    ? 'Sent a Full HD photo'
    : 'Sent a photo';
  return preview.slice(0, 120);
}

export async function sendMeetMessage(
  meetId: string,
  sender: { uid: string; displayName: string },
  payload: SendChatMessagePayload
): Promise<string> {
  if (!db) throw new Error('Firestore is not configured.');

  const text = (payload.text ?? '').trim();
  let photo = payload.encodedPhoto ?? null;

  if (!photo && payload.photoFile) {
    photo = await encodeChatPhoto(
      payload.photoFile,
      payload.photoQuality ?? 'standard'
    );
  }

  if (!text && !photo) {
    throw new Error('Enter a message or attach a photo.');
  }
  if (text.length > 2000) {
    throw new Error('Message is too long (max 2,000 characters).');
  }

  const now = Date.now();
  const msgRef = doc(collection(db, 'meets', meetId, 'messages'));
  const meetRef = doc(db, 'meets', meetId);

  const msgDoc: Omit<ChatMessage, 'id'> = {
    meetId,
    senderId: sender.uid,
    senderName: sender.displayName || 'Player',
    text,
    ...(photo
      ? {
          imageDataUrl: photo.dataUrl,
          imageQuality: photo.quality,
          imageWidth: photo.width,
          imageHeight: photo.height,
          imageBytes: photo.bytes,
        }
      : {
          imageDataUrl: null,
          imageQuality: null,
          imageWidth: null,
          imageHeight: null,
          imageBytes: null,
        }),
    createdAt: now,
  };

  const previewText = buildChatPreviewText(
    text,
    Boolean(photo),
    photo?.quality
  );

  const batch = writeBatch(db);
  batch.set(msgRef, msgDoc);
  batch.update(meetRef, {
    lastMessageAt: now,
    lastMessageSenderId: sender.uid,
    lastMessageSenderName: sender.displayName || 'Player',
    lastMessagePreview: previewText,
    updatedAt: now,
  });

  await batch.commit();
  await markMeetChatRead(sender.uid, meetId, now, 0);

  return msgRef.id;
}

export async function deleteMeetMessage(
  meetId: string,
  messageId: string
): Promise<void> {
  if (!db) throw new Error('Firestore is not configured.');
  const msgRef = doc(db, 'meets', meetId, 'messages', messageId);

  let latestDocs: Array<{ id: string; data: Omit<ChatMessage, 'id'> }> = [];
  try {
    const snap = await getDocs(
      query(
        collection(db, 'meets', meetId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(2)
      )
    );
    latestDocs = snap.docs.map((d) => ({
      id: d.id,
      data: d.data() as Omit<ChatMessage, 'id'>,
    }));
  } catch {
    await deleteDoc(msgRef);
    return;
  }

  const isDeletingLatest = latestDocs[0]?.id === messageId;
  if (!isDeletingLatest) {
    await deleteDoc(msgRef);
    return;
  }

  const prev = latestDocs.find((d) => d.id !== messageId);
  const now = Date.now();
  const batch = writeBatch(db);
  batch.delete(msgRef);
  batch.update(
    doc(db, 'meets', meetId),
    prev
      ? {
          lastMessageAt: prev.data.createdAt,
          lastMessageSenderId: prev.data.senderId,
          lastMessageSenderName: prev.data.senderName || 'Player',
          lastMessagePreview: buildChatPreviewText(
            prev.data.text ?? '',
            Boolean(prev.data.imageDataUrl),
            prev.data.imageQuality
          ),
          updatedAt: now,
        }
      : {
          lastMessageAt: null,
          lastMessageSenderId: null,
          lastMessageSenderName: null,
          lastMessagePreview: null,
          updatedAt: now,
        }
  );

  try {
    await batch.commit();
  } catch {
    // Fallback if older firestore.rules reject preview rollback for non-host senders
    await deleteDoc(msgRef);
  }
}
