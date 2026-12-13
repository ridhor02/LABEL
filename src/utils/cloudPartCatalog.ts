import {
  doc,
  Firestore,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  buildCombinedBarcode,
  normalizeWarehouseCode,
  PartRecord,
} from '../types';

export const SHARED_CATALOG_META_DOC_ID = 'shared_catalog';
export const CLOUD_CATALOG_VERSION_STORAGE_KEY = 'AGM_CLOUD_CATALOG_VERSION';

// Compact tuple format to keep 35,000+ Master Parts in ~30 Firestore documents
// [stockCode, partNumber, partName, warehouse, rackLocation, standardPack, unit, stockClass]
type CompactPartTuple = [
  string,
  string,
  string,
  string,
  string,
  number,
  string,
  string?
];

export interface BuiltPartChunk {
  chunkIndex: number;
  itemCount: number;
  payloadJson: string;
}

export interface CloudCatalogMetaState {
  catalogVersion: string;
  totalChunks: number;
  totalItems: number;
}

const MAX_ITEMS_PER_CHUNK = 1200;
const MAX_PAYLOAD_CHARS_PER_CHUNK = 420000; // ~420 KB safe limit (well below 1 MiB Firestore doc cap)
const CHUNKS_PER_WRITE_BATCH = 8; // Keep each batch commit well under Firestore's 10 MiB gRPC limit

export function buildCompactPartChunks(parts: PartRecord[]): BuiltPartChunk[] {
  if (parts.length === 0) return [];

  const chunks: BuiltPartChunk[] = [];
  let currentTuples: CompactPartTuple[] = [];
  let estimatedChars = 2; // "[]"

  const flushChunk = () => {
    if (currentTuples.length === 0) return;
    const payloadJson = JSON.stringify(currentTuples);
    chunks.push({
      chunkIndex: chunks.length,
      itemCount: currentTuples.length,
      payloadJson,
    });
    currentTuples = [];
    estimatedChars = 2;
  };

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const wh = normalizeWarehouseCode(p.warehouse || p.supplier);
    const sc = (p.stockCode || p.partNumber || `SC-${i + 1}`).slice(0, 60);
    const pn = (p.partNumber || sc).slice(0, 60);
    const name = (p.partName || 'Komponen').slice(0, 160);
    const rack = (p.rackLocation || 'RAK-A01').slice(0, 40);
    const pack = Math.min(1000000, Math.max(1, Math.round(Number(p.standardPack) || 1)));
    const unit = (p.unit || 'PCS').slice(0, 20);
    const sClass = (p.stockClass || '-').trim().toUpperCase().slice(0, 40) || '-';

    const tuple: CompactPartTuple = [sc, pn, name, wh, rack, pack, unit, sClass];
    const approxTupleLen =
      sc.length + pn.length + name.length + wh.length + rack.length + unit.length + sClass.length + 36;

    if (
      currentTuples.length >= MAX_ITEMS_PER_CHUNK ||
      (currentTuples.length > 0 &&
        estimatedChars + approxTupleLen > MAX_PAYLOAD_CHARS_PER_CHUNK)
    ) {
      flushChunk();
    }

    currentTuples.push(tuple);
    estimatedChars += approxTupleLen;
  }

  flushChunk();
  return chunks;
}

export function unpackPartChunks(
  rawChunks: { chunkIndex: number; payloadJson: string }[]
): PartRecord[] {
  const sorted = [...rawChunks].sort((a, b) => a.chunkIndex - b.chunkIndex);
  const result: PartRecord[] = [];

  for (const ch of sorted) {
    try {
      const parsed = JSON.parse(ch.payloadJson) as CompactPartTuple[];
      if (!Array.isArray(parsed)) continue;
      for (let idx = 0; idx < parsed.length; idx++) {
        const row = parsed[idx];
        if (!Array.isArray(row) || row.length < 7) continue;
        const stockCode = String(row[0] || '');
        const partNumber = String(row[1] || stockCode);
        const partName = String(row[2] || '');
        const warehouse = normalizeWarehouseCode(String(row[3] || 'LBR1'));
        const rackLocation = String(row[4] || 'RAK-A01');
        const standardPack = Math.max(1, Math.round(Number(row[5]) || 1));
        const unit = String(row[6] || 'PCS');
        const stockClass =
          row.length >= 8 && row[7] !== undefined && String(row[7]).trim()
            ? String(row[7]).trim().toUpperCase().slice(0, 40)
            : '-';

        result.push({
          id: `cat_${ch.chunkIndex}_${idx}`,
          stockCode,
          stockClass,
          partNumber,
          partName,
          category: 'PT Antang Gunung Meratus',
          unit,
          standardPack,
          rackLocation,
          warehouse,
          supplier: warehouse,
          barcodeValue: buildCombinedBarcode(stockCode, warehouse),
          ownerId: 'shared',
        });
      }
    } catch {
      // Skip malformed chunk
    }
  }

  return result;
}

