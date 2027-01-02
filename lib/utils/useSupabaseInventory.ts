import { useState, useEffect, useCallback, useRef, type SetStateAction } from 'react';
import { CardInventory, TargetWatchlist } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { isDemoMode } from '../supabase';
import { DEMO_USER_ID, isActiveDemoSession, isPublicDemoSession } from '../demoSession';
import { seedDemoCollectorTape } from '../analytics/demoTape';
import { showToast } from './toast';
import {
  fetchCards,
  fetchTargets,
  upsertCard,
  deleteCard as deleteCardFromDb,
  upsertTarget,
  deleteTarget as deleteTargetFromDb,
  bulkUpsertCards,
  bulkUpsertTargets,
} from '../supabaseData';
import { migrateToSupabase, needsMigration } from './migration';
import { logAuditEvent } from './auditLog';
import { logger } from '../logger';
import { enqueueJob, processAllJobs } from './jobQueue';
import { incrementCounter, recordMetric } from './telemetryService';
import { store } from '../dal/syncStore';

const STORAGE_KEY = 'cardx_inventory';
const TARGETS_KEY = 'cardx_targets';
const SYNC_META_KEY = 'cardx_sync_meta';

type TargetDraft = Omit<TargetWatchlist, 'id' | 'createdAt' | 'status'>;

function isTargetWatchlist(value: TargetDraft | TargetWatchlist): value is TargetWatchlist {
    const maybe = value as TargetWatchlist;
    return typeof maybe.id === 'string' && typeof maybe.createdAt === 'string' && typeof maybe.status === 'string';
}

