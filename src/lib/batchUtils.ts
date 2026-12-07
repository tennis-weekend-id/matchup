import { writeBatch, type Firestore, type WriteBatch } from 'firebase/firestore';

export type BatchOperation = (batch: WriteBatch) => void;

/**
 * Commits an arbitrary list of Firestore write operations across chunked
 * batches (staying safely under Firestore's 500-operation per-batch limit).
 */
export async function commitBatchOperations(
  firestore: Firestore,
  operations: readonly BatchOperation[],
  chunkSize = 450
): Promise<void> {
  if (operations.length === 0) return;
  const safeChunk = Math.max(1, Math.min(500, Math.trunc(chunkSize)));
  for (let i = 0; i < operations.length; i += safeChunk) {
    const batch = writeBatch(firestore);
    const slice = operations.slice(i, i + safeChunk);
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}
