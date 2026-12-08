
import React, { useMemo } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Zap } from 'lucide-react';
import { NAV_ITEMS } from '../constants/navItems';
import { PRIMARY_NAV_IDS } from '../lib/utils/productSurface';
import { useAlerts } from '../lib/utils/useAlerts.ts';
import { useSupabaseInventory } from '../lib/utils/useSupabaseInventory';
import { calculateAlphaScore } from '../lib/analytics/analytics.ts';

interface SidebarProps {
  isOpen: boolean;
  toggle: () => void;
}

interface HealthBucket {
  label: string;
  bar: string;
  text: string;
}

function getHealthBucket(score: number): HealthBucket {
  if (score >= 80) return { label: 'Strong', bar: 'bg-brand-lime', text: 'text-brand-lime' };
  if (score >= 60) return { label: 'Good', bar: 'bg-brand-lime', text: 'text-brand-lime' };
  if (score >= 40) return { label: 'Watch', bar: 'bg-amber-400', text: 'text-amber-400' };
  return { label: 'At Risk', bar: 'bg-brand-red', text: 'text-brand-red' };
}

const Sidebar: React.FC<SidebarProps> = ({ isOpen, toggle }) => {
  const location = useLocation();
  const { unreadCount } = useAlerts();
  const { inventory } = useSupabaseInventory();
  const primaryNavItems = NAV_ITEMS.filter(item => PRIMARY_NAV_IDS.includes(item.id as typeof PRIMARY_NAV_IDS[number]));

  const healthScore = useMemo(() => calculateAlphaScore(inventory), [inventory]);
  const healthBucket = useMemo(() => getHealthBucket(healthScore), [healthScore]);
  const showHealthPanel = inventory.length > 0;

  return (
    <>
      <aside
        aria-label="Main navigation"
        className={`fixed top-0 left-0 h-full z-40 glass-sidebar transition-all duration-300 hidden md:flex flex-col
      ${isOpen ? 'w-64' : 'w-20'}`}
      >
        <div className="p-6 flex items-center justify-between">
          <div className={`flex items-center gap-3 transition-opacity ${isOpen ? 'opacity-100' : 'opacity-0 w-0'}`}>
            <div className="bg-brand-lime p-1.5 rounded-lg shadow-lg shadow-brand-lime/20">
              <Zap className="text-brand-charcoal fill-current" size={20} />
            </div>
            <span className="font-bebas text-2xl tracking-wider whitespace-nowrap text-white">CardX</span>
          </div>
          <button
            onClick={toggle}
            aria-label={isOpen ? 'Collapse sidebar' : 'Expand sidebar'}
            className="p-1.5 rounded-lg bg-brand-slate border border-slate-800 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            {isOpen ? <ChevronLeft size={18} /> : <ChevronRight size={18} />}
          </button>
        </div>

        <nav aria-label="Primary" className="flex-1 px-3 space-y-1.5 mt-4">
          {primaryNavItems.map((item) => {
            const isActive = location.pathname === item.path ||
              (item.path !== '/' && location.pathname.startsWith(item.path));
            return (
              <Link
                key={item.id}
                to={item.path}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-3 px-3 py-3 rounded-xl transition-all group relative
                ${isActive
                    ? 'bg-brand-lime text-brand-charcoal font-bold'
                    : 'text-brand-muted hover:bg-brand-slate hover:text-slate-100'}`}
              >
                <div className={`relative ${isActive ? 'text-brand-charcoal' : 'text-brand-muted group-hover:text-brand-lime transition-colors'}`}>
                  {item.icon}
                  {item.id === 'alerts' && unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 bg-brand-red text-white text-[9px] font-black flex items-center justify-center rounded-full px-1 shadow-lg">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </div>
                {isOpen && <span className="text-[10px] font-black uppercase tracking-widest whitespace-nowrap">{item.label}</span>}
                {!isOpen && (
                  <div className="absolute left-full ml-4 px-3 py-1 bg-slate-800 text-white text-[10px] font-black uppercase tracking-widest rounded-sm opacity-0 group-hover:opacity-100 pointer-events-none transition-opacity">
                    {item.label}
                  </div>
                )}
              </Link>
            );
          })}
        </nav>

        {showHealthPanel && (
          <div className="p-6">
            <div className={`p-5 rounded-2xl bg-brand-slate border border-slate-800 transition-opacity ${isOpen ? 'opacity-100' : 'opacity-0 overflow-hidden'}`}>
              <p className="text-[10px] text-brand-muted font-black uppercase mb-3 tracking-widest">Portfolio Health</p>
              <div className="flex items-center justify-between mb-4">
                <span className="text-xs font-bold">{healthBucket.label}</span>
                <span className={`${healthBucket.text} text-xs font-bold`}>{healthScore}%</span>
              </div>
              <div className="h-1 bg-brand-charcoal rounded-full overflow-hidden">
                <div
                  className={`h-full ${healthBucket.bar}`}
                  style={{ width: `${healthScore}%` }}
                ></div>
              </div>
            </div>
          </div>
        )}
      </aside>
    </>
  );
};

export default Sidebar;
