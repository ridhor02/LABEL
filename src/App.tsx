/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { KeyRound, LogOut, Printer, Shield, ShieldCheck } from 'lucide-react';
import {
  auth,
  db,
  handleFirestoreError,
  loginWithGoogle,
  OperationType,
} from './firebase';
import {
  ActiveStaffSession,
  ADMIN_ALL_PERMISSIONS,
  ALL_WAREHOUSES_CODE,
  BLUEPRINT_CONSTRAINTS,
  buildCombinedBarcode,
  DEFAULT_STAFF_ACCOUNTS,
  DEFAULT_STOREMAN_PERMISSIONS,
  extractTransactionWarehouse,
  isAllWarehousesAssignment,
  LabelQueueItem,
  LabelTransactionRecord,
  normalizeAssignedWarehouse,
  normalizeWarehouseCode,
  PartInput,
  PartRecord,
  resolveTransactionItems,
  RolePermissionMatrix,
  sanitizePartInput,
  serializeTransactionItems,
  StaffAccountInput,
  StaffAccountRecord,
  STANDARD_WAREHOUSES,
  ThermalLabelSettings,
  TransactionItemSnapshot,
  TransactionType,
  UserRole,
} from './types';
import {
  loadPersistedMasterParts,
  savePersistedMasterParts,
} from './utils/excelUpload';
import {
  CLOUD_CATALOG_VERSION_STORAGE_KEY,
  CloudCatalogMetaState,
  downloadFullPartCatalogFromCloud,
  SHARED_CATALOG_META_DOC_ID,
  uploadFullPartCatalogToCloud,
} from './utils/cloudPartCatalog';
import {
  loadThermalPrintJob,
  saveThermalPrintJob,
} from './utils/thermalPrintEngine';
import { ErrorBoundary } from './components/ErrorBoundary';
import { BatchPrintWorkspace } from './components/BatchPrintWorkspace';
import { MasterPartView } from './components/MasterPartView';
import { TransactionHistoryView } from './components/TransactionHistoryView';
import { ThermalLabel70x50 } from './components/ThermalLabel70x50';
import {
  AccessControlView,
  StaffLoginModal,
  StaffLoginScreen,
} from './components/AccessControlView';

type ActiveTab =
  | 'PRINT_STATION'
  | 'MASTER_PART'
  | 'TRANSACTIONS'
  | 'ACCESS_CONTROL';