export function coerceTargetWatchlist(value: TargetDraft | TargetWatchlist): TargetWatchlist {
    if (isTargetWatchlist(value)) return value;
    const id = (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
        ? crypto.randomUUID()
        : Math.random().toString(36).substring(2, 11);
    return {
        ...value,
        id,
        status: 'active',
        createdAt: new Date().toISOString(),
    };
}

export interface SyncMeta {
    lastSyncTime: string | null;
    totalValue: number;
    assetCount: number;
}

export type InventorySyncStatus =
    | 'loading'
    | 'migrating'
    | 'local'
    | 'synced'
    | 'retrying'
    | 'offline'
    | 'error';

function readLocalRows<T>(key: string): T[] {
    const parsed = store.get<T[]>(key, []);
    return Array.isArray(parsed) ? parsed : [];
}

function readLocalMeta(): SyncMeta | null {
    if (!store.has(SYNC_META_KEY)) return null;
    const parsedMeta: unknown = store.get<unknown>(SYNC_META_KEY, null);
    if (
        parsedMeta !== null &&
        typeof parsedMeta === 'object' &&
        'totalValue' in parsedMeta &&
        'assetCount' in parsedMeta &&
        typeof (parsedMeta as Record<string, unknown>).totalValue === 'number' &&
        typeof (parsedMeta as Record<string, unknown>).assetCount === 'number'
    ) {
        return parsedMeta as SyncMeta;
    }
    logger.warn('Discarding malformed syncMeta from localStorage');
    return null;
}

function calculateSyncMeta(inventory: CardInventory[], lastSyncTime: string | null): SyncMeta {
    return {
        lastSyncTime,
        totalValue: inventory.reduce((sum, card) => sum + (card.currentValue || 0), 0),
        assetCount: inventory.length,
    };
}

/**
 * Supabase-aware inventory hook
 * - Uses Supabase for authenticated users
 * - Falls back to localStorage for demo/guest mode
 * - Automatically migrates local data to cloud on first login
 * - Tracks explicit sync states and rolls back optimistic writes on cloud failure
 */
export function useSupabaseInventory() {
    const { user } = useAuth();
    const userId = user?.id || null;
    const isAuthenticated = !!userId && userId !== DEMO_USER_ID && !isDemoMode && !isActiveDemoSession();

    const rejectDemoWrite = useCallback((): boolean => {
        if (!isPublicDemoSession()) return false;
        showToast('info', 'Demo mode is read-only. Sign up to save a collection.', { dedupeKey: 'demo-readonly' });
        return true;
    }, []);

    const [inventory, setInventory] = useState<CardInventory[]>(() => readLocalRows<CardInventory>(STORAGE_KEY));
    const [targets, setTargets] = useState<TargetWatchlist[]>(() => readLocalRows<TargetWatchlist>(TARGETS_KEY));
    const [loading, setLoading] = useState(true);
    const [isMigrating, setIsMigrating] = useState(false);
    const [syncMeta, setSyncMeta] = useState<SyncMeta>({
        lastSyncTime: null,
        totalValue: 0,
        assetCount: 0,
    });
    const [lastSyncError, setLastSyncError] = useState<string | null>(null);
    const [syncStatus, setSyncStatus] = useState<InventorySyncStatus>('loading');
    const loadEpochRef = useRef(0);

    const markCloudHealthy = useCallback(() => {
        setLastSyncError(null);
        setSyncStatus('synced');
        setSyncMeta(prev => ({
            ...prev,
            lastSyncTime: new Date().toISOString(),
        }));
    }, []);

    const markCloudFailure = useCallback((message: string, offlineFallback = false) => {
        setLastSyncError(message);
        setSyncStatus(offlineFallback ? 'offline' : 'error');
    }, []);

    useEffect(() => {
        const epoch = ++loadEpochRef.current;
        const loadData = async () => {
            setLoading(true);
            setLastSyncError(null);
            setSyncStatus('loading');

            if (isAuthenticated && userId) {
                if (needsMigration()) {
                    setIsMigrating(true);
                    setSyncStatus('migrating');
                    try {
                        const migrationResult = await migrateToSupabase(userId);
                        if (epoch !== loadEpochRef.current) return;
                        if (!migrationResult.success) {
                            markCloudFailure(migrationResult.errors.join(', '));
                        }
                    } catch (error) {
                        logger.error('Migration error:', error);
                        if (epoch !== loadEpochRef.current) return;
                        markCloudFailure('System error during migration');
                    } finally {
                        if (epoch === loadEpochRef.current) {
                            setIsMigrating(false);
                        }
                    }
                }

                try {
                    const [cards, watchlist] = await Promise.all([
                        fetchCards(userId),
                        fetchTargets(userId),
                    ]);
                    if (epoch !== loadEpochRef.current) return;
                    setInventory(cards);
                    setTargets(watchlist);
                    setSyncMeta(calculateSyncMeta(cards, new Date().toISOString()));
                    setSyncStatus('synced');
                } catch {
                    if (epoch !== loadEpochRef.current) return;
                    markCloudFailure('Failed to fetch data from cloud');
                }
            } else {
                // Load from localStorage (demo mode)
                try {
                    const cachedInventory = readLocalRows<CardInventory>(STORAGE_KEY);
                    const cachedTargets = readLocalRows<TargetWatchlist>(TARGETS_KEY);
                    const cachedMeta = readLocalMeta();

                    if (epoch !== loadEpochRef.current) return;
                    setInventory(cachedInventory);
                    setTargets(cachedTargets);
                    setSyncMeta(cachedMeta || calculateSyncMeta(cachedInventory, null));
                    setSyncStatus('local');
                } catch (error) {
                    logger.error('Failed to load local inventory cache:', error);
                    const cachedInventory = readLocalRows<CardInventory>(STORAGE_KEY);
                    const cachedTargets = readLocalRows<TargetWatchlist>(TARGETS_KEY);
                    const cachedMeta = readLocalMeta();
                    if (epoch !== loadEpochRef.current) return;
                    setInventory(cachedInventory);
                    setTargets(cachedTargets);
                    if (cachedMeta) {
                        setSyncMeta(cachedMeta);
                    } else {
                        setSyncMeta(calculateSyncMeta(cachedInventory, null));
                    }
                    markCloudFailure('Failed to load local cached data.', true);
                }
            }

            if (epoch === loadEpochRef.current) {
                setLoading(false);
            }
        };

        void loadData();
    }, [userId, isAuthenticated, markCloudFailure]);

    useEffect(() => {
        const nextMeta = calculateSyncMeta(inventory, syncMeta.lastSyncTime);
        store.set(STORAGE_KEY, inventory);
        store.set(TARGETS_KEY, targets);
        store.set(SYNC_META_KEY, nextMeta);
        setSyncMeta(nextMeta);
    }, [inventory, targets, syncMeta.lastSyncTime]);

    const runCloudMutation = useCallback(async (
        action: () => Promise<boolean>,
        onFailure: () => void,
        failureMessage: string,
    ) => {
        if (!isAuthenticated || !userId) {
            setSyncStatus('local');
            return true;
        }

        setSyncStatus('retrying');
        setLastSyncError(null);

        const success = await action();
        if (!success) {
            onFailure();
            markCloudFailure(failureMessage);
            return false;
        }

        markCloudHealthy();
        return true;
    }, [isAuthenticated, userId, markCloudFailure, markCloudHealthy]);

    const addCard = useCallback(async (card: CardInventory): Promise<boolean> => {
        if (rejectDemoWrite()) return false;
        setInventory(prev => [card, ...prev]);
        const saved = await runCloudMutation(
            () => upsertCard(card, userId!),
            () => setInventory(prev => prev.filter(existing => existing.id !== card.id)),
            'Failed to save card to cloud. Local change has been rolled back.',
        );
        if (!saved) return false;

        await logAuditEvent({
            userId: userId || undefined,
            category: 'portfolio',
            action: 'card.add',
            entityType: 'card',
            entityId: card.id,
            metadata: {
                player: card.player,
                year: card.year,
                set: card.set,
            },
        });
        return true;
    }, [rejectDemoWrite, runCloudMutation, userId]);

    const updateCard = useCallback(async (id: string, updates: Partial<CardInventory>): Promise<boolean> => {
        if (rejectDemoWrite()) return false;
        const previousCard = inventory.find(card => card.id === id);
        if (!previousCard) return false;

        const nextCard = { ...previousCard, ...updates };
        setInventory(prev => prev.map(card => card.id === id ? nextCard : card));

        const saved = await runCloudMutation(
            () => upsertCard(nextCard, userId!),
            () => setInventory(prev => prev.map(card => card.id === id ? previousCard : card)),
            'Failed to update card in cloud. Local change has been rolled back.',
        );
        if (!saved) return false;

        await logAuditEvent({
            userId: userId || undefined,
            category: 'portfolio',
            action: 'card.update',
            entityType: 'card',
            entityId: id,
            metadata: { changedKeys: Object.keys(updates) },
        });
        return true;
    }, [inventory, rejectDemoWrite, runCloudMutation, userId]);

    const removeCard = useCallback(async (id: string) => {
        if (rejectDemoWrite()) return;
        const removedCard = inventory.find(card => card.id === id);
        if (!removedCard) return;

        setInventory(prev => prev.filter(card => card.id !== id));

        await runCloudMutation(
            () => deleteCardFromDb(id),
            () => setInventory(prev => [removedCard, ...prev]),
            'Failed to delete card from cloud. Local change has been restored.',
        );

        await logAuditEvent({
            userId: userId || undefined,
            category: 'portfolio',
            action: 'card.delete',
            entityType: 'card',
            entityId: id,
        });
    }, [inventory, rejectDemoWrite, runCloudMutation, userId]);

    const addTarget = useCallback(async (targetInput: TargetDraft | TargetWatchlist) => {
        if (rejectDemoWrite()) return;
        const target = coerceTargetWatchlist(targetInput);
        setTargets(prev => [target, ...prev]);

        await runCloudMutation(
            () => upsertTarget(target, userId!),
            () => setTargets(prev => prev.filter(existing => existing.id !== target.id)),
            'Failed to save target to cloud. Local change has been rolled back.',
        );

        await logAuditEvent({
            userId: userId || undefined,
            category: 'portfolio',
            action: 'target.add',
            entityType: 'target',
            entityId: target.id,
            metadata: {
                player: target.player,
                description: target.cardDescription,
            },
        });
    }, [rejectDemoWrite, runCloudMutation, userId]);

    const updateTarget = useCallback(async (id: string, updates: Partial<TargetWatchlist>) => {
        if (rejectDemoWrite()) return;
        const previousTarget = targets.find(target => target.id === id);
        if (!previousTarget) return;

        const nextTarget = { ...previousTarget, ...updates };
        setTargets(prev => prev.map(target => target.id === id ? nextTarget : target));

        await runCloudMutation(
            () => upsertTarget(nextTarget, userId!),
            () => setTargets(prev => prev.map(target => target.id === id ? previousTarget : target)),
            'Failed to update target in cloud. Local change has been rolled back.',
        );

        await logAuditEvent({
            userId: userId || undefined,
            category: 'portfolio',
            action: 'target.update',
            entityType: 'target',
            entityId: id,
            metadata: { changedKeys: Object.keys(updates) },
        });
    }, [rejectDemoWrite, targets, runCloudMutation, userId]);

    const removeTarget = useCallback(async (id: string) => {
        if (rejectDemoWrite()) return;
        const removedTarget = targets.find(target => target.id === id);
        if (!removedTarget) return;

        setTargets(prev => prev.filter(target => target.id !== id));

        await runCloudMutation(
            () => deleteTargetFromDb(id),
            () => setTargets(prev => [removedTarget, ...prev]),
            'Failed to delete target from cloud. Local change has been restored.',
        );

        await logAuditEvent({
            userId: userId || undefined,
            category: 'portfolio',
            action: 'target.delete',
            entityType: 'target',
            entityId: id,
        });
    }, [rejectDemoWrite, targets, runCloudMutation, userId]);

    const markAcquired = useCallback((id: string) => {
        void updateTarget(id, { status: 'acquired' });
    }, [updateTarget]);

    /**
     * Fills an empty book with the demo cards. Pages call it on load with
     * `auto`, which never touches a signed-in account: there the collector has
     * to press the button. A book that already has cards is left alone.
     */
    const initializeFullInventory = useCallback(async (options?: { auto?: boolean }) => {
        if (options?.auto && isAuthenticated) return;
        if (!isAuthenticated) seedDemoCollectorTape();
        if (inventory.length > 0) return;
        const { MOCK_CARDS } = await import('../../constants');

        const previousInventory = inventory;
        setInventory(MOCK_CARDS);

        if (isAuthenticated && userId) {
            const success = await runCloudMutation(
                () => bulkUpsertCards(MOCK_CARDS, userId),
                () => setInventory(previousInventory),
                'Failed to initialize cloud inventory. Local change has been rolled back.',
            );
            if (!success) return;
        } else {
            setSyncStatus('local');
        }
    }, [inventory, isAuthenticated, runCloudMutation, userId]);

    const setInventoryIfWritable = useCallback((value: SetStateAction<CardInventory[]>) => {
        if (rejectDemoWrite()) return;
        setInventory(value);
    }, [rejectDemoWrite]);

    const setTargetsIfWritable = useCallback((value: SetStateAction<TargetWatchlist[]>) => {
        if (rejectDemoWrite()) return;
        setTargets(value);
    }, [rejectDemoWrite]);

    const refreshFromStorage = useCallback(() => {
        setInventory(readLocalRows<CardInventory>(STORAGE_KEY));
        setTargets(readLocalRows<TargetWatchlist>(TARGETS_KEY));
        const cachedMeta = readLocalMeta();
        if (cachedMeta) {
            setSyncMeta(cachedMeta);
        }
        if (!isAuthenticated) {
            setSyncStatus('local');
        }
    }, [isAuthenticated]);

    const persistSyncToCloud = useCallback(async (cards: CardInventory[], updatedTargets?: TargetWatchlist[]) => {
        if (!isAuthenticated || !userId) {
            setSyncStatus('local');
            return;
        }

        setSyncStatus('retrying');
        setLastSyncError(null);

        const syncJob = enqueueJob('cloud_sync', { cards, updatedTargets, userId });
        const started = performance.now();

        try {
            await processAllJobs({
                cloud_sync: async (job) => {
                    const payload = job.payload as { cards: CardInventory[]; updatedTargets?: TargetWatchlist[]; userId: string };
                    const cardsSynced = await bulkUpsertCards(payload.cards, payload.userId);
                    if (!cardsSynced) throw new Error('Failed to sync cards to cloud');

                    if (payload.updatedTargets && payload.updatedTargets.length > 0) {
                        const targetsSynced = await bulkUpsertTargets(payload.updatedTargets, payload.userId);
                        if (!targetsSynced) throw new Error('Failed to sync targets to cloud');
                    }
                },
            });

            recordMetric('sync.cloud.duration_ms', performance.now() - started, { source: 'persistSyncToCloud' });
            incrementCounter('sync.cloud.success');
            markCloudHealthy();

            await logAuditEvent({
                userId,
                category: 'system',
                action: 'cloud.sync.completed',
                entityType: 'sync_job',
                entityId: syncJob.id,
                metadata: {
                    cards: cards.length,
                    targets: updatedTargets?.length || 0,
                },
            });
        } catch (error) {
            logger.error('Cloud sync failed:', error);
            markCloudFailure('Cloud sync failed. Local cache remains available.', true);
        }
    }, [isAuthenticated, markCloudFailure, markCloudHealthy, userId]);

    return {
        inventory,
        setInventory: setInventoryIfWritable,
        targets,
        setTargets: setTargetsIfWritable,
        loading,
        isMigrating,
        syncStatus,
        lastSyncError,
        syncMeta,
        setSyncMeta,
        isCloudSynced: isAuthenticated && syncStatus === 'synced',
        addCard,
        updateCard,
        deleteCard: removeCard,
        addTarget,
        updateTarget,
        deleteTarget: removeTarget,
        markAcquired,
        refreshFromStorage,
        initializeFullInventory,
        persistSyncToCloud,
        totalCards: inventory.length,
    };
}



