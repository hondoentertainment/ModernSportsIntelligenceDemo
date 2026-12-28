import React, { useState, useEffect, useMemo, useCallback, lazy, Suspense } from 'react';
import {
  Plus,
  Search,
  Upload,
  Trash2,
  Sparkles,
  History,
  Grid,
  List,
  SortAsc,
  Trophy,
  Target,
  Edit3,
  CheckCircle2,
  Clock,
  Cloud,
  CloudOff,
  Share2,
  BriefcaseBusiness,
  GitCompare,
} from 'lucide-react';
import { CardInventory, TargetWatchlist, League, ExitPlan, UserProfile } from '../types';
import { Link } from 'react-router-dom';
import { recordProductEvent } from '../lib/growth/productEvents';
import { getEbayCardPrice } from '../lib/utils/gemini';
import { logger } from '../lib/logger';
import { LEAGUES } from '../constants';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';
import { syncPortfolio } from '../lib/utils/marketSync';
import { useFavorites } from '../lib/utils/useFavorites';
import AddTargetModal from '../components/AddTargetModal';
import AddAssetModal from '../components/AddAssetModal';
import OCRIngestionModal from '../components/OCRIngestionModal';
import { getRarityTier, getTierStyles } from '../lib/utils/rarity';
import { generatePopData, ScarcityService } from '../lib/analytics/scarcityService';
import { getCardSparkline, getPriceTrend, getPriceTrendForCard, getSparklineData } from '../lib/analytics/priceHistory';
import ImageLightbox from '../components/ImageLightbox';
import GradingAuditModal from '../components/GradingAuditModal';
import { ExitStrategyModal } from '../components/ExitStrategyModal';
import { BreakEvenModal } from '../components/BreakEvenModal';
import ConsignmentModal from '../components/ConsignmentModal';
import SoldCompsModal from '../components/SoldCompsModal';
import CardGridItem from '../components/collection/CardGridItem';
import VirtualizedGrid from '../components/collection/VirtualizedGrid';
import CardListRow from '../components/collection/CardListRow';
import VirtualizedList from '../components/collection/VirtualizedList';
import { CardItemActionHandlers } from '../components/collection/cardItemActions';
import { LiquidityService } from '../lib/analytics/liquidityService';
import GradingPremiumTool from '../components/GradingPremiumTool';
import ShareAlphaModal from '../components/ShareAlphaModal';
import { fetchPublicProfile } from '../lib/social/socialService';
import { useAuth } from '../contexts/AuthContext';
import { computePortfolioStats } from '../lib/portfolioUtils';
import {
  applyPricingAnalysisToCard,
  computeFreshVerifiableCoverage,
  FRESH_VERIFIABLE_COVERAGE_TARGET_PCT,
} from '../lib/utils/valuationProvenance';
import { trackCoverageHealthTransition, visitorCoverageAnnouncement } from '../lib/utils/valuationCoverageAlerts';
import { isActiveDemoSession } from '../lib/demoSession';
import { seededDemoTapeCoverage } from '../lib/analytics/demoTape';
import { showToast } from '../lib/utils/toast';
import ValuationCoverageBanner from '../components/ValuationCoverageBanner';
import PricingProvenanceNotice from '../components/PricingProvenanceNotice';
import LazyErrorBoundary from '../components/LazyErrorBoundary';
import { WidgetLoadingFallback } from '../components/LazyLoadFallback';
import { type SwipeTriageAction, SWIPE_TRIAGE_HINT } from '../lib/utils/swipeTriage';
import { getTriageReviewIds, toggleTriageReview } from '../lib/utils/collectionTriage';

type SortField = 'player' | 'value' | 'purchasePrice' | 'date' | 'roi' | 'league';
type SortDir = 'asc' | 'desc';

const SeasonalWindowRail = lazy(() => import('../components/SeasonalWindowRail'));
const TradeProposalPanel = lazy(() => import('../components/TradeProposalPanel'));
const PortfolioConcentrationRail = lazy(() => import('../components/PortfolioConcentrationRail'));
const PortfolioInsightsPanel = lazy(() => import('../components/PortfolioInsightsPanel'));
const SellTradePlannerPanel = lazy(() => import('../components/SellTradePlannerPanel'));
const P2PIntentBoard = lazy(() => import('../components/P2PIntentBoard'));
const ShowBagPanel = lazy(() => import('../components/ShowBagPanel'));
const GradingRoiLitePanel = lazy(() => import('../components/GradingRoiLitePanel'));
const HoldingHorizonRail = lazy(() => import('../components/HoldingHorizonRail'));
const RatioIntelligenceRail = lazy(() => import('../components/RatioIntelligenceRail'));
const PortfolioMoversRail = lazy(() => import('../components/PortfolioMoversRail'));
const DealFinderLiteRail = lazy(() => import('../components/DealFinderLiteRail'));
const MarketPulseRail = lazy(() => import('../components/MarketPulseRail'));
const AdjacentHobbyMarketsRail = lazy(() => import('../components/AdjacentHobbyMarketsRail'));
const PortfolioSetGapPanel = lazy(() => import('../components/PortfolioSetGapPanel'));
const PortfolioSeriesChart = lazy(() => import('../components/PortfolioSeriesChart'));
const GradingSubmitPanel = lazy(() => import('../components/GradingSubmitPanel'));
const CollectionCsvPanel = lazy(() => import('../components/CollectionCsvPanel'));
const OutlookBands = lazy(() => import('../components/decision/OutlookBands'));
const DeskNext = lazy(() => import('../components/DeskNext'));
const PriceHistoryModal = lazy(() => import('../components/PriceHistoryModal'));

const VIRTUAL_THRESHOLD = 24;
const GRID_COLS = 4;
const CARD_ESTIMATE_HEIGHT = 480;
const ROW_GAP = 32;

