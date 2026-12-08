
import React, { useEffect } from 'react';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory.ts';
import { useAuth } from '../contexts/AuthContext.tsx';
import { useMigration } from '../contexts/MigrationContext.tsx';
import { initPriceHistory, teardownPriceHistory, isPriceHistoryInitialized } from '../lib/analytics/priceHistory.ts';
import { isDemoMode } from '../lib/supabase.ts';
import { DEMO_USER_ID, isActiveDemoSession } from '../lib/demoSession.ts';
import { showToast } from '../lib/utils/toast.ts';
import { logger } from '../lib/logger';
import type { CardInventory, TargetWatchlist } from '../types.ts';

const SyncSchedulerInitializer: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const { inventory, targets, setInventory, setTargets, setSyncMeta, persistSyncToCloud } = useSupabaseInventory();
    const { user } = useAuth();
    const { isMigrating } = useMigration();

    // Hydrate price history from Supabase on login
    useEffect(() => {
        if (user?.id && !isPriceHistoryInitialized()) {
            initPriceHistory(user.id);
        }
        let cancelled = false;
        const cleanups: Array<() => void> = [];
        // Market events, instant buy, and provenance pull the analytics, trading,
        // and core chunks. Load them after first paint; the same inits still run.
        void Promise.all([
            import('../lib/analytics/marketEventsService.ts'),
            import('../lib/trading/instantBuyService.ts'),
            import('../lib/core/provenanceChainService.ts'),
        ]).then(([events, buy, provenance]) => {
            if (cancelled) return;
            if (user?.id && !events.isMarketEventsInitialized()) {
                void events.initMarketEvents(user.id);
            }
            buy.initInstantBuyService(user?.id ?? null);
            provenance.initProvenanceService(user?.id ?? null);
            cleanups.push(() => {
                events.teardownMarketEvents();
                buy.initInstantBuyService(null);
                provenance.initProvenanceService(null);
            });
        }).catch((error) => {
            logger.warn('Deferred desk init failed', error);
        });

        return () => {
            cancelled = true;
            teardownPriceHistory();
            cleanups.forEach((cleanup) => cleanup());
        };
    }, [user?.id]);

    useEffect(() => {
        if (inventory.length > 0 && !isMigrating) {
            let cancelled = false;
            let stop: (() => void) | null = null;
            void Promise.all([
                import('../lib/utils/syncProductDefaults.ts'),
                import('../lib/utils/syncScheduler.ts'),
            ]).then(([defaults, scheduler]) => {
                if (cancelled) return;
                defaults.applyProductSyncDefaults({
                    signedIn: !!user?.id && user.id !== DEMO_USER_ID && !isDemoMode && !isActiveDemoSession(),
                    isDemo: isDemoMode || isActiveDemoSession(),
                });
                if (import.meta.env.DEV) logger.log('Initializing Automated Sync Scheduler...');
                scheduler.initializeScheduler(inventory, targets, {
                onProgress: (p) => {
                    if (p.status === 'complete' && import.meta.env.DEV) {
                        console.warn('Automatic sync complete');
                    }
                },
                onComplete: async (result) => {
                    const { inventory: updatedInventory, targets: updatedTargets, _portfolio, watchlist } = result;
                    setInventory(updatedInventory);
                    setTargets(updatedTargets);

                    const totalValue = updatedInventory.reduce((sum, c) => sum + (c.currentValue ?? 0), 0);
                    setSyncMeta({
                        lastSyncTime: new Date().toISOString(),
                        totalValue,
                        assetCount: updatedInventory.length,
                    });

                    if (user?.id && user.id !== DEMO_USER_ID && !isDemoMode && !isActiveDemoSession()) {
                        await persistSyncToCloud(updatedInventory as CardInventory[], updatedTargets as TargetWatchlist[]);
                    }

                    if (watchlist.priceHits.length > 0) {
                        for (const hit of watchlist.priceHits) {
                            showToast('success', `${hit.player} hit target — $${hit.currentMarketPrice} ≤ $${hit.targetPrice}`, { dedupeKey: `price_hit_${hit.id}` });
                        }
                    }
                },
                });
                stop = () => {
                    if (import.meta.env.DEV) logger.log('Stopping Automated Sync Scheduler...');
                    scheduler.stopScheduler();
                };
            }).catch((error) => {
                logger.warn('Deferred sync scheduler init failed', error);
            });

            return () => {
                cancelled = true;
                stop?.();
            };
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [inventory, targets, isMigrating, user?.id, setInventory, setTargets, setSyncMeta]);

    return <>{children}</>;
};

export default SyncSchedulerInitializer;