export async function uploadFullPartCatalogToCloud({
  db,
  uid,
  parts,
  previousTotalChunks = 0,
  onProgress,
}: {
  db: Firestore;
  uid: string;
  parts: PartRecord[];
  previousTotalChunks?: number;
  onProgress?: (uploadedChunks: number, totalChunks: number) => void;
}): Promise<CloudCatalogMetaState> {
  const catalogVersion = `cat_${Date.now()}_${Math.random()
    .toString(36)
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 6)}`;

  const chunks = buildCompactPartChunks(parts);
  const totalChunks = chunks.length;

  // Upload all chunks in safe multi-document batches (each chunk holds up to 1,200 parts)
  for (let i = 0; i < totalChunks; i += CHUNKS_PER_WRITE_BATCH) {
    const slice = chunks.slice(i, i + CHUNKS_PER_WRITE_BATCH);
    const batch = writeBatch(db);
    for (const ch of slice) {
      const slotId = `slot_${ch.chunkIndex}`;
      batch.set(doc(db, 'part_catalog_chunks', slotId), {
        catalogVersion,
        chunkIndex: ch.chunkIndex,
        totalChunks,
        itemCount: ch.itemCount,
        payloadJson: ch.payloadJson,
        ownerId: uid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    onProgress?.(Math.min(i + slice.length, totalChunks), totalChunks);
  }

  // Delete leftover stale slots if the catalog shrank
  if (previousTotalChunks > totalChunks) {
    const deleteBatch = writeBatch(db);
    const maxCleanup = Math.min(previousTotalChunks, 250);
    for (let idx = totalChunks; idx < maxCleanup; idx++) {
      deleteBatch.delete(doc(db, 'part_catalog_chunks', `slot_${idx}`));
    }
    try {
      await deleteBatch.commit();
    } catch {
      // Ignore cleanup errors for non-existent slots
    }
  }

  // Commit shared catalog metadata atomically as the last step
  await setDoc(doc(db, 'part_catalog_meta', SHARED_CATALOG_META_DOC_ID), {
    catalogVersion,
    totalChunks,
    totalItems: parts.length,
    ownerId: uid,
    updatedAt: serverTimestamp(),
  });

  try {
    localStorage.setItem(CLOUD_CATALOG_VERSION_STORAGE_KEY, catalogVersion);
  } catch {
    // Ignore storage quota errors
  }

  return {
    catalogVersion,
    totalChunks,
    totalItems: parts.length,
  };
}

export async function downloadFullPartCatalogFromCloud({
  db,
  totalChunks,
  onProgress,
}: {
  db: Firestore;
  totalChunks: number;
  onProgress?: (loadedChunks: number, totalChunks: number) => void;
}): Promise<PartRecord[]> {
  if (totalChunks <= 0) return [];

  const rawChunks: { chunkIndex: number; payloadJson: string }[] = [];
  const WAVE_SIZE = 10;

  for (let i = 0; i < totalChunks; i += WAVE_SIZE) {
    const end = Math.min(totalChunks, i + WAVE_SIZE);
    const promises: Promise<void>[] = [];

    for (let idx = i; idx < end; idx++) {
      promises.push(
        getDoc(doc(db, 'part_catalog_chunks', `slot_${idx}`)).then((snap) => {
          if (snap.exists()) {
            const data = snap.data();
            if (typeof data.payloadJson === 'string') {
              rawChunks.push({
                chunkIndex: Number(data.chunkIndex ?? idx),
                payloadJson: data.payloadJson,
              });
            }
          }
        })
      );
    }

    await Promise.all(promises);
    onProgress?.(end, totalChunks);
  }

  return unpackPartChunks(rawChunks);
}