function generateSafeDocId(prefix: string): string {
  const rand = Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 8);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('PRINT_STATION');

  const [parts, setParts] = useState<PartRecord[]>(() => {
    try {
      const saved = localStorage.getItem('AGM_LOCAL_PARTS_CACHE');
      if (saved) {
        const parsed = JSON.parse(saved) as PartRecord[];
        if (Array.isArray(parsed)) {
          return parsed.map((p) => {
            const wh = normalizeWarehouseCode(p.warehouse || p.supplier);
            const sc = p.stockCode || p.partNumber;
            return {
              ...p,
              stockClass: p.stockClass || '-',
              warehouse: wh,
              supplier: wh,
              barcodeValue: buildCombinedBarcode(sc, wh),
            };
          });
        }
      }
    } catch {
      // Ignore parse errors
    }
    return [];
  });
  const [partsLoading, setPartsLoading] = useState<boolean>(false);
  const [indexedDbHydrated, setIndexedDbHydrated] = useState<boolean>(false);
  const [cloudCatalogMeta, setCloudCatalogMeta] =
    useState<CloudCatalogMetaState | null>(null);
  const [cloudPartsSyncing, setCloudPartsSyncing] = useState<boolean>(false);
  const [cloudPartsSyncMessage, setCloudPartsSyncMessage] = useState<
    string | null
  >(null);
  const [cloudStaffLoading, setCloudStaffLoading] = useState<boolean>(false);

  const partsRef = React.useRef<PartRecord[]>(parts);
  partsRef.current = parts;
  const cloudCatalogMetaRef = React.useRef<CloudCatalogMetaState | null>(null);
  cloudCatalogMetaRef.current = cloudCatalogMeta;
  const cloudUploadInFlightRef = React.useRef<boolean>(false);
  const lastAutoPushKeyRef = React.useRef<string>('');
  const legacyPartsFallbackLoadedRef = React.useRef<boolean>(false);
  const syncedLocalStaffOnceRef = React.useRef<boolean>(false);

  // Hydrate full Master Part catalog from IndexedDB on mount (supports 35,000+ rows beyond 5MB localStorage limit)
  useEffect(() => {
    let mounted = true;
    loadPersistedMasterParts<PartRecord>()
      .then((persisted) => {
        if (!mounted) return;
        if (persisted && persisted.length > 0) {
          const normalized = persisted.map((p) => {
            const wh = normalizeWarehouseCode(p.warehouse || p.supplier);
            const sc = p.stockCode || p.partNumber;
            return {
              ...p,
              stockClass: p.stockClass || '-',
              warehouse: wh,
              supplier: wh,
              barcodeValue: buildCombinedBarcode(sc, wh),
            };
          });
          setParts((prev) =>
            normalized.length >= prev.length ? normalized : prev
          );
        }
      })
      .finally(() => {
        if (mounted) setIndexedDbHydrated(true);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const [transactions, setTransactions] = useState<LabelTransactionRecord[]>(() => {
    try {
      const saved = localStorage.getItem('AGM_LOCAL_TRX_CACHE');
      if (saved) {
        const parsed = JSON.parse(saved) as LabelTransactionRecord[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore parse errors
    }
    return [];
  });
  const [transactionsLoading, setTransactionsLoading] = useState<boolean>(false);

  // RBAC: Active Session (ADMIN vs STOREMAN), Username/Password Authentication, 5-Minute Auto Logout & Staff Accounts
  const AUTO_LOGOUT_MS = 5 * 60 * 1000; // 5 minutes
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const [loginPrefillUser, setLoginPrefillUser] = useState<string>('');
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);
  const [remainingIdleSeconds, setRemainingIdleSeconds] = useState<number>(300);
  const lastActivityRef = React.useRef<number>(Date.now());
  const currentDeviceTokenRef = React.useRef<string>(
    typeof window !== 'undefined'
      ? sessionStorage.getItem('AGM_DEVICE_SESSION_TOKEN') || ''
      : ''
  );

  const [activeSession, setActiveSession] = useState<ActiveStaffSession>(() => {
    try {
      const saved = localStorage.getItem('AGM_ACTIVE_STAFF_SESSION');
      if (saved) {
        const parsed = JSON.parse(saved) as ActiveStaffSession;
        return {
          ...parsed,
          warehouseAssigned: normalizeAssignedWarehouse(
            parsed.warehouseAssigned,
            parsed.role
          ),
        };
      }
    } catch {
      // Ignore parse errors
    }
    return {
      username: 'admin',
      fullName: 'Administrator Utama AGM',
      role: 'ADMIN',
      warehouseAssigned: ALL_WAREHOUSES_CODE,
      authMode: 'STAFF_PIN',
    };
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    try {
      const authed = localStorage.getItem('AGM_IS_AUTHENTICATED_V1') === 'true';
      if (!authed) return false;
      const deviceToken = sessionStorage.getItem('AGM_DEVICE_SESSION_TOKEN') || '';
      if (!deviceToken) return false;

      const lastTs = Number(localStorage.getItem('AGM_LAST_ACTIVITY_TS') || 0);
      if (lastTs > 0 && Date.now() - lastTs >= 5 * 60 * 1000) {
        localStorage.removeItem('AGM_IS_AUTHENTICATED_V1');
        localStorage.removeItem('AGM_LAST_ACTIVITY_TS');
        sessionStorage.removeItem('AGM_DEVICE_SESSION_TOKEN');
        return false;
      }

      const rawSession = localStorage.getItem('AGM_ACTIVE_STAFF_SESSION');
      if (rawSession) {
        const parsedSession = JSON.parse(rawSession) as ActiveStaffSession;
        const uname = (parsedSession.username || '').toLowerCase();
        const rawTokens = localStorage.getItem('AGM_ACCOUNT_ACTIVE_TOKENS');
        if (rawTokens && uname) {
          const tokenMap = JSON.parse(rawTokens) as Record<string, string>;
          if (tokenMap[uname] && tokenMap[uname] !== deviceToken) {
            sessionStorage.removeItem('AGM_DEVICE_SESSION_TOKEN');
            return false;
          }
        }
      }
      return true;
    } catch {
      return false;
    }
  });

  const [storemanPermissions, setStoremanPermissions] =
    useState<RolePermissionMatrix>(() => {
      try {
        const saved = localStorage.getItem('AGM_STOREMAN_PERMISSIONS');
        if (saved) return JSON.parse(saved) as RolePermissionMatrix;
      } catch {
        // Ignore parse errors
      }
      return DEFAULT_STOREMAN_PERMISSIONS;
    });

  const [staffAccounts, setStaffAccounts] = useState<StaffAccountRecord[]>(() => {
    try {
      const saved = localStorage.getItem('AGM_STAFF_ACCOUNTS');
      if (saved) {
        const parsed = JSON.parse(saved) as StaffAccountRecord[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const normalizedParsed = parsed.map((p) => ({
            ...p,
            warehouseAssigned: normalizeAssignedWarehouse(
              p.warehouseAssigned,
              p.role
            ),
          }));
          const mergedDefaults = [
            ...DEFAULT_STAFF_ACCOUNTS.filter(
              (def) =>
                !normalizedParsed.some(
                  (p) => p.username.toLowerCase() === def.username.toLowerCase()
                )
            ),
            ...normalizedParsed,
          ];
          return mergedDefaults;
        }
      }
    } catch {
      // Ignore parse errors
    }
    return DEFAULT_STAFF_ACCOUNTS;
  });

  // Always holds the latest staffAccounts synchronously so async login/reset flows never read stale closures
  const staffAccountsRef = React.useRef<StaffAccountRecord[]>(staffAccounts);
  staffAccountsRef.current = staffAccounts;

  const activePermissions: RolePermissionMatrix =
    activeSession.role === 'ADMIN' ? ADMIN_ALL_PERMISSIONS : storemanPermissions;

  const availableWarehouses = STANDARD_WAREHOUSES;

  const today = new Date().toISOString().slice(0, 10);

  const isStandalonePrintTab =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('agm_print') === '1';

  const storedJob = isStandalonePrintTab ? loadThermalPrintJob() : null;

  // Initial print queue ALWAYS starts empty [] at the beginning before user selects or adds any items
  // (Only the standalone print tab ?agm_print=1 loads storedJob.queue to execute window.print())
  const [queue, setQueue] = useState<LabelQueueItem[]>(() =>
    isStandalonePrintTab && storedJob && Array.isArray(storedJob.queue)
      ? storedJob.queue
      : []
  );

  const [settings, setSettings] = useState<ThermalLabelSettings>(() =>
    storedJob && storedJob.settings
      ? storedJob.settings
      : {
          widthMm: 70,
          heightMm: 50,
          gapMm: 3,
          marginSideMm: 1.5,
          codeMode: 'QR_ONLY',
          showSupplier: true,
          showRackLocation: true,
          showQcBadge: true,
          showCopyIndex: true,
          printGapMode: 'DRIVER_GAP_SENSOR',
          thermalDarkness: 'PEKAT_TEBAL',
          invertHeaderBlock: true,
          printOrientationMode: 'LANDSCAPE_AUTO',
        }
  );

  const [lastTransactionCode, setLastTransactionCode] = useState<string>(() =>
    storedJob?.transactionCode || `TRX-${today.replace(/-/g, '')}-001`
  );

  // Keep localStorage print job synchronized whenever queue or settings change
  useEffect(() => {
    if (!isStandalonePrintTab) {
      saveThermalPrintJob(queue, settings, lastTransactionCode);
    }
  }, [isStandalonePrintTab, queue, settings, lastTransactionCode]);

  // Auto-trigger native Windows Print Dialog when opened in the unsandboxed top-level print tab (?agm_print=1)
  useEffect(() => {
    if (!isStandalonePrintTab) return;
    const timer = window.setTimeout(() => {
      try {
        window.focus();
      } catch {
        // Ignore focus errors
      }
      window.print();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [isStandalonePrintTab]);

  // 1. Auth Readiness Subscription
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Shared workspace ownerId so every browser connects directly to the same live Cloud Database automatically
  const effectiveOwnerId = user?.uid || 'agm_shared_workspace';

  // Helper: Upload full Master Part catalog (all 35,000+ rows) to Cloud in compact ~30 chunks
  const syncPartsCatalogToCloud = async (nextParts: PartRecord[]) => {
    if (cloudUploadInFlightRef.current) return;
    cloudUploadInFlightRef.current = true;
    setCloudPartsSyncing(true);
    setCloudPartsSyncMessage(
      nextParts.length > 0
        ? `Mempersiapkan sinkronisasi ${nextParts.length.toLocaleString('id-ID')} Master Part ke Database Cloud...`
        : 'Mengosongkan katalog Master Part di Database Cloud...'
    );

    const path = `part_catalog_meta/${SHARED_CATALOG_META_DOC_ID}`;
    try {
      const meta = await uploadFullPartCatalogToCloud({
        db,
        uid: effectiveOwnerId,
        parts: nextParts,
        previousTotalChunks: cloudCatalogMetaRef.current?.totalChunks || 0,
        onProgress: (done, total) => {
          setCloudPartsSyncMessage(
            `Mengunggah Master Part ke Cloud: paket ${done}/${total} (${nextParts.length.toLocaleString('id-ID')} part)...`
          );
        },
      });
      setCloudCatalogMeta(meta);
      cloudCatalogMetaRef.current = meta;
      setCloudPartsSyncMessage(
        meta.totalItems > 0
          ? `Sinkronisasi selesai (${meta.totalItems.toLocaleString('id-ID')} part dalam ${meta.totalChunks} paket Cloud).`
          : 'Katalog Master Part Cloud telah dikosongkan.'
      );
    } catch (error) {
      setCloudPartsSyncMessage(
        `Gagal menyinkronkan ke Cloud: ${
          error instanceof Error ? error.message : 'Kesalahan jaringan'
        }`
      );
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      cloudUploadInFlightRef.current = false;
      setCloudPartsSyncing(false);
    }
  };

  // 2. Live Firestore Subscription for Shared Chunked Master Part Catalog (Auto-connected on every browser)
  useEffect(() => {
    if (!authReady || !indexedDbHydrated) {
      return;
    }

    const metaDocRef = doc(db, 'part_catalog_meta', SHARED_CATALOG_META_DOC_ID);
    const metaPath = `part_catalog_meta/${SHARED_CATALOG_META_DOC_ID}`;

    const unsubscribe = onSnapshot(
      metaDocRef,
      (snap) => {
        if (cloudUploadInFlightRef.current) return;

        if (snap.exists()) {
          const d = snap.data();
          const meta: CloudCatalogMetaState = {
            catalogVersion: String(d.catalogVersion || ''),
            totalChunks: Math.max(0, Number(d.totalChunks || 0)),
            totalItems: Math.max(0, Number(d.totalItems || 0)),
          };
          setCloudCatalogMeta(meta);
          cloudCatalogMetaRef.current = meta;

          let localVersion = '';
          try {
            localVersion =
              localStorage.getItem(CLOUD_CATALOG_VERSION_STORAGE_KEY) || '';
          } catch {
            // Ignore
          }

          // If local browser already has the exact same catalog version & item count, skip chunk download
          if (
            meta.catalogVersion &&
            localVersion === meta.catalogVersion &&
            partsRef.current.length === meta.totalItems
          ) {
            setPartsLoading(false);
            return;
          }

          if (meta.totalItems === 0 || meta.totalChunks === 0) {
            setParts([]);
            void savePersistedMasterParts([]);
            try {
              localStorage.setItem(
                CLOUD_CATALOG_VERSION_STORAGE_KEY,
                meta.catalogVersion
              );
            } catch {
              // Ignore
            }
            setPartsLoading(false);
            return;
          }

          // Download all chunks from Cloud so every browser gets 100% of Master Parts (e.g. all 35,942 rows)
          setPartsLoading(true);
          setCloudPartsSyncing(true);
          setCloudPartsSyncMessage(
            `Mengunduh ${meta.totalItems.toLocaleString('id-ID')} Master Part dari Database Cloud...`
          );

          void downloadFullPartCatalogFromCloud({
            db,
            totalChunks: meta.totalChunks,
            onProgress: (loaded, total) => {
              setCloudPartsSyncMessage(
                `Mengunduh Master Part dari Cloud: paket ${loaded}/${total}...`
              );
            },
          })
            .then((downloaded) => {
              const sorted = downloaded.sort((a, b) =>
                a.stockCode.localeCompare(b.stockCode)
              );
              setParts(sorted);
              void savePersistedMasterParts(sorted);
              try {
                localStorage.setItem(
                  CLOUD_CATALOG_VERSION_STORAGE_KEY,
                  meta.catalogVersion
                );
              } catch {
                // Ignore
              }
              setCloudPartsSyncMessage(
                `Berhasil memuat ${sorted.length.toLocaleString('id-ID')} Master Part dari Cloud.`
              );
            })
            .catch((err) => {
              handleFirestoreError(err, OperationType.GET, 'part_catalog_chunks');
            })
            .finally(() => {
              setPartsLoading(false);
              setCloudPartsSyncing(false);
            });
        } else {
          // Shared chunked catalog does not exist in Firestore yet
          setCloudCatalogMeta(null);
          cloudCatalogMetaRef.current = null;

          // If this browser already holds bulk-imported parts (e.g. 35,942 parts in IndexedDB), auto-publish them to Cloud once!
          if (partsRef.current.length > 0) {
            const pushKey = `${effectiveOwnerId}_${partsRef.current.length}`;
            if (lastAutoPushKeyRef.current !== pushKey) {
              lastAutoPushKeyRef.current = pushKey;
              void syncPartsCatalogToCloud(partsRef.current);
            }
            return;
          }

          // Otherwise, fall back once to legacy /parts collection so existing data is preserved
          if (!legacyPartsFallbackLoadedRef.current) {
            legacyPartsFallbackLoadedRef.current = true;
            setPartsLoading(true);
            void getDocs(query(collection(db, 'parts'), limit(1500)))
              .then((legacySnap) => {
                if (legacySnap.empty) return;
                const loaded: PartRecord[] = legacySnap.docs.map((docSnap) => {
                  const data = docSnap.data();
                  const stockCode = String(
                    data.stockCode || data.partNumber || 'STK001'
                  );
                  const warehouse = normalizeWarehouseCode(
                    String(data.warehouse || data.supplier || 'LBR1')
                  );
                  return {
                    id: docSnap.id,
                    stockCode,
                    stockClass: String(data.stockClass || '-'),
                    partNumber: String(data.partNumber || stockCode),
                    partName: String(data.partName || ''),
                    category: String(data.category || 'PT Antang Gunung Meratus'),
                    unit: String(data.unit || 'PCS'),
                    standardPack: Number(data.standardPack || 1),
                    rackLocation: String(data.rackLocation || ''),
                    warehouse,
                    supplier: warehouse,
                    barcodeValue: buildCombinedBarcode(stockCode, warehouse),
                    ownerId: String(data.ownerId || ''),
                    createdAt: data.createdAt,
                    updatedAt: data.updatedAt,
                  };
                });
                const sorted = loaded.sort((a, b) =>
                  a.stockCode.localeCompare(b.stockCode)
                );
                setParts((prev) => (prev.length === 0 ? sorted : prev));
                void savePersistedMasterParts(sorted);
              })
              .catch((err) => {
                handleFirestoreError(err, OperationType.LIST, 'parts');
              })
              .finally(() => {
                setPartsLoading(false);
              });
          }
        }
      },
      (error) => {
        setPartsLoading(false);
        handleFirestoreError(error, OperationType.GET, metaPath);
      }
    );

    return unsubscribe;
  }, [authReady, indexedDbHydrated]);

  // 3. Live Firestore Subscription for Shared Company Label Transactions (Auto-connected on every browser)
  useEffect(() => {
    if (!authReady) {
      return;
    }

    setTransactionsLoading(true);
    const trxPath = 'label_transactions';
    const q = query(collection(db, trxPath), limit(150));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: LabelTransactionRecord[] = snapshot.docs.map((docSnap) => {
          const data = docSnap.data();
          return {
            id: docSnap.id,
            transactionCode: String(data.transactionCode || ''),
            transactionType: (data.transactionType as TransactionType) || 'INCOMING',
            operatorName: String(data.operatorName || ''),
            referenceNo: String(data.referenceNo || ''),
            totalItems: Number(data.totalItems || 1),
            totalLabelsPrinted: Number(data.totalLabelsPrinted || 1),
            labelWidthMm: Number(data.labelWidthMm || 70),
            labelHeightMm: Number(data.labelHeightMm || 50),
            gapMm: Number(data.gapMm || 3),
            primaryPartNumber: String(data.primaryPartNumber || ''),
            primaryPartName: String(data.primaryPartName || ''),
            stockClass: String(data.stockClass || '-'),
            warehouse: extractTransactionWarehouse({
              warehouse: data.warehouse ? String(data.warehouse) : undefined,
              itemsSummary: String(data.itemsSummary || ''),
              itemsPayload:
                typeof data.itemsPayload === 'string'
                  ? data.itemsPayload
                  : undefined,
            }),
            itemsPayload:
              typeof data.itemsPayload === 'string'
                ? data.itemsPayload
                : undefined,
            lotNumber: String(data.lotNumber || ''),
            qtyPerLabel: Number(data.qtyPerLabel || 1),
            unit: String(data.unit || 'PCS'),
            rackLocation: String(data.rackLocation || ''),
            itemsSummary: String(data.itemsSummary || ''),
            partNumbers: Array.isArray(data.partNumbers)
              ? data.partNumbers.map(String)
              : [],
            ownerId: String(data.ownerId || ''),
            createdAt: data.createdAt,
          };
        });
        loaded.sort((a, b) => {
          const tA = a.createdAt?.toMillis() || 0;
          const tB = b.createdAt?.toMillis() || 0;
          return tB - tA;
        });
        setTransactions(loaded);
        try {
          localStorage.setItem('AGM_LOCAL_TRX_CACHE', JSON.stringify(loaded));
        } catch {
          // Ignore quota error
        }
        setTransactionsLoading(false);
      },
      (error) => {
        setTransactionsLoading(false);
        handleFirestoreError(error, OperationType.LIST, trxPath);
      }
    );

    return unsubscribe;
  }, [authReady]);

  const handleSignIn = async () => {
    setAuthError(null);
    try {
      await loginWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Gagal masuk dengan Google.'
      );
    }
  };

  // Master Part CRUD Operations (Synced 100% via Shared Chunked Cloud Catalog)
  const handleCreatePart = async (input: PartInput) => {
    const clean = sanitizePartInput(input);
    const docId = generateSafeDocId('part');
    const localRecord: PartRecord = {
      id: docId,
      ...clean,
      supplier: clean.warehouse,
      ownerId: effectiveOwnerId,
    };
    const next = [...partsRef.current, localRecord].sort((a, b) =>
      a.stockCode.localeCompare(b.stockCode)
    );
    setParts(next);
    void savePersistedMasterParts(next);
    await syncPartsCatalogToCloud(next);
  };

  const handleBulkCreateParts = async (
    inputs: PartInput[],
    replaceExisting: boolean = false
  ) => {
    if (inputs.length === 0) return;

    const newRecords: PartRecord[] = inputs.map((raw, idx) => {
      const clean = sanitizePartInput(raw);
      return {
        id: `part_${Date.now()}_${idx}_${Math.random()
          .toString(36)
          .replace(/[^a-z0-9]/g, '')
          .slice(0, 5)}`,
        ...clean,
        supplier: clean.warehouse,
        ownerId: effectiveOwnerId,
      };
    });

    const next = (
      replaceExisting ? newRecords : [...partsRef.current, ...newRecords]
    ).sort((a, b) => a.stockCode.localeCompare(b.stockCode));

    setParts(next);
    void savePersistedMasterParts(next);

    // Sync ALL items (including 35,000+ rows) to Cloud automatically in compact ~30 chunks
    void syncPartsCatalogToCloud(next);
  };

  const handleClearAllParts = async () => {
    setParts([]);
    await savePersistedMasterParts([]);
    await syncPartsCatalogToCloud([]);
  };

  const handleUpdatePart = async (id: string, input: PartInput) => {
    const clean = sanitizePartInput(input);
    const next = partsRef.current
      .map((p) =>
        p.id === id
          ? {
              ...p,
              ...clean,
              supplier: clean.warehouse,
            }
          : p
      )
      .sort((a, b) => a.stockCode.localeCompare(b.stockCode));
    setParts(next);
    void savePersistedMasterParts(next);
    await syncPartsCatalogToCloud(next);
  };

  const handleDeletePart = async (id: string) => {
    const next = partsRef.current.filter((p) => p.id !== id);
    setParts(next);
    void savePersistedMasterParts(next);
    await syncPartsCatalogToCloud(next);
  };

  const handleSyncAllPartsToCloud = async () => {
    await syncPartsCatalogToCloud(partsRef.current);
  };

  // Send selected Master Parts into the 70x50mm Batch Print Queue
  const handleAddPartsToPrintQueue = (selectedParts: PartRecord[]) => {
    const isAdmin = activeSession.role === 'ADMIN';
    const userWh = normalizeWarehouseCode(activeSession.warehouseAssigned);
    const allowedParts = isAdmin
      ? selectedParts
      : selectedParts.filter(
          (part) =>
            normalizeWarehouseCode(part.warehouse || part.supplier) === userWh
        );
    if (allowedParts.length === 0) return;

    const newItems: LabelQueueItem[] = allowedParts.map((part, i) => {
      const effectiveWh = isAdmin
        ? normalizeWarehouseCode(part.warehouse || part.supplier)
        : userWh;
      return {
        queueId: `q-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 5)}`,
        stockCode: part.stockCode || part.partNumber,
        stockClass: part.stockClass || '-',
        partNumber: part.partNumber,
        partName: part.partName,
        category: part.category,
        unit: part.unit,
        qtyPerLabel: part.standardPack,
        lotNumber: `DOC-${today.replace(/-/g, '').slice(2)}-${String(
          queue.length + i + 1
        ).padStart(2, '0')}`,
        rackLocation: part.rackLocation,
        warehouse: effectiveWh,
        barcodeValue: buildCombinedBarcode(
          part.stockCode || part.partNumber,
          effectiveWh
        ),
        prodDate: today,
        qcStatus: 'PASSED',
        copies: 2,
      };
    });

    setQueue((prev) => [...prev, ...newItems]);
    setActiveTab('PRINT_STATION');
  };

  // Execute Print & Save Transaction to Firestore & Local Cache
  const handleExecutePrintAndSaveTransaction = async ({
    transactionType,
    operatorName,
    referenceNo,
  }: {
    transactionType: TransactionType;
    operatorName: string;
    referenceNo: string;
  }): Promise<string> => {
    const trxCode = `TRX-${today.replace(/-/g, '')}-${String(
      transactions.length + 1
    ).padStart(3, '0')}`.slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.CODE_MAX);
    setLastTransactionCode(trxCode);

    if (queue.length === 0) return trxCode;

    const first = queue[0];
    const totalItems = Math.min(500, Math.max(1, queue.length));
    const totalLabelsPrinted = Math.min(
      10000,
      Math.max(
        1,
        queue.reduce((acc, item) => acc + item.copies, 0)
      )
    );

    const summaryRaw = queue
      .map((item) => `${item.stockCode || item.partNumber} [${item.warehouse}] (${item.copies}x ${item.qtyPerLabel} ${item.unit})`)
      .join(' | ');
    const itemsSummary =
      summaryRaw.slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.SUMMARY_MAX) ||
      `${first.stockCode || first.partNumber} (${first.copies} Label)`;

    const partNumbers = queue
      .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.MAX_PART_NUMBERS_ARRAY)
      .map((item) =>
        (item.partNumber || item.stockCode || 'PRT-001')
          .trim()
          .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NUMBER_MAX)
      );

    const docId = generateSafeDocId('trx');
    const cleanOperator =
      operatorName
        .trim()
        .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.OPERATOR_MAX) ||
      activeSession.fullName ||
      'Operator QC';
    const cleanReference =
      referenceNo
        .trim()
        .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.REFERENCE_MAX) ||
      `PO-${today.replace(/-/g, '')}-001`;

    const trxWarehouse = normalizeWarehouseCode(
      first.warehouse || activeSession.warehouseAssigned
    );
    const itemsPayload = serializeTransactionItems(queue);

    const localTrx: LabelTransactionRecord = {
      id: docId,
      transactionCode: trxCode,
      transactionType,
      operatorName: cleanOperator,
      referenceNo: cleanReference,
      totalItems,
      totalLabelsPrinted,
      labelWidthMm: Math.min(150, Math.max(20, Math.round(settings.widthMm))),
      labelHeightMm: Math.min(150, Math.max(20, Math.round(settings.heightMm))),
      gapMm: Math.min(20, Math.max(0, Math.round(settings.gapMm))),
      primaryPartNumber:
        (first.partNumber || first.stockCode || 'PRT-001')
          .trim()
          .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NUMBER_MAX) || 'PRT-001',
      primaryPartName:
        (first.partName || 'Komponen')
          .trim()
          .slice(0, BLUEPRINT_CONSTRAINTS.PART.PART_NAME_MAX) || 'Komponen',
      stockClass:
        (first.stockClass || '-')
          .trim()
          .toUpperCase()
          .slice(0, BLUEPRINT_CONSTRAINTS.PART.STOCK_CLASS_MAX) || '-',
      warehouse: trxWarehouse,
      itemsPayload,
      lotNumber:
        (first.lotNumber || 'DOC-01')
          .trim()
          .slice(0, BLUEPRINT_CONSTRAINTS.TRANSACTION.LOT_MAX) || 'DOC-01',
      qtyPerLabel: Math.min(
        1000000,
        Math.max(1, Math.round(first.qtyPerLabel || 1))
      ),
      unit:
        (first.unit || 'PCS')
          .trim()
          .slice(0, BLUEPRINT_CONSTRAINTS.PART.UNIT_MAX) || 'PCS',
      rackLocation:
        (first.rackLocation || 'RAK-A01')
          .trim()
          .slice(0, BLUEPRINT_CONSTRAINTS.PART.RACK_MAX) || 'RAK-A01',
      itemsSummary,
      partNumbers: partNumbers.length > 0 ? partNumbers : ['PRT-001'],
      ownerId: effectiveOwnerId,
    };

    setTransactions((prev) => {
      const next = [localTrx, ...prev];
      try {
        localStorage.setItem('AGM_LOCAL_TRX_CACHE', JSON.stringify(next));
      } catch {
        // Ignore quota errors
      }
      return next;
    });

    const path = `label_transactions/${docId}`;

    try {
      await setDoc(doc(db, 'label_transactions', docId), {
        transactionCode: localTrx.transactionCode,
        transactionType: localTrx.transactionType,
        operatorName: localTrx.operatorName,
        referenceNo: localTrx.referenceNo,
        totalItems: localTrx.totalItems,
        totalLabelsPrinted: localTrx.totalLabelsPrinted,
        labelWidthMm: localTrx.labelWidthMm,
        labelHeightMm: localTrx.labelHeightMm,
        gapMm: localTrx.gapMm,
        primaryPartNumber: localTrx.primaryPartNumber,
        primaryPartName: localTrx.primaryPartName,
        stockClass: localTrx.stockClass || '-',
        warehouse: localTrx.warehouse || trxWarehouse,
        itemsPayload: localTrx.itemsPayload || itemsPayload,
        lotNumber: localTrx.lotNumber,
        qtyPerLabel: localTrx.qtyPerLabel,
        unit: localTrx.unit,
        rackLocation: localTrx.rackLocation,
        itemsSummary: localTrx.itemsSummary,
        partNumbers: localTrx.partNumbers,
        ownerId: effectiveOwnerId,
        createdAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, path);
    }

    return trxCode;
  };

  // Reprint selected items (or all items if omitted) from Transaction History
  const handleReprintTransaction = (
    trx: LabelTransactionRecord,
    selectedItems?: TransactionItemSnapshot[]
  ) => {
    const isAdmin = activeSession.role === 'ADMIN';
    const userWarehouse = normalizeWarehouseCode(activeSession.warehouseAssigned);
    const trxWarehouse = extractTransactionWarehouse(trx);
    const sourceItems =
      selectedItems && selectedItems.length > 0
        ? selectedItems
        : resolveTransactionItems(trx, parts);

    const matchedItems: LabelQueueItem[] = sourceItems.map((snap, idx) => {
      const masterMatch = parts.find(
        (p) =>
          p.stockCode.toLowerCase() === snap.stockCode.toLowerCase() ||
          p.partNumber.toLowerCase() === snap.partNumber.toLowerCase()
      );
      const effectiveWh = isAdmin
        ? normalizeWarehouseCode(snap.warehouse || trxWarehouse)
        : userWarehouse;

      return {
        queueId: `reprint-${Date.now()}-${idx}-${Math.random()
          .toString(36)
          .slice(2, 5)}`,
        stockCode: snap.stockCode || masterMatch?.stockCode || trx.primaryPartNumber,
        stockClass:
          (snap.stockClass && snap.stockClass !== '-'
            ? snap.stockClass
            : masterMatch?.stockClass || trx.stockClass || '-'
          ).toUpperCase(),
        partNumber: snap.partNumber || masterMatch?.partNumber || snap.stockCode,
        partName: snap.partName || masterMatch?.partName || trx.primaryPartName,
        category: masterMatch?.category || 'PT Antang Gunung Meratus',
        unit: (snap.unit || masterMatch?.unit || trx.unit || 'PCS').toUpperCase(),
        qtyPerLabel: Math.max(1, Math.round(snap.qtyPerLabel || trx.qtyPerLabel || 1)),
        lotNumber: snap.lotNumber || trx.lotNumber || 'DOC-01',
        rackLocation: snap.rackLocation || masterMatch?.rackLocation || trx.rackLocation || 'RAK-A01',
        warehouse: effectiveWh,
        barcodeValue: buildCombinedBarcode(
          snap.stockCode || snap.partNumber || trx.primaryPartNumber,
          effectiveWh
        ),
        prodDate: today,
        qcStatus: snap.qcStatus || 'PASSED',
        copies: Math.min(100, Math.max(1, Math.round(snap.copies || 1))),
      };
    });

    setSettings((prev) => ({
      ...prev,
      widthMm: trx.labelWidthMm || 70,
      heightMm: trx.labelHeightMm || 50,
      gapMm: trx.gapMm ?? 3,
    }));
    setQueue(matchedItems);
    setActiveTab('PRINT_STATION');
  };

  const handleDeleteTransaction = async (id: string) => {
    const path = `label_transactions/${id}`;
    try {
      await deleteDoc(doc(db, 'label_transactions', id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  // Bulk Reset Label Transactions (scoped to a specific warehouse or ALL for Admin) using batched Firestore deletes
  const handleResetTransactions = async (
    targetWarehouse: string | 'ALL'
  ): Promise<number> => {
    const isAdmin = activeSession.role === 'ADMIN';
    const userWh = normalizeWarehouseCode(activeSession.warehouseAssigned);
    const effectiveTarget = isAdmin
      ? targetWarehouse === 'ALL'
        ? 'ALL'
        : normalizeWarehouseCode(targetWarehouse)
      : userWh;

    const path = 'label_transactions';
    let totalDeleted = 0;

    try {
      // Collect matching IDs from live state first
      const idsToDelete = new Set<string>(
        transactions
          .filter(
            (t) =>
              effectiveTarget === 'ALL' ||
              extractTransactionWarehouse(t) === effectiveTarget
          )
          .map((t) => t.id)
      );

      // Also scan Firestore (bounded batches) to clean up any older records beyond the 150 live listener limit
      const snap = await getDocs(query(collection(db, path), limit(450)));
      snap.docs.forEach((d) => {
        const data = d.data();
        const docWh = extractTransactionWarehouse({
          warehouse: data.warehouse ? String(data.warehouse) : undefined,
          itemsSummary: String(data.itemsSummary || ''),
          itemsPayload:
            typeof data.itemsPayload === 'string'
              ? data.itemsPayload
              : undefined,
        });
        if (effectiveTarget === 'ALL' || docWh === effectiveTarget) {
          idsToDelete.add(d.id);
        }
      });

      const idList = Array.from(idsToDelete);
      if (idList.length === 0) return 0;

      // Commit in Firestore writeBatch chunks (<= 400 ops per batch)
      const BATCH_SIZE = 400;
      for (let i = 0; i < idList.length; i += BATCH_SIZE) {
        const chunk = idList.slice(i, i + BATCH_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((docId) => {
          batch.delete(doc(db, path, docId));
        });
        await batch.commit();
        totalDeleted += chunk.length;
      }

      // Immediately sync local state & localStorage cache
      setTransactions((prev) => {
        const deletedSet = new Set(idList);
        const remaining = prev.filter((t) => !deletedSet.has(t.id));
        try {
          localStorage.setItem('AGM_LOCAL_TRX_CACHE', JSON.stringify(remaining));
        } catch {
          // Ignore quota error
        }
        return remaining;
      });

      return totalDeleted;
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
      return totalDeleted;
    }
  };

  // 4. Live Firestore Subscriptions for Shared Company RBAC Permissions & Staff Accounts (Auto-connected on every browser)
  useEffect(() => {
    if (!authReady) return;

    setCloudStaffLoading(true);
    const configPath = 'rbac_configs';
    const qConfig = query(collection(db, configPath), limit(20));
    const unsubConfig = onSnapshot(
      qConfig,
      (snap) => {
        if (!snap.empty) {
          const preferred =
            snap.docs.find((d) => d.id === 'rbac_shared_agm') || snap.docs[0];
          const d = preferred.data();
          const loadedPerms: RolePermissionMatrix = {
            canPrintLabels: Boolean(d.canPrintLabels ?? true),
            canUploadExcelQueue: Boolean(d.canUploadExcelQueue ?? true),
            canChangeThermalSettings: Boolean(d.canChangeThermalSettings ?? true),
            canViewMasterParts: Boolean(d.canViewMasterParts ?? true),
            canCreateMasterPart: Boolean(d.canCreateMasterPart ?? false),
            canEditMasterPart: Boolean(d.canEditMasterPart ?? false),
            canDeleteMasterPart: Boolean(d.canDeleteMasterPart ?? false),
            canViewTransactions: Boolean(d.canViewTransactions ?? true),
            canDeleteTransactions: Boolean(d.canDeleteTransactions ?? false),
          };
          setStoremanPermissions(loadedPerms);
          try {
            localStorage.setItem(
              'AGM_STOREMAN_PERMISSIONS',
              JSON.stringify(loadedPerms)
            );
          } catch {
            // Ignore quota error
          }
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, configPath)
    );

    const staffPath = 'staff_accounts';
    const qStaff = query(collection(db, staffPath), limit(200));
    const unsubStaff = onSnapshot(
      qStaff,
      (snap) => {
        setCloudStaffLoading(false);
        let resetMap: Record<string, boolean> = {};
        try {
          const rawMap = localStorage.getItem('AGM_FORCE_RESET_MAP');
          if (rawMap) resetMap = JSON.parse(rawMap) as Record<string, boolean>;
        } catch {
          // Ignore
        }

        // Deduplicate by username (keep the most recently updated Firestore doc if legacy duplicates exist)
        const byUsername = new Map<string, StaffAccountRecord>();
        for (const docSnap of snap.docs) {
          const d = docSnap.data();
          const uname = String(d.username || '').trim();
          if (!uname) continue;
          const unameLower = uname.toLowerCase();
          const parsedRole: UserRole =
            d.role === 'ADMIN' ? 'ADMIN' : 'STOREMAN';
          const rec: StaffAccountRecord = {
            id: docSnap.id,
            username: uname,
            fullName: String(d.fullName || ''),
            role: parsedRole,
            pinCode: String(d.pinCode || '1234'),
            warehouseAssigned: normalizeAssignedWarehouse(
              String(d.warehouseAssigned || 'LBR1'),
              parsedRole
            ),
            active: Boolean(d.active ?? true),
            mustResetPassword:
              typeof d.mustResetPassword === 'boolean'
                ? d.mustResetPassword
                : Boolean(resetMap[unameLower]),
            activeSessionToken:
              typeof d.activeSessionToken === 'string' && d.activeSessionToken
                ? d.activeSessionToken
                : undefined,
            ownerId: String(d.ownerId || ''),
            createdAt: d.createdAt,
            updatedAt: d.updatedAt,
          };

          const prevRec = byUsername.get(unameLower);
          if (!prevRec) {
            byUsername.set(unameLower, rec);
          } else {
            const prevTs = prevRec.updatedAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER;
            const curTs = docSnap.metadata.hasPendingWrites
              ? Number.MAX_SAFE_INTEGER
              : rec.updatedAt?.toMillis?.() ?? 0;
            if (curTs >= prevTs) {
              byUsername.set(unameLower, rec);
            }
          }
        }

        const cloudStaff = Array.from(byUsername.values());

        // One-time auto-push: if this browser had local custom accounts created while offline, sync them up to Firestore
        if (!syncedLocalStaffOnceRef.current) {
          syncedLocalStaffOnceRef.current = true;
          try {
            const rawLocal = localStorage.getItem('AGM_STAFF_ACCOUNTS');
            if (rawLocal) {
              const localList = JSON.parse(rawLocal) as StaffAccountRecord[];
              const missingInCloud = localList.filter(
                (loc) =>
                  loc.id &&
                  !loc.id.startsWith('default-') &&
                  !byUsername.has(loc.username.toLowerCase())
              );
              for (const loc of missingInCloud) {
                const safePin =
                  (loc.pinCode || '1234').trim().slice(0, 20).length >= 4
                    ? (loc.pinCode || '1234').trim().slice(0, 20)
                    : '1234';
                void setDoc(
                  doc(db, 'staff_accounts', loc.id),
                  {
                    username: (loc.username || 'user').trim().slice(0, 50),
                    fullName: (loc.fullName || 'Petugas AGM').trim().slice(0, 80),
                    role: loc.role === 'ADMIN' ? 'ADMIN' : 'STOREMAN',
                    pinCode: safePin,
                    warehouseAssigned: normalizeAssignedWarehouse(
                      loc.warehouseAssigned,
                      loc.role === 'ADMIN' ? 'ADMIN' : 'STOREMAN'
                    ),
                    active: Boolean(loc.active ?? true),
                    mustResetPassword: Boolean(loc.mustResetPassword ?? false),
                    ownerId: effectiveOwnerId,
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  },
                  { merge: true }
                );
              }
            }
          } catch {
            // Ignore local parse errors
          }
        }

        const merged = [
          ...DEFAULT_STAFF_ACCOUNTS.filter(
            (def) => !byUsername.has(def.username.toLowerCase())
          ),
          ...cloudStaff,
        ];
        staffAccountsRef.current = merged;
        setStaffAccounts(merged);
        try {
          localStorage.setItem('AGM_STAFF_ACCOUNTS', JSON.stringify(merged));
        } catch {
          // Ignore
        }
      },
      (err) => {
        setCloudStaffLoading(false);
        handleFirestoreError(err, OperationType.LIST, staffPath);
      }
    );

    return () => {
      unsubConfig();
      unsubStaff();
    };
  }, [authReady]);

  // Ensure browser tab favicon & title are always set
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = 'Label Pro — 70x50mm Thermal Label & Master Part System';
    const existingIcons = document.querySelectorAll("link[rel*='icon']");
    if (existingIcons.length === 0) {
      const link = document.createElement('link');
      link.rel = 'icon';
      link.type = 'image/svg+xml';
      link.href = '/favicon.svg';
      document.head.appendChild(link);
    } else {
      existingIcons.forEach((el) => {
        const linkEl = el as HTMLLinkElement;
        if (!linkEl.href || !linkEl.href.includes('favicon.svg')) {
          linkEl.type = 'image/svg+xml';
          linkEl.href = '/favicon.svg';
        }
      });
    }
  }, []);

  const parseSessionTokenTimestamp = (token?: string): number => {
    if (!token || !token.startsWith('sess_')) return 0;
    const parts = token.split('_');
    const ts = Number(parts[1] || 0);
    return Number.isFinite(ts) ? ts : 0;
  };

  const syncAccountSessionTokenToCloud = async (
    username: string,
    newToken: string
  ) => {
    const unameLower = username.toLowerCase();
    const latestAccounts = staffAccountsRef.current;
    const targetAcc =
      latestAccounts.find((a) => a.username.toLowerCase() === unameLower) ||
      DEFAULT_STAFF_ACCOUNTS.find(
        (a) => a.username.toLowerCase() === unameLower
      );
    if (!targetAcc) return;

    const safeUname = unameLower.replace(/[^a-z0-9]/g, '').slice(0, 24) || 'user';
    // Shared deterministic doc ID across all browsers/devices (no per-UID suffix)
    const docId =
      targetAcc.id && !targetAcc.id.startsWith('default-')
        ? targetAcc.id
        : `staff_def_${safeUname}`;

    const path = `staff_accounts/${docId}`;
    const docRef = doc(db, 'staff_accounts', docId);
    const tokenPayload = {
      activeSessionToken: newToken.slice(0, 120),
      updatedAt: serverTimestamp(),
    };

    try {
      // Targeted updateDoc ONLY touches activeSessionToken & updatedAt so it can NEVER overwrite pinCode or mustResetPassword
      await updateDoc(docRef, tokenPayload);
    } catch (updateErr) {
      const code =
        typeof updateErr === 'object' &&
        updateErr !== null &&
        'code' in updateErr
          ? String((updateErr as { code?: unknown }).code)
          : '';
      // If this default account does not have a Firestore doc yet, create it cleanly from the latest ref state
      if (code === 'not-found' || targetAcc.id.startsWith('default-')) {
        const freshAcc =
          staffAccountsRef.current.find(
            (a) => a.username.toLowerCase() === unameLower
          ) || targetAcc;
        const rawPin = (freshAcc.pinCode || '1234').trim().slice(0, 20);
        const validPin = rawPin.length >= 4 ? rawPin : '1234';
        const validUsername =
          (freshAcc.username || 'admin').trim().slice(0, 50) || 'admin';
        const validFullName =
          (freshAcc.fullName || 'Petugas Gudang AGM').trim().slice(0, 80) ||
          'Petugas Gudang AGM';
        const validRole: UserRole =
          freshAcc.role === 'ADMIN' ? 'ADMIN' : 'STOREMAN';
        const validWarehouse = normalizeAssignedWarehouse(
          freshAcc.warehouseAssigned,
          validRole
        );
        try {
          await setDoc(
            docRef,
            {
              username: validUsername,
              fullName: validFullName,
              role: validRole,
              pinCode: validPin,
              warehouseAssigned: validWarehouse,
              active: Boolean(freshAcc.active ?? true),
              mustResetPassword: Boolean(freshAcc.mustResetPassword ?? false),
              activeSessionToken: newToken.slice(0, 120),
              ownerId: effectiveOwnerId,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (setErr) {
          handleFirestoreError(setErr, OperationType.WRITE, path);
        }
      } else {
        handleFirestoreError(updateErr, OperationType.UPDATE, path);
      }
    }
  };

  const handleSwitchSession = (
    session: ActiveStaffSession,
    preserveCurrentToken?: boolean
  ) => {
    const now = Date.now();
    const newToken =
      preserveCurrentToken && currentDeviceTokenRef.current
        ? currentDeviceTokenRef.current
        : `sess_${now}_${Math.random().toString(36).slice(2, 10)}`;

    currentDeviceTokenRef.current = newToken;
    lastActivityRef.current = now;
    setRemainingIdleSeconds(300);
    setLogoutNotice(null);
    setQueue([]);

    const sessionWithToken: ActiveStaffSession = {
      ...session,
      warehouseAssigned: normalizeAssignedWarehouse(
        session.warehouseAssigned,
        session.role
      ),
      sessionToken: newToken,
    };

    setActiveSession(sessionWithToken);
    setIsAuthenticated(true);

    const unameLower = session.username.toLowerCase();

    setStaffAccounts((prev) => {
      const next = prev.map((acc) =>
        acc.username.toLowerCase() === unameLower
          ? { ...acc, activeSessionToken: newToken }
          : acc
      );
      staffAccountsRef.current = next;
      try {
        localStorage.setItem('AGM_STAFF_ACCOUNTS', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });

    try {
      sessionStorage.setItem('AGM_DEVICE_SESSION_TOKEN', newToken);
      localStorage.setItem(
        'AGM_ACTIVE_STAFF_SESSION',
        JSON.stringify(sessionWithToken)
      );
      localStorage.setItem('AGM_IS_AUTHENTICATED_V1', 'true');
      localStorage.setItem('AGM_LAST_ACTIVITY_TS', String(now));

      const rawTokens = localStorage.getItem('AGM_ACCOUNT_ACTIVE_TOKENS');
      const tokenMap: Record<string, string> = rawTokens
        ? (JSON.parse(rawTokens) as Record<string, string>)
        : {};
      tokenMap[unameLower] = newToken;
      localStorage.setItem(
        'AGM_ACCOUNT_ACTIVE_TOKENS',
        JSON.stringify(tokenMap)
      );
    } catch {
      // Ignore
    }

    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const bc = new BroadcastChannel('agm_single_device_session');
        bc.postMessage({
          type: 'SESSION_CLAIMED',
          username: unameLower,
          sessionToken: newToken,
        });
        bc.close();
      }
    } catch {
      // Ignore
    }

    void syncAccountSessionTokenToCloud(session.username, newToken);
  };

  const handleLogoutSession = (reason?: string) => {
    currentDeviceTokenRef.current = '';
    setIsAuthenticated(false);
    setLoginModalOpen(false);
    setQueue([]);
    setLogoutNotice(
      typeof reason === 'string' && reason
        ? reason
        : 'Anda telah berhasil keluar (Logout) dari sesi aplikasi.'
    );
    try {
      sessionStorage.removeItem('AGM_DEVICE_SESSION_TOKEN');
      localStorage.removeItem('AGM_IS_AUTHENTICATED_V1');
      localStorage.removeItem('AGM_LAST_ACTIVITY_TS');
    } catch {
      // Ignore
    }
  };

  // Single-Device Session Enforcement: Auto-Logout if the same account logs in on another device or tab
  useEffect(() => {
    if (!isAuthenticated || isStandalonePrintTab) return;
    const activeUsername = activeSession.username.toLowerCase();
    const myToken = currentDeviceTokenRef.current;
    if (!myToken) return;
    const myTokenTs = parseSessionTokenTimestamp(myToken);

    const checkAndKickIfReplaced = (incomingToken?: string) => {
      if (!incomingToken || incomingToken === myToken) return;
      const incomingTs = parseSessionTokenTimestamp(incomingToken);
      if (incomingTs >= myTokenTs) {
        handleLogoutSession(
          `Akun "${activeSession.username}" baru saja login di perangkat atau tab lain. Sesi pada perangkat ini otomatis keluar (Auto Logout).`
        );
      }
    };

    // 1. Check against Firestore / staffAccounts state updates
    const matchingAccount = staffAccounts.find(
      (a) => a.username.toLowerCase() === activeUsername
    );
    if (matchingAccount?.activeSessionToken) {
      checkAndKickIfReplaced(matchingAccount.activeSessionToken);
    }

    // 2. Listen for cross-tab localStorage changes
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'AGM_ACCOUNT_ACTIVE_TOKENS' && e.newValue) {
        try {
          const map = JSON.parse(e.newValue) as Record<string, string>;
          checkAndKickIfReplaced(map[activeUsername]);
        } catch {
          // Ignore
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);

    // 3. Listen for BroadcastChannel instant session claims
    let bc: BroadcastChannel | null = null;
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        bc = new BroadcastChannel('agm_single_device_session');
        bc.onmessage = (event) => {
          const data = event.data as {
            type?: string;
            username?: string;
            sessionToken?: string;
          };
          if (
            data &&
            data.type === 'SESSION_CLAIMED' &&
            data.username?.toLowerCase() === activeUsername
          ) {
            checkAndKickIfReplaced(data.sessionToken);
          }
        };
      }
    } catch {
      // Ignore
    }

    return () => {
      window.removeEventListener('storage', handleStorageChange);
      if (bc) {
        bc.close();
      }
    };
  }, [
    isAuthenticated,
    isStandalonePrintTab,
    activeSession.username,
    staffAccounts,
  ]);

  // 5-Minute Inactivity Auto-Logout Watcher
  useEffect(() => {
    if (!isAuthenticated || isStandalonePrintTab) return;

    const now = Date.now();
    const savedTs = Number(localStorage.getItem('AGM_LAST_ACTIVITY_TS') || 0);
    lastActivityRef.current = savedTs > 0 && now - savedTs < AUTO_LOGOUT_MS ? savedTs : now;
    try {
      localStorage.setItem('AGM_LAST_ACTIVITY_TS', String(lastActivityRef.current));
    } catch {
      // Ignore
    }

    let lastRecorded = lastActivityRef.current;
    const registerActivity = () => {
      const current = Date.now();
      lastActivityRef.current = current;
      if (current - lastRecorded >= 1000) {
        lastRecorded = current;
        setRemainingIdleSeconds(300);
        try {
          localStorage.setItem('AGM_LAST_ACTIVITY_TS', String(current));
        } catch {
          // Ignore
        }
      }
    };

    const events = [
      'mousemove',
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'click',
    ];
    events.forEach((evt) =>
      window.addEventListener(evt, registerActivity, { passive: true })
    );

    const interval = window.setInterval(() => {
      const elapsed = Date.now() - lastActivityRef.current;
      const secsLeft = Math.max(0, Math.ceil((AUTO_LOGOUT_MS - elapsed) / 1000));
      setRemainingIdleSeconds(secsLeft);
      if (elapsed >= AUTO_LOGOUT_MS) {
        handleLogoutSession(
          'Sesi Anda telah keluar otomatis (Auto Logout) karena tidak ada aktivitas selama 5 menit.'
        );
      }
    }, 1000);

    return () => {
      events.forEach((evt) =>
        window.removeEventListener(evt, registerActivity)
      );
      window.clearInterval(interval);
    };
  }, [isAuthenticated, isStandalonePrintTab, AUTO_LOGOUT_MS]);

  const handleOpenLoginModal = (prefillUsername?: string) => {
    setLoginPrefillUser(prefillUsername || '');
    setLoginModalOpen(true);
  };

  const handleUpdateStoremanPermissions = async (
    updated: RolePermissionMatrix
  ) => {
    if (activeSession.role !== 'ADMIN') return;
    setStoremanPermissions(updated);
    try {
      localStorage.setItem('AGM_STOREMAN_PERMISSIONS', JSON.stringify(updated));
    } catch {
      // Ignore
    }
    const configDocId = 'rbac_shared_agm';
    const path = `rbac_configs/${configDocId}`;
    try {
      await setDoc(doc(db, 'rbac_configs', configDocId), {
        ...updated,
        ownerId: effectiveOwnerId,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  };

  const persistForceResetFlag = (username: string, mustReset: boolean) => {
    try {
      const rawMap = localStorage.getItem('AGM_FORCE_RESET_MAP');
      const map: Record<string, boolean> = rawMap
        ? (JSON.parse(rawMap) as Record<string, boolean>)
        : {};
      if (mustReset) {
        map[username.toLowerCase()] = true;
      } else {
        delete map[username.toLowerCase()];
      }
      localStorage.setItem('AGM_FORCE_RESET_MAP', JSON.stringify(map));
    } catch {
      // Ignore
    }
  };

  const handleCreateStaffAccount = async (input: StaffAccountInput) => {
    if (activeSession.role !== 'ADMIN') return;
    const newId = generateSafeDocId('staff');
    const mustReset = Boolean(input.mustResetPassword);
    const localRecord: StaffAccountRecord = {
      id: newId,
      username: input.username.slice(0, 50),
      fullName: input.fullName.slice(0, 80),
      role: input.role,
      pinCode: input.pinCode.slice(0, 20),
      warehouseAssigned: normalizeAssignedWarehouse(
        input.warehouseAssigned,
        input.role
      ).slice(0, 60),
      active: input.active,
      mustResetPassword: mustReset,
      ownerId: effectiveOwnerId,
    };
    persistForceResetFlag(localRecord.username, mustReset);
    const nextList = [...staffAccountsRef.current, localRecord];
    staffAccountsRef.current = nextList;
    setStaffAccounts(nextList);
    try {
      localStorage.setItem('AGM_STAFF_ACCOUNTS', JSON.stringify(nextList));
    } catch {
      // Ignore
    }

    const path = `staff_accounts/${newId}`;
    try {
      await setDoc(doc(db, 'staff_accounts', newId), {
        username: localRecord.username,
        fullName: localRecord.fullName,
        role: localRecord.role,
        pinCode: localRecord.pinCode,
        warehouseAssigned: localRecord.warehouseAssigned,
        active: localRecord.active,
        mustResetPassword: localRecord.mustResetPassword,
        ownerId: effectiveOwnerId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
    }
  };

  const handleUpdateStaffAccount = async (
    id: string,
    input: StaffAccountInput
  ) => {
    if (activeSession.role !== 'ADMIN') return;
    const mustReset = Boolean(input.mustResetPassword);
    persistForceResetFlag(input.username, mustReset);
    const normalizedWh = normalizeAssignedWarehouse(
      input.warehouseAssigned,
      input.role
    ).slice(0, 60);
    const safeUname =
      input.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) ||
      'user';
    const targetDocId = id.startsWith('default-')
      ? `staff_def_${safeUname}`
      : id;

    const currentList = staffAccountsRef.current;
    const prevTarget = currentList.find((a) => a.id === id);
    const nextList = currentList.map((acc) =>
      acc.id === id
        ? {
            ...acc,
            id: targetDocId,
            username: input.username.slice(0, 50),
            fullName: input.fullName.slice(0, 80),
            role: input.role,
            pinCode: input.pinCode.slice(0, 20),
            warehouseAssigned: normalizedWh,
            active: input.active,
            mustResetPassword: mustReset,
          }
        : acc
    );
    staffAccountsRef.current = nextList;
    setStaffAccounts(nextList);
    try {
      localStorage.setItem('AGM_STAFF_ACCOUNTS', JSON.stringify(nextList));
    } catch {
      // Ignore
    }

    const path = `staff_accounts/${targetDocId}`;
    try {
      await setDoc(
        doc(db, 'staff_accounts', targetDocId),
        {
          username: input.username.slice(0, 50),
          fullName: input.fullName.slice(0, 80),
          role: input.role,
          pinCode: input.pinCode.slice(0, 20),
          warehouseAssigned: normalizedWh,
          active: input.active,
          mustResetPassword: mustReset,
          ownerId: effectiveOwnerId,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }

    if (
      activeSession.username.toLowerCase() === input.username.toLowerCase() ||
      prevTarget?.username.toLowerCase() ===
        activeSession.username.toLowerCase()
    ) {
      handleSwitchSession(
        {
          username: input.username,
          fullName: input.fullName,
          role: input.role,
          warehouseAssigned: normalizedWh,
          authMode: activeSession.authMode,
        },
        true
      );
    }
  };

  const handleResetStaffPassword = async (
    id: string,
    newPassword: string,
    mustResetOnNextLogin: boolean,
    verifiedSelfCredentialReset: boolean = false
  ) => {
    const currentList = staffAccountsRef.current;
    const target = currentList.find((a) => a.id === id);
    if (!target) {
      throw new Error('Data akun tidak ditemukan saat menyimpan password baru.');
    }
    // Allow Admin, active self, accounts marked mustResetPassword, or credential-verified self-reset from Login Screen
    const isSelf =
      target.username.toLowerCase() === activeSession.username.toLowerCase();
    if (
      !verifiedSelfCredentialReset &&
      activeSession.role !== 'ADMIN' &&
      !isSelf &&
      !target.mustResetPassword
    ) {
      throw new Error('Anda tidak memiliki izin untuk mengubah password akun ini.');
    }

    const cleanPass = newPassword.trim().slice(0, 20);
    persistForceResetFlag(target.username, mustResetOnNextLogin);

    const safeUname =
      target.username.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24) ||
      'user';
    const targetDocId = id.startsWith('default-')
      ? `staff_def_${safeUname}`
      : id;

    const nextList = currentList.map((acc) =>
      acc.id === id ||
      acc.username.toLowerCase() === target.username.toLowerCase()
        ? {
            ...acc,
            id: targetDocId,
            pinCode: cleanPass,
            mustResetPassword: mustResetOnNextLogin,
          }
        : acc
    );
    staffAccountsRef.current = nextList;
    setStaffAccounts(nextList);
    try {
      localStorage.setItem('AGM_STAFF_ACCOUNTS', JSON.stringify(nextList));
    } catch {
      // Ignore
    }

    const path = `staff_accounts/${targetDocId}`;
    try {
      await setDoc(
        doc(db, 'staff_accounts', targetDocId),
        {
          username: target.username.slice(0, 50),
          fullName: target.fullName.slice(0, 80),
          role: target.role,
          pinCode: cleanPass,
          warehouseAssigned: normalizeAssignedWarehouse(
            target.warehouseAssigned,
            target.role
          ),
          active: Boolean(target.active ?? true),
          mustResetPassword: mustResetOnNextLogin,
          ownerId: effectiveOwnerId,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  };

  const handleCompleteFirstLoginReset = async (
    accountId: string,
    newPassword: string
  ) => {
    await handleResetStaffPassword(accountId, newPassword, false, true);
  };

  const handleDeleteStaffAccount = async (id: string) => {
    if (activeSession.role !== 'ADMIN') return;
    const nextList = staffAccounts.filter((acc) => acc.id !== id);
    setStaffAccounts(nextList);
    try {
      localStorage.setItem('AGM_STAFF_ACCOUNTS', JSON.stringify(nextList));
    } catch {
      // Ignore
    }
    if (id.startsWith('default-')) return;
    const path = `staff_accounts/${id}`;
    try {
      await deleteDoc(doc(db, 'staff_accounts', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  // Expand queue into individual stickers for the dedicated @media print sheet
  const printStickers: {
    item: LabelQueueItem;
    copyNumber: number;
    totalCopies: number;
  }[] = [];

  for (const item of queue) {
    const safeCopies = Math.min(100, Math.max(1, item.copies));
    for (let c = 1; c <= safeCopies; c++) {
      printStickers.push({
        item,
        copyNumber: c,
        totalCopies: safeCopies,
      });
    }
  }

  const effectivePrintHeightMm =
    settings.printGapMode === 'VISUAL_GAP_FEED'
      ? settings.heightMm + settings.gapMm
      : settings.heightMm;

  const pageSizeCss =
    settings.printOrientationMode === 'LANDSCAPE_70X50_LOCKED'
      ? `size: ${settings.widthMm}mm ${effectivePrintHeightMm}mm;`
      : settings.printOrientationMode === 'LANDSCAPE_ROTATE_90'
      ? `size: ${effectivePrintHeightMm}mm ${settings.widthMm}mm;`
      : `size: landscape;`;

  if (isStandalonePrintTab) {
    return (
      <div className="min-h-screen flex flex-col bg-slate-200 text-slate-900">
        <style>
          {`
            @media print {
              @page {
                ${pageSizeCss}
                margin: 0mm !important;
              }
            }
          `}
        </style>

        {/* Top Control Bar in Standalone Print Window (Hidden when printing) */}
        <div className="no-print bg-slate-900 text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4 shadow-md sticky top-0 z-40">
          <div>
            <div className="text-sm font-bold">
              Jendela Cetak Langsung PT Antang Gunung Meratus ({settings.widthMm}×{settings.heightMm}mm Landscape · {printStickers.length} Keping Label)
            </div>
            <div className="text-xs text-slate-300 mt-0.5">
              Dialog print Windows terbuka otomatis. Jika tertutup, klik tombol biru di sebelah kanan atau tekan <strong>Ctrl + P</strong>.
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={settings.printOrientationMode}
              onChange={(e) =>
                setSettings({
                  ...settings,
                  printOrientationMode:
                    e.target.value as ThermalLabelSettings['printOrientationMode'],
                })
              }
              className="px-3 py-2 text-xs font-semibold bg-slate-800 text-white border border-slate-700 rounded-lg"
            >
              <option value="LANDSCAPE_AUTO">Orientasi: Landscape Default</option>
              <option value="LANDSCAPE_70X50_LOCKED">
                Ukuran: Kunci {settings.widthMm}×{settings.heightMm}mm Landscape
              </option>
              <option value="LANDSCAPE_ROTATE_90">
                Putar 90° (Untuk Roll Portrait {settings.heightMm}×{settings.widthMm}mm)
              </option>
            </select>

            <button
              type="button"
              onClick={() => {
                window.focus();
                window.print();
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-bold text-white bg-blue-600 rounded-lg hover:bg-blue-500 transition-colors cursor-pointer shadow-sm"
            >
              <Printer className="w-4 h-4" />
              Buka Dialog Print Windows (Ctrl + P)
            </button>

            <button
              type="button"
              onClick={() => window.close()}
              className="px-3.5 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              Tutup Tab
            </button>
          </div>
        </div>

        {/* Visual Screen Preview of Stickers inside the Print Tab */}
        <div className="no-print flex-1 p-6 flex flex-col items-center gap-4">
          {printStickers.map((entry, idx) => (
            <div
              key={`screen-tab-${entry.item.queueId}-${entry.copyNumber}-${idx}`}
              className="bg-white shadow-md rounded-[4px] overflow-hidden"
            >
              <ThermalLabel70x50
                item={entry.item}
                settings={settings}
                copyNumber={entry.copyNumber}
                totalCopies={entry.totalCopies}
                transactionCode={lastTransactionCode}
              />
            </div>
          ))}
        </div>

        {/* Dedicated Print Sheet for @media print */}
        <div id="thermal-print-sheet" className="print-only-sheet">
          {printStickers.map((entry, idx) => {
            const isRotated90 =
              settings.printOrientationMode === 'LANDSCAPE_ROTATE_90';

            return (
              <div
                key={`print-tab-${entry.item.queueId}-${entry.copyNumber}-${idx}`}
                className="thermal-print-page"
                style={
                  isRotated90
                    ? {
                        width: `${effectivePrintHeightMm}mm`,
                        height: `${settings.widthMm}mm`,
                        position: 'relative',
                        overflow: 'hidden',
                      }
                    : {
                        width: `${settings.widthMm}mm`,
                        height: `${effectivePrintHeightMm}mm`,
                        paddingBottom:
                          settings.printGapMode === 'VISUAL_GAP_FEED'
                            ? `${settings.gapMm}mm`
                            : '0mm',
                      }
                }
              >
                <div
                  style={
                    isRotated90
                      ? {
                          width: `${settings.widthMm}mm`,
                          height: `${settings.heightMm}mm`,
                          position: 'absolute',
                          top: '0mm',
                          left: `${settings.heightMm}mm`,
                          transformOrigin: 'top left',
                          transform: 'rotate(90deg)',
                        }
                      : undefined
                  }
                >
                  <ThermalLabel70x50
                    item={entry.item}
                    settings={settings}
                    copyNumber={entry.copyNumber}
                    totalCopies={entry.totalCopies}
                    transactionCode={lastTransactionCode}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <StaffLoginScreen
        staffAccounts={staffAccounts}
        onLoginSuccess={handleSwitchSession}
        onCompleteFirstLoginReset={handleCompleteFirstLoginReset}
        logoutNotice={logoutNotice}
        cloudUserEmail={user?.email || null}
        cloudStaffLoading={cloudStaffLoading}
        onConnectCloudDatabase={handleSignIn}
        cloudAuthError={authError}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Dynamic @page rule defaulting to Landscape orientation when printing */}
      <style>
        {`
          @media print {
            @page {
              ${pageSizeCss}
              margin: 0mm !important;
            }
          }
        `}
      </style>

      {/* Responsive Top Bar (hidden during print) */}
      <header className="no-print bg-white border-b border-slate-200 px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-y-3 gap-x-6">
        {/* Zone 1: Brand wordmark with Web Logo */}
        <a
          href="#print-station"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('PRINT_STATION');
          }}
          className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
        >
          <img
            src="/favicon.svg"
            alt="Label Pro Logo"
            className="w-7 h-7 rounded-lg shadow-xs shrink-0"
          />
          <span>Label Pro</span>
        </a>

        {/* Zone 2: Navigation links (wraps cleanly on smaller screens so nothing is hidden) */}
        <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm font-medium text-slate-600">
          <a
            href="#print-station"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('PRINT_STATION');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap py-1 ${
              activeTab === 'PRINT_STATION'
                ? 'text-slate-900 font-semibold underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Cetak Label 70x50
          </a>

          <a
            href="#master-part"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('MASTER_PART');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap py-1 ${
              activeTab === 'MASTER_PART'
                ? 'text-slate-900 font-semibold underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Master Part (
            {(activeSession.role === 'ADMIN'
              ? parts.length
              : parts.filter(
                  (p) =>
                    normalizeWarehouseCode(p.warehouse || p.supplier) ===
                    normalizeWarehouseCode(activeSession.warehouseAssigned)
                ).length
            ).toLocaleString('id-ID')}
            )
          </a>

          <a
            href="#transactions"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('TRANSACTIONS');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap py-1 ${
              activeTab === 'TRANSACTIONS'
                ? 'text-slate-900 font-semibold underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            Transaksi Label (
            {(activeSession.role === 'ADMIN' &&
            isAllWarehousesAssignment(activeSession.warehouseAssigned)
              ? transactions.length
              : transactions.filter(
                  (t) =>
                    extractTransactionWarehouse(t) ===
                    normalizeWarehouseCode(activeSession.warehouseAssigned)
                ).length
            ).toLocaleString('id-ID')}
            )
          </a>

          <a
            href="#access-control"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('ACCESS_CONTROL');
            }}
            className={`hover:text-slate-900 transition-colors whitespace-nowrap py-1 ${
              activeTab === 'ACCESS_CONTROL'
                ? 'text-slate-900 font-semibold underline underline-offset-8 decoration-2 decoration-blue-600'
                : ''
            }`}
          >
            {activeSession.role === 'ADMIN'
              ? `Login & Hak Akses (${activeSession.role})`
              : 'Reset Password'}
          </a>
        </nav>

        {/* Zone 3: Active Role, 5-Min Auto-Logout Timer & Logout Button */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <span
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-mono font-semibold rounded-lg border tabular-nums ${
              remainingIdleSeconds <= 60
                ? 'bg-red-50 text-red-700 border-red-200 animate-pulse'
                : 'bg-slate-100 text-slate-600 border-slate-200'
            }`}
            title="Otomatis keluar (Auto Logout) jika tidak ada aktivitas selama 5 menit"
          >
            Auto Logout:{' '}
            {String(Math.floor(remainingIdleSeconds / 60)).padStart(2, '0')}:
            {String(remainingIdleSeconds % 60).padStart(2, '0')}
          </span>

          <button
            type="button"
            onClick={() => handleOpenLoginModal()}
            className={`inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeSession.role === 'ADMIN'
                ? 'bg-slate-900 text-white hover:bg-slate-800'
                : 'bg-amber-500 text-slate-950 hover:bg-amber-400'
            }`}
            title="Klik untuk ganti akun login dengan Username & Password"
          >
            <KeyRound className="w-3.5 h-3.5" />
            {activeSession.role}: {activeSession.username}
          </button>

          <button
            type="button"
            onClick={() => handleLogoutSession()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Keluar dari sesi login saat ini"
          >
            <LogOut className="w-3.5 h-3.5" />
            Logout
          </button>
        </div>
      </header>

      {/* Main Content Container (hidden during print) */}
      <main className="no-print flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-6 py-5 space-y-5 overflow-x-hidden">
        {/* Role & Session Callout Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs min-w-0">
            <span
              className={`px-2.5 py-1 font-mono font-bold rounded-md shrink-0 ${
                activeSession.role === 'ADMIN'
                  ? 'bg-slate-900 text-white'
                  : 'bg-amber-100 text-amber-900 border border-amber-300'
              }`}
            >
              ROLE: {activeSession.role}
            </span>
            <div className="text-slate-600 break-words">
              Petugas Aktif: <strong className="text-slate-900">{activeSession.fullName}</strong> (Warehouse: <strong className="font-mono text-slate-900">{activeSession.warehouseAssigned}</strong>) ·{' '}
              {activeSession.role === 'ADMIN'
                ? 'Akses Penuh (Dapat mengatur hak akses Storeman & Master Part)'
                : 'Akses Operasional Storeman (Sesuai izin yang diatur Admin)'}
              {authError && (
                <span className="block text-red-600 mt-1">{authError}</span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('ACCESS_CONTROL')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer"
            >
              <Shield className="w-3.5 h-3.5" />
              {activeSession.role === 'ADMIN'
                ? 'Atur Hak Akses'
                : 'Reset / Ganti Password'}
            </button>

            <button
              type="button"
              onClick={() => handleLogoutSession()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Logout ({String(Math.floor(remainingIdleSeconds / 60)).padStart(2, '0')}:{String(remainingIdleSeconds % 60).padStart(2, '0')})
            </button>
          </div>
        </div>

        {activeTab === 'PRINT_STATION' && (
          <BatchPrintWorkspace
            parts={parts}
            queue={queue}
            setQueue={setQueue}
            settings={settings}
            setSettings={setSettings}
            onExecutePrintAndSaveTransaction={handleExecutePrintAndSaveTransaction}
            permissions={activePermissions}
            activeSession={activeSession}
            availableWarehouses={availableWarehouses}
            transactionsCount={transactions.length}
          />
        )}

        {activeTab === 'MASTER_PART' && (
          <MasterPartView
            parts={parts}
            loading={partsLoading}
            onCreatePart={handleCreatePart}
            onUpdatePart={handleUpdatePart}
            onDeletePart={handleDeletePart}
            onBulkCreateParts={handleBulkCreateParts}
            onClearAllParts={handleClearAllParts}
            onAddPartsToPrintQueue={handleAddPartsToPrintQueue}
            permissions={activePermissions}
            activeRole={activeSession.role}
            activeSession={activeSession}
            availableWarehouses={availableWarehouses}
            cloudUserEmail={user?.email || null}
            cloudCatalogItemCount={cloudCatalogMeta?.totalItems ?? null}
            cloudSyncing={cloudPartsSyncing}
            cloudSyncMessage={cloudPartsSyncMessage}
            onSyncAllPartsToCloud={handleSyncAllPartsToCloud}
            onConnectCloudDatabase={handleSignIn}
          />
        )}

        {activeTab === 'TRANSACTIONS' && (
          <TransactionHistoryView
            transactions={transactions}
            parts={parts}
            activeSession={activeSession}
            loading={transactionsLoading}
            onReprintTransaction={handleReprintTransaction}
            onDeleteTransaction={handleDeleteTransaction}
            onResetTransactions={handleResetTransactions}
            onNavigateToPrintStation={() => setActiveTab('PRINT_STATION')}
            permissions={activePermissions}
          />
        )}

        {activeTab === 'ACCESS_CONTROL' && (
          <AccessControlView
            activeSession={activeSession}
            storemanPermissions={storemanPermissions}
            onUpdateStoremanPermissions={handleUpdateStoremanPermissions}
            staffAccounts={staffAccounts}
            onCreateStaffAccount={handleCreateStaffAccount}
            onUpdateStaffAccount={handleUpdateStaffAccount}
            onDeleteStaffAccount={handleDeleteStaffAccount}
            onResetStaffPassword={handleResetStaffPassword}
            onOpenLoginModal={handleOpenLoginModal}
            onLogoutSession={handleLogoutSession}
            googleUserEmail={user?.email}
            onConnectCloudDatabase={handleSignIn}
          />
        )}
      </main>

      <StaffLoginModal
        isOpen={loginModalOpen}
        onClose={() => setLoginModalOpen(false)}
        staffAccounts={staffAccounts}
        activeSession={activeSession}
        onSelectSession={handleSwitchSession}
        onCompleteFirstLoginReset={handleCompleteFirstLoginReset}
        initialUsername={loginPrefillUser}
      />

      {/* Clean Minimal Footer (hidden during print) */}
      <footer className="no-print border-t border-slate-200 bg-white px-6 py-4 text-xs text-slate-500 flex flex-col sm:flex-row items-center justify-between gap-2">
        <div>
          Label Pro · Sistem Cetak Label Thermal {settings.widthMm}×{settings.heightMm}mm (Gap {settings.gapMm}mm)
        </div>
        <div className="font-mono tabular-nums">
          Total Antrean Aktif: {queue.length} Item · {printStickers.length} Keping Label
        </div>
      </footer>

      {/* DEDICATED PRINT-ONLY THERMAL LABEL SHEET (Visible ONLY during window.print()) */}
      <div id="thermal-print-sheet" className="print-only-sheet">
        {printStickers.map((entry, idx) => {
          const isRotated90 =
            settings.printOrientationMode === 'LANDSCAPE_ROTATE_90';

          return (
            <div
              key={`print-${entry.item.queueId}-${entry.copyNumber}-${idx}`}
              className="thermal-print-page"
              style={
                isRotated90
                  ? {
                      width: `${effectivePrintHeightMm}mm`,
                      height: `${settings.widthMm}mm`,
                      position: 'relative',
                      overflow: 'hidden',
                    }
                  : {
                      width: `${settings.widthMm}mm`,
                      height: `${effectivePrintHeightMm}mm`,
                      paddingBottom:
                        settings.printGapMode === 'VISUAL_GAP_FEED'
                          ? `${settings.gapMm}mm`
                          : '0mm',
                    }
              }
            >
              <div
                style={
                  isRotated90
                    ? {
                        width: `${settings.widthMm}mm`,
                        height: `${settings.heightMm}mm`,
                        position: 'absolute',
                        top: '0mm',
                        left: `${settings.heightMm}mm`,
                        transformOrigin: 'top left',
                        transform: 'rotate(90deg)',
                      }
                    : undefined
                }
              >
                <ThermalLabel70x50
                  item={entry.item}
                  settings={settings}
                  copyNumber={entry.copyNumber}
                  totalCopies={entry.totalCopies}
                  transactionCode={lastTransactionCode}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