const Collection: React.FC = () => {

  const [activeTab, setActiveTab] = useState<'inventory' | 'targets' | 'vault'>('inventory');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [filterLeague, setFilterLeague] = useState<League | 'All'>('All');

  // Unified Supabase-aware state
  const {
    inventory,
    setInventory,
    addCard,
    deleteCard: removeCard,
    updateCard,
    initializeFullInventory,
    targets,
    addTarget,
    updateTarget,
    deleteTarget,
    markAcquired,
    isCloudSynced,
    isMigrating,
    loading,
    syncStatus,
    lastSyncError,
    persistSyncToCloud,
  } = useSupabaseInventory();

  // Hydrate local inventory with Scarcity Data if missing
  useEffect(() => {
    if (inventory.length > 0) {
      let hydrated = false;
      const updatedInventory = inventory.map(card => {
        if (!card.popReport && card.isGraded) {
          const popData = generatePopData(card);
          hydrated = true;
          const popReport = ScarcityService.buildPopReport({ ...card, ...popData });
          return { ...card, ...popData, popReport };
        }
        return card;
      });

      if (hydrated) {
        setInventory(updatedInventory);
        logger.log(`Hydrated cards with scarcity data.`);
      }
    }
  }, [inventory, setInventory]);

  // Favorites state
  const { isFavorite, toggleFavorite, favorites } = useFavorites();
  const favoriteIds = useMemo(() => favorites.map((row) => row.cardId), [favorites]);

  // Modal states
  const [isTargetModalOpen, setIsTargetModalOpen] = useState(false);
  const [editingTarget, setEditingTarget] = useState<TargetWatchlist | null>(null);
  const [initialTargetData, setInitialTargetData] = useState<Partial<TargetWatchlist> | null>(null);
  const [isAssetModalOpen, setIsAssetModalOpen] = useState(false);
  const [editingAsset, setEditingAsset] = useState<CardInventory | null>(null);
  const [initialAssetData, setInitialAssetData] = useState<Partial<CardInventory> | null>(null);
  const [isOCRModalOpen, setIsOCRModalOpen] = useState(false);
  const [isGradingAuditOpen, setIsGradingAuditOpen] = useState(false);
  const [lightboxCard, setLightboxCard] = useState<CardInventory | null>(null);
  const [isExitModalOpen, setIsExitModalOpen] = useState(false);
  const [exitStrategyCard, setExitStrategyCard] = useState<CardInventory | null>(null);
  const [breakEvenCard, setBreakEvenCard] = useState<CardInventory | null>(null);
  const [isPremiumModalOpen, setIsPremiumModalOpen] = useState(false);
  const [premiumCard, setPremiumCard] = useState<CardInventory | null>(null);
  const [consignmentCard, setConsignmentCard] = useState<CardInventory | null>(null);
  const [priceHistoryCard, setPriceHistoryCard] = useState<CardInventory | null>(null);
  const [soldCompsCardId, setSoldCompsCardId] = useState<string | null>(null);
  const soldCompsCard = soldCompsCardId ? inventory.find((card) => card.id === soldCompsCardId) : undefined;
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const { user, isDemoMode } = useAuth();
  const localBook = isDemoMode || !user || user.id === 'demo-user';
  const [userProfile, setUserProfile] = useState<any>(null);

  useEffect(() => {
    if (user?.email) {
      // For demo, we use the user's email prefix as username
      const username = user.email.split('@')[0];
      fetchPublicProfile(username)
        .then(profile => {
          if (profile) setUserProfile(profile);
        })
        .catch(() => {
          // Optional decoration — swallow so Collection still renders.
        });
    }
  }, [user]);

  // Ensure full inventory is loaded on mount
  useEffect(() => {
    initializeFullInventory();
  }, [initializeFullInventory]);

  const [isPricing, setIsPricing] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  const toggleSelection = (id: string) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const clearSelection = () => setSelectedIds(new Set());
  const selectAll = () => setSelectedIds(new Set(filteredInventory.map(c => c.id)));

  const handleAddToWatchlist = (card: CardInventory) => {
    setInitialTargetData({
      player: card.player,
      cardDescription: `${card.year} ${card.manufacturer} ${card.set} #${card.cardNumber}`,
      sport: card.sport,
      league: card.league,
      targetPrice: card.currentValue || card.purchasePrice,
      notes: `Based on asset in collection acquired on ${new Date(card.purchaseDate).toLocaleDateString()}`
    });
    setEditingTarget(null);
    setIsTargetModalOpen(true);
  };

  const handleAddCard = (card: CardInventory) => {
    const isFirstCard = inventory.length === 0;
    addCard(card);
    recordProductEvent('first_card_added');
    setInitialAssetData(null); // Clear after adding
    if (isFirstCard) {
      showToast(
        'info',
        "We're fetching live pricing for this card — the data-source badge on each valuation shows where the number comes from.",
        { duration: 8000, dedupeKey: 'first-card-pricing' },
      );
    }
  };

  const handleVisionSuccess = (cardData: Partial<CardInventory>) => {
    setInitialAssetData(cardData);
    setEditingAsset(null);
    setIsAssetModalOpen(true);
    setIsOCRModalOpen(false);
  };

  const handleUpdatePrice = async (card: CardInventory) => {
    setIsPricing(card.id);
    const analysis = await getEbayCardPrice(card);
    if (analysis) {
      setInventory(prev => prev.map(c =>
        c.id === card.id ? applyPricingAnalysisToCard(c, analysis) : c
      ));
    }
    setIsPricing(null);
  };

  const handleRefreshVerifiablePricing = async () => {
    const activeInventory = inventory.filter(card => card.status !== 'sold');
    if (activeInventory.length === 0) return;
    setIsPricing('__bulk_refresh__');
    const { inventory: refreshedActive } = await syncPortfolio(
      activeInventory,
      undefined,
      { prioritizeVerifiableRefresh: true },
    );
    const refreshedMap = new Map(refreshedActive.map(card => [card.id, card] as const));
    const nextInventory = inventory.map(card => refreshedMap.get(card.id) || card);
    setInventory(nextInventory);
    await persistSyncToCloud(nextInventory);
    showToast('success', 'Refreshed pricing with stale/non-verifiable assets prioritized.', {
      dedupeKey: 'refresh_verifiable_pricing',
    });
    setIsPricing(null);
  };

  const handleSaveExitStrategy = (cardId: string, exitPlan: ExitPlan) => {
    void updateCard(cardId, {
      exitPlan,
      exitPlanId: exitPlan.id,
      liquidityScore: LiquidityService.calculateLiquidityScore(inventory.find(c => c.id === cardId)!)
    });
  };

  const deleteCard = (id: string) => {
    const card = inventory.find(c => c.id === id);
    if (!card) return;
    setConfirmState({
      open: true,
      title: 'Remove Asset',
      message: `Remove "${card.player} (${card.year} ${card.set})" from your collection? This can be undone for 8 seconds.`,
      onConfirm: () => {
        removeCard(id);
        setConfirmState(prev => ({ ...prev, open: false }));
        showToast('success', `${card.player} removed from collection.`, {
          onUndo: () => { addCard(card); },
          undoLabel: 'Undo Remove'
        });
      }
    });
  };

  // Bulk delete
  const handleBulkDelete = () => {
    if (selectedIds.size === 0) return;
    const cards = inventory.filter(c => selectedIds.has(c.id));
    setConfirmState({
      open: true,
      title: `Remove ${selectedIds.size} Assets`,
      message: `Remove ${selectedIds.size} selected assets from your collection?`,
      onConfirm: () => {
        cards.forEach(c => removeCard(c.id));
        setConfirmState(prev => ({ ...prev, open: false }));
        setSelectedIds(new Set());
        setBulkMode(false);
        showToast('success', `${cards.length} assets removed.`, {
          onUndo: () => { cards.forEach(c => addCard(c)); }
        });
      }
    });
  };

  // Bulk export to JSON
  const handleBulkExport = () => {
    const cards = bulkMode && selectedIds.size > 0
      ? inventory.filter(c => selectedIds.has(c.id))
      : inventory.filter(c => c.status !== 'sold');
    const blob = new Blob([JSON.stringify(cards, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `msi_collection_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('success', `Exported ${cards.length} cards to JSON.`);
  };

  const openLightbox = (card: CardInventory) => setLightboxCard(card);
  const openExitStrategy = (card: CardInventory) => {
    setExitStrategyCard(card);
    setIsExitModalOpen(true);
  };
  const openGradingCalc = (card: CardInventory) => {
    setPremiumCard(card);
    setIsPremiumModalOpen(true);
  };
  const openDossier = (card: CardInventory) => {
    window.location.hash = `/audit-dossier?cardId=${card.id}`;
  };
  const openConsignment = (card: CardInventory) => setConsignmentCard(card);
  const openBreakEven = (card: CardInventory) => setBreakEvenCard(card);

  const [reviewIds, setReviewIds] = useState<string[]>(() => getTriageReviewIds());
  const [filterReviewOnly, setFilterReviewOnly] = useState(false);

  const handleSwipeTriage = useCallback((card: CardInventory, action: SwipeTriageAction) => {
    if (action === 'keep') {
      if (!isFavorite(card.id)) toggleFavorite(card);
      showToast('success', `Kept ${card.player} in collection.`);
      return;
    }
    if (action === 'sell') {
      openExitStrategy(card);
      showToast('info', `Sell path opened for ${card.player}.`);
      return;
    }
    if (action === 'consign') {
      openConsignment(card);
      return;
    }
    const next = toggleTriageReview(card.id);
    setReviewIds(next.ids);
    showToast(next.added ? 'info' : 'success', next.added
      ? `${card.player} marked for review.`
      : `${card.player} cleared from review.`);
  }, [isFavorite, toggleFavorite]);

  const cardActionHandlers: CardItemActionHandlers = {
    isFavorite,
    toggleFavorite,
    deleteCard,
    setEditingAsset,
    setIsAssetModalOpen,
    handleAddToWatchlist,
    handleUpdatePrice,
    isPricing,
    onOpenExitStrategy: openExitStrategy,
    onOpenGradingCalc: openGradingCalc,
    onOpenBreakEven: openBreakEven,
    onOpenDossier: openDossier,
    onOpenConsignment: openConsignment,
    onOpenPriceHistory: (card) => setPriceHistoryCard(card),
    onOpenSoldComps: (card) => setSoldCompsCardId(card.id),
  };

  const sparklineForId = useCallback((id: string, limit?: number) => {
    const card = inventory.find((item) => item.id === id);
    return card ? getCardSparkline(card, limit).values : getSparklineData(id, limit);
  }, [inventory]);

  const trendForId = useCallback((id: string) => {
    const card = inventory.find((item) => item.id === id);
    return card ? getPriceTrendForCard(card) : getPriceTrend(id);
  }, [inventory]);

  const filteredInventory = useMemo(() => {
    return inventory.filter(c => {
      const matchesSearch = c.player.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.set.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.manufacturer.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesLeague = filterLeague === 'All' || c.league === filterLeague;

      if (activeTab === 'inventory') {
        const inInventory = matchesSearch && matchesLeague && c.status !== 'sold';
        if (!inInventory) return false;
        if (filterReviewOnly) return reviewIds.includes(c.id);
        return true;
      }
      if (activeTab === 'vault') return matchesSearch && matchesLeague && c.status === 'sold';
      return matchesSearch && matchesLeague;
    });
  }, [inventory, searchQuery, filterLeague, activeTab, filterReviewOnly, reviewIds]);

  const gridOutlook = useMemo(() => {
    if (viewMode !== 'grid' || selectedIds.size !== 1) return null;
    return inventory.find((card) => selectedIds.has(card.id)) ?? null;
  }, [inventory, selectedIds, viewMode]);

  const stats = useMemo(() => {
    const p = computePortfolioStats(inventory, { excludeSold: true });
    return {
      totalValue: p.nav,
      totalCost: p.totalCost,
      cardCount: p.cardCount,
      profit: p.unrealizedPl,
    };
  }, [inventory]);

  const demoSession = isActiveDemoSession();
  const activeHoldings = useMemo(
    () => inventory.filter(card => card.status !== 'sold'),
    [inventory],
  );
  const freshVerifiedCoverage = useMemo(
    () => computeFreshVerifiableCoverage(activeHoldings),
    [activeHoldings],
  );
  const tapeCoverage = useMemo(
    () => seededDemoTapeCoverage(activeHoldings.map(card => card.id)),
    [activeHoldings],
  );
  const hasCoverageGap =
    freshVerifiedCoverage.total > 0 &&
    freshVerifiedCoverage.coveragePct < FRESH_VERIFIABLE_COVERAGE_TARGET_PCT;

  useEffect(() => {
    const transition = trackCoverageHealthTransition(
      'inventory',
      freshVerifiedCoverage.coveragePct,
      freshVerifiedCoverage.total,
      FRESH_VERIFIABLE_COVERAGE_TARGET_PCT,
    );
    const announcement = visitorCoverageAnnouncement({
      event: transition.event,
      scope: 'inventory',
      demoSession,
    });

    if (announcement === 'degraded') {
      showToast(
        'warning',
        `Pricing truth degraded: ${freshVerifiedCoverage.coveragePct}% fresh verifiable coverage in inventory.`,
        { dedupeKey: 'coverage_inventory_degraded' },
      );
      return;
    }

    if (announcement === 'recovered') {
      showToast(
        'success',
        `Pricing truth recovered: inventory coverage returned to ${freshVerifiedCoverage.coveragePct}%.`,
        { dedupeKey: 'coverage_inventory_recovered' },
      );
    }
  }, [demoSession, freshVerifiedCoverage.coveragePct, freshVerifiedCoverage.total]);

  return (
    <div className="space-y-12 animate-in fade-in duration-700 pb-20 relative">
      {/* Migration / Sync Overlay */}
      {(loading || isMigrating) && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-brand-charcoal/80 backdrop-blur-xl animate-in fade-in duration-500">
          <div className="relative">
            <div className="w-24 h-24 border-4 border-brand-lime/20 border-t-brand-lime rounded-full animate-spin"></div>
            <Cloud className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-brand-lime animate-pulse" size={32} />
          </div>
          <div className="mt-8 text-center space-y-2">
            <h2 className="font-bebas text-4xl tracking-widest text-white">
              {isMigrating ? 'SEQUENCING CLOUD MIGRATION' : 'HYDRATING REPOSITORY'}
            </h2>
            <p className="text-brand-muted font-mono text-xs uppercase tracking-[0.3em]">
              {isMigrating ? 'Transferring local assets to secure cloud terminal...' : 'Establishing encrypted handshake with MSI database...'}
            </p>
          </div>
        </div>
      )}

      {lastSyncError && (
        <section className="rounded-2xl border border-amber-500/30 bg-amber-500/10 px-5 py-4 text-sm text-amber-100">
          <div className="flex flex-col gap-1 md:flex-row md:items-center md:justify-between">
            <span className="font-semibold">Repository sync is running in a degraded state.</span>
            <span className="text-xs uppercase tracking-widest text-amber-300">
              {syncStatus === 'offline' ? 'Offline Cache' : syncStatus}
            </span>
          </div>
          <p className="mt-2 text-amber-200/90">{lastSyncError}</p>
        </section>
      )}
      {isDemoMode && (
        <PricingProvenanceNotice
          title="Demo repository — asset pricing is partially simulated"
          detail="Seeded demo cards may lack comp-backed valuations until you refresh verifiable pricing or connect a production account."
          badgeVariant="mock"
          badgeLabel="Demo data"
        />
      )}
      {hasCoverageGap && (
        <ValuationCoverageBanner
          scope="inventory"
          tone={demoSession ? 'demo' : 'sla'}
          coveragePct={freshVerifiedCoverage.coveragePct}
          covered={freshVerifiedCoverage.covered}
          total={freshVerifiedCoverage.total}
          actions={
            <>
              <button
                type="button"
                onClick={handleRefreshVerifiablePricing}
                disabled={isPricing === '__bulk_refresh__'}
                className="rounded-xl border border-amber-400/40 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-100 hover:bg-amber-400/10 disabled:opacity-60"
              >
                {isPricing === '__bulk_refresh__' ? 'Refreshing…' : 'Refresh Verifiable Pricing'}
              </button>
              <Link
                to="/favorites"
                className="rounded-xl border border-amber-400/40 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-amber-100 hover:bg-amber-400/10"
              >
                Sync Watchlist
              </Link>
            </>
          }
        />
      )}

      {/* Header Section */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <h1 className="text-5xl md:text-7xl font-bebas tracking-tight text-white leading-none">
              Asset <span className="text-brand-lime">Repository</span>
            </h1>
            <div className={`mt-4 px-3 py-1 rounded-full border flex items-center gap-2 text-[10px] font-black uppercase tracking-widest transition-all ${isCloudSynced ? 'bg-brand-lime/10 border-brand-lime/30 text-brand-lime' : 'bg-slate-800 border-slate-700 text-brand-muted'}`}>
              {isCloudSynced ? (
                <>
                  <Cloud size={12} />
                  Cloud Synced
                </>
              ) : (
                <>
                  <CloudOff size={12} />
                  Local Terminal
                </>
              )}
            </div>
          </div>
          <p className="text-brand-muted max-w-2xl font-medium">Professional grade inventory management and market liquidity tracking.</p>
        </div>
        <div className="flex items-center gap-4">
          <Link
            to="/audit-dossier"
            className="flex items-center gap-3 px-6 py-4 bg-slate-950 border border-cyan-500/20 text-cyan-200 font-black rounded-2xl transition-all shadow-xl active:scale-95 uppercase tracking-widest text-[10px]"
          >
            <BriefcaseBusiness size={16} />
            Audit Dossier
          </Link>
          <button
            onClick={() => setIsOCRModalOpen(true)}
            title="Scan a card photo, PSA cert, or UPC barcode"
            className="flex items-center gap-3 px-6 py-4 bg-brand-charcoal border border-brand-lime/30 text-brand-lime font-black rounded-2xl transition-all shadow-xl active:scale-95 uppercase tracking-widest text-[10px] group"
          >
            <Sparkles size={16} className="group-hover:animate-pulse" />
            AI Alpha Scan
          </button>
          <button
            onClick={() => setIsGradingAuditOpen(true)}
            className="flex items-center gap-3 px-6 py-4 bg-brand-charcoal border border-brand-lime/30 text-brand-lime font-black rounded-2xl transition-all shadow-xl active:scale-95 uppercase tracking-widest text-[10px] group"
          >
            <Search size={16} className="group-hover:animate-pulse" />
            Visual Audit
          </button>
          <button
            onClick={() => { setEditingAsset(null); setInitialAssetData(null); setIsAssetModalOpen(true); }}
            className="flex items-center gap-3 px-10 py-4 bg-brand-lime hover:bg-white text-brand-charcoal font-black rounded-2xl transition-all shadow-xl shadow-brand-lime/20 active:scale-95 uppercase tracking-widest text-xs"
          >
            <Plus size={18} strokeWidth={4} />
            Add Asset
          </button>
          <button
            onClick={() => setIsShareModalOpen(true)}
            className="p-4 bg-brand-slate border border-slate-800 rounded-2xl text-brand-muted hover:text-brand-lime transition-all shadow-lg active:scale-95"
            title="Share Portfolio Alpha"
          >
            <Share2 size={18} />
          </button>
          <button className="p-4 bg-brand-slate border border-slate-800 rounded-2xl text-brand-muted hover:text-white transition-all shadow-lg">
            <Upload size={18} />
          </button>
        </div>
      </div>

      {/* Financial Quick-View */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-6">
        {[
          { label: 'Portfolio NAV', val: stats.totalValue, color: 'text-brand-lime', isCurrency: true },
          { label: 'Capital Invested', val: stats.totalCost, color: 'text-white', isCurrency: true },
          { label: 'Unrealized G/L', val: stats.profit, color: stats.profit >= 0 ? 'text-brand-green' : 'text-brand-red', isCurrency: true, showSign: true },
          { label: 'Total Holdings', val: stats.cardCount, color: 'text-brand-muted', suffix: ' Units' },
          demoSession
            ? {
              label: 'Demo tape',
              val: tapeCoverage.covered,
              color: 'text-slate-200',
              suffix: `/${tapeCoverage.total}`,
              meta: 'Seeded price history',
            }
            : {
              label: 'Verified Fresh',
              val: freshVerifiedCoverage.coveragePct,
              color: freshVerifiedCoverage.coveragePct >= FRESH_VERIFIABLE_COVERAGE_TARGET_PCT ? 'text-brand-green' : 'text-amber-300',
              suffix: '%',
              meta: `${freshVerifiedCoverage.covered}/${freshVerifiedCoverage.total}`,
            },
        ].map((s, i) => (
          <div key={i} className="bg-brand-slate border border-slate-800 p-6 rounded-3xl relative overflow-hidden group">
            <div className="absolute top-0 right-0 w-24 h-24 bg-brand-lime/5 blur-3xl rounded-full group-hover:bg-brand-lime/10 transition-all"></div>
            <p className="text-[10px] font-black text-brand-muted uppercase tracking-widest mb-1 relative z-10">{s.label}</p>
            <p className={`text-2xl md:text-3xl font-mono font-bold ${s.color} relative z-10`}>
              {s.isCurrency && (s.showSign && s.val >= 0 ? '+' : '')}
              {s.isCurrency ? `$${Math.round(s.val).toLocaleString()}` : s.val}
              {s.suffix}
            </p>
            {s.meta && (
              <p className="relative z-10 mt-2 text-[10px] font-black uppercase tracking-widest text-brand-muted">{s.meta}</p>
            )}
          </div>
        ))}
      </section>

      <LazyErrorBoundary compact>
        <Suspense fallback={null}>
          <CollectionCsvPanel inventory={inventory} onApply={localBook ? setInventory : undefined} />
        </Suspense>
      </LazyErrorBoundary>

      {inventory.length > 0 && (
        <div className="space-y-4">
          <LazyErrorBoundary compact>
            <Suspense fallback={<WidgetLoadingFallback />}>
              <PortfolioInsightsPanel inventory={inventory} />
              <PortfolioSetGapPanel
                inventory={inventory}
                targets={targets}
                onWatch={(draft) => { void addTarget(draft); }}
              />
              <PortfolioSeriesChart inventory={inventory} />
              <GradingSubmitPanel inventory={inventory} />
              <DeskNext inventory={inventory} />
              <SellTradePlannerPanel inventory={inventory} />
              <SeasonalWindowRail inventory={inventory} />
              <PortfolioConcentrationRail inventory={inventory} />
              <TradeProposalPanel inventory={inventory} />
              <P2PIntentBoard inventory={inventory} />
              <GradingRoiLitePanel inventory={inventory} />
              <RatioIntelligenceRail inventory={inventory} />
              <PortfolioMoversRail inventory={inventory} />
              <PortfolioMoversRail inventory={inventory} favoriteIds={favoriteIds} />
              <DealFinderLiteRail inventory={inventory} targets={targets} />
              <MarketPulseRail inventory={inventory} compact />
              <AdjacentHobbyMarketsRail compact />
              <HoldingHorizonRail inventory={inventory} />
              <ShowBagPanel inventory={inventory} targets={targets} />
            </Suspense>
          </LazyErrorBoundary>
        </div>
      )}

      {/* Toolbar & Tabs */}
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-6 border-b border-slate-800/50 pb-2">
          <div className="flex gap-8">
            {['inventory', 'targets', 'vault'].map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab as any)}
                className={`pb-4 font-bebas text-2xl tracking-widest transition-all relative capitalize
                ${activeTab === tab ? 'text-brand-lime' : 'text-brand-muted hover:text-white'}`}
              >
                {tab === 'vault' ? 'Sold Vault' : tab}
                {activeTab === tab && <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-brand-lime rounded-t-full shadow-[0_-4px_12px_rgba(217,249,157,0.3)]"></div>}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3 p-1 bg-brand-slate border border-slate-800 rounded-xl mb-2">
            <button
              type="button"
              aria-label="Grid view"
              title="Grid view"
              aria-pressed={viewMode === 'grid'}
              onClick={() => setViewMode('grid')}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-[10px] font-black uppercase tracking-widest transition-all ${viewMode === 'grid' ? 'bg-brand-charcoal text-white shadow-lg' : 'text-brand-muted hover:text-slate-200'}`}
            >
              <Grid size={18} aria-hidden />
              Grid
            </button>
            <button
              type="button"
              aria-label="List view"
              title="List view"
              aria-pressed={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 py-2 text-[10px] font-black uppercase tracking-widest transition-all ${viewMode === 'list' ? 'bg-brand-charcoal text-white shadow-lg' : 'text-brand-muted hover:text-slate-200'}`}
            >
              <List size={18} aria-hidden />
              List
            </button>
          </div>
        </div>

        {activeTab === 'inventory' ? (
          <div className="space-y-8">
            {/* Search & Extensive Filtering */}
            <div className="flex flex-col lg:flex-row items-center gap-4">
              <div className="relative flex-1 group">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-brand-muted group-focus-within:text-brand-lime transition-colors" size={20} />
                <input
                  type="text"
                  placeholder="Query collection players, manufacturers, or sets..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full bg-brand-slate border border-slate-800 rounded-2xl py-4 pl-12 pr-6 text-sm focus:outline-hidden focus:ring-2 focus:ring-brand-lime/20 focus:border-brand-lime/30 transition-all font-medium"
                />
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 w-full lg:w-auto">
                {['All', ...LEAGUES].map((s) => (
                  <button
                    key={s}
                    onClick={() => setFilterLeague(s as any)}
                    className={`px-5 py-2.5 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all whitespace-nowrap border
                      ${filterLeague === s
                        ? 'bg-brand-lime border-brand-lime text-brand-charcoal shadow-lg shadow-brand-lime/20'
                        : 'bg-brand-charcoal border-slate-800 text-brand-muted hover:border-slate-700'}`}
                  >
                    {s}
                  </button>
                ))}
              </div>

              <button className="flex items-center gap-2 px-6 py-4 bg-brand-slate border border-slate-800 rounded-2xl text-xs font-black uppercase tracking-widest text-brand-muted hover:text-white transition-all shadow-xl">
                <SortAsc size={18} /> Sort
              </button>
            </div>

            {/* Bulk Actions Floating Bar */}
            {selectedIds.size > 0 && (
              <div className="fixed bottom-10 left-1/2 -translate-x-1/2 z-50 animate-in slide-in-from-bottom-12 duration-500">
                <div className="bg-brand-charcoal/90 backdrop-blur-xl border border-brand-lime/30 rounded-full px-6 py-3 shadow-2xl flex items-center gap-6">
                  <span className="text-xs font-black text-white uppercase tracking-widest border-r border-slate-700 pr-6 mr-2">
                    {selectedIds.size} Selected
                  </span>
                  <div className="flex items-center gap-4">
                    <button
                      onClick={clearSelection}
                      className="text-[10px] font-black text-brand-muted uppercase tracking-widest hover:text-white transition-colors"
                    >
                      Clear
                    </button>
                    {selectedIds.size >= 2 && selectedIds.size <= 3 && (
                      <Link
                        to={`/compare?${[...selectedIds]
                          .slice(0, 3)
                          .map((id, index) => `card${index + 1}=${encodeURIComponent(id)}`)
                          .join('&')}`}
                        className="flex items-center gap-2 px-5 py-2 bg-sky-400 text-brand-charcoal rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-white transition-all active:scale-95"
                      >
                        <GitCompare size={14} /> Compare desk
                      </Link>
                    )}
                    <button
                      className="flex items-center gap-2 px-5 py-2 bg-brand-lime text-brand-charcoal rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-white transition-all active:scale-95"
                    >
                      <History size={14} /> Mark Sold
                    </button>
                    <button
                      onClick={() => {
                        if (confirm(`Mass delete ${selectedIds.size} assets?`)) {
                          selectedIds.forEach(id => removeCard(id));
                          clearSelection();
                        }
                      }}
                      className="flex items-center gap-2 px-5 py-2 bg-brand-red text-white rounded-full text-[10px] font-black uppercase tracking-widest hover:bg-red-500 transition-all active:scale-95"
                    >
                      <Trash2 size={14} /> Batch Delete
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="md:hidden rounded-2xl border border-slate-800 bg-brand-slate/40 px-4 py-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
              {SWIPE_TRIAGE_HINT}
              {reviewIds.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterReviewOnly((v) => !v)}
                  className={`ml-3 underline ${filterReviewOnly ? 'text-amber-300' : 'text-amber-400'}`}
                >
                  {filterReviewOnly ? 'Show all' : `${reviewIds.length} in review`}
                </button>
              )}
              <Link to="/local-card-shows" className="ml-3 underline text-amber-200">
                Show trip and recap
              </Link>
              <Link to="/card-show-mode" className="ml-3 underline text-emerald-300">
                Show bag
              </Link>
            </div>

            {gridOutlook && (
              <div className="mb-6 rounded-2xl border border-slate-800 bg-brand-charcoal/50 p-4">
                <Suspense fallback={null}>
                  <OutlookBands
                    cardId={gridOutlook.id}
                    player={gridOutlook.player}
                    grader={gridOutlook.isGraded ? (gridOutlook.gradingCompany ?? 'Other') : 'RAW'}
                    grade={gridOutlook.isGraded ? (gridOutlook.grade ?? null) : null}
                    lastKnown={gridOutlook.currentValue ?? null}
                  />
                </Suspense>
                <a
                  href={`/analyst?card=${encodeURIComponent(gridOutlook.id)}`}
                  className="mt-3 inline-flex min-h-11 items-center text-[10px] font-black uppercase tracking-widest text-brand-lime"
                >
                  Ask the analyst about this card
                </a>
              </div>
            )}

            {/* Assets Grid */}
            {viewMode === 'grid' ? (
              filteredInventory.length > VIRTUAL_THRESHOLD ? (
                <VirtualizedGrid
                  items={filteredInventory}
                  columns={GRID_COLS}
                  cardHeight={CARD_ESTIMATE_HEIGHT}
                  rowGap={ROW_GAP}
                  getRarityTier={getRarityTier}
                  getTierStyles={getTierStyles}
                  getSparklineData={sparklineForId}
                  getPriceTrend={trendForId}
                  onOpenLightbox={openLightbox}
                  isItemSelected={(id) => selectedIds.has(id)}
                  onToggleSelect={toggleSelection}
                  onSwipeTriage={handleSwipeTriage}
                  {...cardActionHandlers}
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-8">
                  {filteredInventory.map((card) => (
                    <CardGridItem
                      key={card.id}
                      card={card}
                      getRarityTier={getRarityTier}
                      getTierStyles={getTierStyles}
                      getSparklineData={sparklineForId}
                      getPriceTrend={trendForId}
                      onOpenLightbox={openLightbox}
                      isSelected={selectedIds.has(card.id)}
                      onToggleSelect={toggleSelection}
                      onSwipeTriage={handleSwipeTriage}
                      {...cardActionHandlers}
                    />
                  ))}
                </div>
              )
            ) : filteredInventory.length > VIRTUAL_THRESHOLD ? (
              <VirtualizedList
                items={filteredInventory}
                isItemSelected={(id) => selectedIds.has(id)}
                onToggleSelect={toggleSelection}
                onSelectAll={selectAll}
                onClearSelection={clearSelection}
                onOpenLightbox={openLightbox}
                {...cardActionHandlers}
              />
            ) : (
              /* List View implementation to handle dense data */
              <div className="bg-brand-slate border border-slate-800 rounded-4xl overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-brand-charcoal/50 text-[10px] font-black text-brand-muted uppercase tracking-widest border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-4 w-12">
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={filteredInventory.length > 0 && filteredInventory.every(c => selectedIds.has(c.id))}
                          aria-label={filteredInventory.length > 0 && filteredInventory.every(c => selectedIds.has(c.id)) ? 'Clear selection' : 'Select all'}
                          onClick={() => {
                            const allSelected = filteredInventory.length > 0 && filteredInventory.every(c => selectedIds.has(c.id));
                            if (allSelected) clearSelection();
                            else selectAll();
                          }}
                          className={`w-8 h-8 rounded-full border-2 flex items-center justify-center transition-all ${
                            filteredInventory.length > 0 && filteredInventory.every(c => selectedIds.has(c.id))
                              ? 'bg-brand-lime border-brand-lime text-brand-charcoal'
                              : 'bg-transparent border-white/20 text-slate-500 hover:border-white/50'
                          }`}
                        >
                          <CheckCircle2 size={16} strokeWidth={3} />
                        </button>
                      </th>
                      <th className="px-8 py-4">Asset</th>
                      <th className="px-8 py-4">Details</th>
                      <th className="px-8 py-4 text-right">P-Price</th>
                      <th className="px-8 py-4 text-right">Market</th>
                      <th className="px-8 py-4 text-center">Trend</th>
                      <th className="px-8 py-4 text-center">Grade</th>
                      <th className="px-8 py-4 text-center">Liquidity</th>
                      <th className="px-8 py-4"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/50">
                    {filteredInventory.map((card) => (
                      <CardListRow
                        key={card.id}
                        card={card}
                        isSelected={selectedIds.has(card.id)}
                        onToggleSelect={toggleSelection}
                        onOpenLightbox={openLightbox}
                        {...cardActionHandlers}
                      />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Add Target Button */}
            <div className="flex justify-end">
              <button
                onClick={() => { setEditingTarget(null); setIsTargetModalOpen(true); }}
                className="flex items-center gap-3 px-8 py-4 bg-brand-lime hover:bg-white text-brand-charcoal font-black rounded-2xl transition-all shadow-xl shadow-brand-lime/20 active:scale-95 uppercase tracking-widest text-xs"
              >
                <Plus size={18} strokeWidth={4} />
                Add Target
              </button>
            </div>

            {targets.length === 0 ? (
              /* Empty State */
              <div className="flex flex-col items-center justify-center py-32 bg-brand-slate border border-dashed border-slate-800 rounded-[3rem] space-y-6">
                <div className="w-24 h-24 bg-brand-lime/5 rounded-full flex items-center justify-center border border-brand-lime/10">
                  <Target className="text-brand-lime" size={32} />
                </div>
                <div className="text-center space-y-2">
                  <h3 className="text-3xl font-bebas tracking-widest text-white">Target Feed Dormant</h3>
                  <p className="text-brand-muted max-w-sm font-medium">
                    Establish acquisition thresholds for your most wanted assets to receive real-time liquidity alerts.
                  </p>
                </div>
                <button
                  onClick={() => { setEditingTarget(null); setIsTargetModalOpen(true); }}
                  className="px-10 py-4 bg-brand-charcoal border border-brand-lime/30 text-brand-lime hover:bg-brand-lime hover:text-brand-charcoal font-black rounded-2xl transition-all uppercase tracking-widest text-xs"
                >
                  Initialize First Target
                </button>
              </div>
            ) : (
              /* Targets Grid */
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
                {targets.map((target) => (
                  <div
                    key={target.id}
                    className={`group bg-brand-slate border rounded-4xl overflow-hidden transition-all hover:shadow-xl ${target.status === 'acquired' ? 'border-brand-green/40' : 'border-slate-800 hover:border-brand-lime/40'
                      }`}
                  >
                    <div className="p-6 space-y-4">
                      {/* Header */}
                      <div className="flex items-start justify-between">
                        <div className="flex items-center gap-3">
                          <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${target.priority === 'High' ? 'bg-red-500/20' :
                            target.priority === 'Medium' ? 'bg-amber-500/20' : 'bg-slate-500/20'
                            }`}>
                            <Target className={`${target.priority === 'High' ? 'text-red-400' :
                              target.priority === 'Medium' ? 'text-amber-400' : 'text-slate-400'
                              }`} size={20} />
                          </div>
                          <div>
                            <span className={`text-[9px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full ${target.priority === 'High' ? 'bg-red-500/20 text-red-400' :
                              target.priority === 'Medium' ? 'bg-amber-500/20 text-amber-400' : 'bg-slate-500/20 text-slate-400'
                              }`}>
                              {target.priority}
                            </span>
                          </div>
                        </div>
                        {target.status === 'acquired' && (
                          <div className="flex items-center gap-1 text-brand-green text-[10px] font-black uppercase">
                            <CheckCircle2 size={14} /> Acquired
                          </div>
                        )}
                      </div>

                      {/* Player & Card Info */}
                      <div>
                        <h3 className="text-xl font-bold text-white mb-1">{target.player}</h3>
                        <p className="text-sm text-brand-muted font-medium line-clamp-2">{target.cardDescription}</p>
                      </div>

                      {target.pricingRationale && (
                        <div className="p-4 bg-brand-lime/5 border border-brand-lime/10 rounded-xl mb-4">
                          <div className="flex items-center gap-2 mb-2">
                            <Sparkles size={12} className="text-brand-lime" />
                            <span className="text-[9px] font-black text-brand-muted uppercase tracking-widest">Pricing Intelligence</span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-slate-300 italic">
                            "{target.pricingRationale}"
                          </p>
                        </div>
                      )}

                      {/* Target Price */}
                      <div className="bg-brand-charcoal/40 border border-slate-800/50 rounded-xl p-4">
                        <p className="text-[9px] font-black text-brand-muted uppercase tracking-widest mb-1">Target Price</p>
                        <p className="text-2xl font-mono font-bold text-brand-lime">
                          ${(target.targetPrice ?? 0).toLocaleString()}
                        </p>
                      </div>

                      {/* Meta */}
                      <div className="flex items-center gap-4 text-[10px] text-brand-muted font-medium">
                        <span className="flex items-center gap-1"><Trophy size={12} /> {target.sport}</span>
                        <span>{target.league}</span>
                        <span className="flex items-center gap-1"><Clock size={12} /> {new Date(target.createdAt).toLocaleDateString()}</span>
                      </div>

                      {/* Notes */}
                      {target.notes && (
                        <p className="text-xs text-slate-400 italic border-l-2 border-brand-lime/30 pl-3">
                          {target.notes}
                        </p>
                      )}

                      {/* Actions */}
                      <div className="flex gap-2 pt-2">
                        {target.status === 'active' && (
                          <button
                            onClick={() => markAcquired(target.id)}
                            className="flex-1 flex items-center justify-center gap-2 py-3 bg-brand-green/10 hover:bg-brand-green/20 border border-brand-green/30 text-brand-green rounded-xl text-[10px] font-black uppercase tracking-widest transition-all"
                          >
                            <CheckCircle2 size={14} /> Acquired
                          </button>
                        )}
                        <button
                          onClick={() => { setEditingTarget(target); setIsTargetModalOpen(true); }}
                          className="p-3 bg-brand-charcoal hover:bg-slate-800 border border-slate-800 text-white rounded-xl transition-all"
                        >
                          <Edit3 size={16} />
                        </button>
                        <button
                          onClick={() => {
                            if (confirm('Remove this target from your watchlist?')) {
                              deleteTarget(target.id);
                            }
                          }}
                          className="p-3 bg-brand-charcoal hover:bg-brand-red/20 border border-slate-800 text-brand-muted hover:text-brand-red rounded-xl transition-all"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Add/Edit Target Modal */}
        <AddTargetModal
          isOpen={isTargetModalOpen}
          onClose={() => { setIsTargetModalOpen(false); setEditingTarget(null); setInitialTargetData(null); }}
          onAdd={addTarget}
          editTarget={editingTarget}
          initialData={initialTargetData}
          onUpdate={updateTarget}
        />

        {/* Add/Edit Asset Modal */}
        <AddAssetModal
          isOpen={isAssetModalOpen}
          onClose={() => { setIsAssetModalOpen(false); setEditingAsset(null); setInitialAssetData(null); }}
          onAdd={handleAddCard}
          editCard={editingAsset}
          initialData={initialAssetData}
          onUpdate={updateCard}
        />

        <OCRIngestionModal
          isOpen={isOCRModalOpen}
          onClose={() => setIsOCRModalOpen(false)}
          onSuccess={handleVisionSuccess}
        />

        <GradingAuditModal
          isOpen={isGradingAuditOpen}
          onClose={() => setIsGradingAuditOpen(false)}
          onComplete={(res) => {
            logger.log('Visual Audit Complete:', res);
            setIsGradingAuditOpen(false);
          }}
        />

        <ImageLightbox
          isOpen={!!lightboxCard}
          onClose={() => setLightboxCard(null)}
          src={lightboxCard?.image}
          alt={lightboxCard?.player ?? ''}
          caption={lightboxCard ? `${lightboxCard.player} • ${lightboxCard.year} ${lightboxCard.manufacturer}` : undefined}
        />

        {priceHistoryCard && (
          <Suspense fallback={null}>
            <PriceHistoryModal
              isOpen
              onClose={() => setPriceHistoryCard(null)}
              card={priceHistoryCard}
            />
          </Suspense>
        )}

        {soldCompsCard && (
          <SoldCompsModal
            key={soldCompsCard.id}
            card={soldCompsCard}
            onClose={() => setSoldCompsCardId(null)}
            onSave={(patch) => updateCard(soldCompsCard.id, patch)}
          />
        )}

        <ConsignmentModal
          isOpen={!!consignmentCard}
          onClose={() => setConsignmentCard(null)}
          card={consignmentCard}
          inventory={inventory}
          onConsignmentStarted={async (cardId, patch) => {
            await updateCard(cardId, patch);
            setConsignmentCard(null);
          }}
          onConsignmentEnded={async (cardId) => {
            await updateCard(cardId, { status: 'active', consignment: undefined });
            setConsignmentCard(null);
          }}
        />

        {exitStrategyCard && (
          <ExitStrategyModal
            isOpen={isExitModalOpen}
            onClose={() => { setIsExitModalOpen(false); setExitStrategyCard(null); }}
            card={exitStrategyCard}
            onSave={handleSaveExitStrategy}
            onOpenBreakEven={openBreakEven}
          />
        )}

        {breakEvenCard && (
          <BreakEvenModal
            isOpen={!!breakEvenCard}
            onClose={() => setBreakEvenCard(null)}
            card={breakEvenCard}
          />
        )}

        {/* Grading Premium Modal */}
        <div className={`fixed inset-0 z-100 flex items-center justify-center p-4 transition-all duration-500 ${isPremiumModalOpen ? 'visible opacity-100' : 'invisible opacity-0'}`}>
          <div className="absolute inset-0 bg-black/90 backdrop-blur-xl" onClick={() => setIsPremiumModalOpen(false)} />
          <div className="relative w-full max-w-lg bg-brand-charcoal border border-slate-800 rounded-[2.5rem] shadow-2xl overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="p-6 border-b border-slate-800 flex justify-between items-center">
              <div className="flex items-center gap-3">
                <div className="p-2 bg-brand-lime/10 rounded-lg text-brand-lime text-xs font-black uppercase tracking-widest border border-brand-lime/20">
                  Phase 13
                </div>
                <h2 className="text-xl font-bebas tracking-wide text-white">Grading <span className="text-brand-lime">Premium</span></h2>
              </div>
              <button
                onClick={() => setIsPremiumModalOpen(false)}
                className="p-2 hover:bg-slate-800 rounded-full text-slate-400 transition-colors"
              >
                <Plus className="rotate-45" size={20} />
              </button>
            </div>
            <div className="p-6">
              {premiumCard && <GradingPremiumTool card={premiumCard} />}
            </div>
          </div>
        </div>

        {(() => {
          const fallbackShareProfile: UserProfile | null = userProfile ?? (user?.email
            ? {
                id: user.id ?? 'local-share',
                username: user.email.split('@')[0],
                displayName: user.email.split('@')[0],
                isPublic: true,
                joinedAt: new Date().toISOString(),
                alphaScore: 0,
                portfolioValue: stats.totalValue,
                roi: 0,
                tier: isDemoMode ? 'Demo' : 'Collector',
                bio: isDemoMode
                  ? 'Demo-mode share surface. Public page uses demo catalog when cloud is unavailable.'
                  : undefined,
              }
            : null);
          return fallbackShareProfile ? (
            <ShareAlphaModal
              isOpen={isShareModalOpen}
              onClose={() => setIsShareModalOpen(false)}
              profile={fallbackShareProfile}
              inventory={inventory}
              onToggleVisibility={(isPublic) => {
                setUserProfile({ ...fallbackShareProfile, isPublic });
              }}
            />
          ) : null;
        })()}
      </div>
    </div>
  );
};

export default Collection;
