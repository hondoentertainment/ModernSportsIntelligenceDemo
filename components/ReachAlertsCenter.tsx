import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { CardInventory, TargetWatchlist } from '../types';
import {
  REACH_ALERT_DISCLOSURE,
  buildReachDrafts,
  readReachHistory,
  recordReachAlerts,
  type ReachAlertRecord,
} from '../lib/alerts/reachAlerts';
import {
  WEEKLY_DIGEST_DISCLOSURE,
  readDigestOptIn,
  renderWeeklyDigestHtml,
  sendWeeklyDigest,
  setDigestOptIn,
} from '../lib/alerts/weeklyDigest';
import { demoDeals } from '../lib/deals/belowCompsFeed';
import { reportDigestSections, buildWeeklyIntelligence } from '../lib/reports/weeklyIntelligence';
import { getAlertPreferences, isWithinQuietHours } from '../lib/utils/alertPreferences';

interface Props {
  inventory: CardInventory[];
  targets: TargetWatchlist[];
}

const ReachAlertsCenter: React.FC<Props> = ({ inventory, targets }) => {
  const [history, setHistory] = useState<ReachAlertRecord[]>(() => readReachHistory());
  const [optedIn, setOptedIn] = useState(() => readDigestOptIn());
  const [sendNote, setSendNote] = useState<string | null>(null);
  const quiet = isWithinQuietHours(new Date(), getAlertPreferences());

  const refreshInbox = () => {
    const drafts = buildReachDrafts({ inventory, targets, deals: demoDeals() });
    recordReachAlerts(drafts, { deliver: false, notify: () => false });
    setHistory(readReachHistory());
    return drafts;
  };

  useEffect(() => {
    refreshInbox();
    // Inventory identity is stable for a given book; re-check when it changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inventory, targets]);

  const report = useMemo(
    () => buildWeeklyIntelligence({ inventory, deals: demoDeals(), alerts: history }),
    [inventory, history]
  );
  const html = useMemo(
    () =>
      renderWeeklyDigestHtml({
        title: 'MSI weekly digest',
        disclosure: WEEKLY_DIGEST_DISCLOSURE,
        sections: reportDigestSections(report),
      }),
    [report]
  );

  const deliver = () => {
    const drafts = buildReachDrafts({ inventory, targets, deals: demoDeals() });
    recordReachAlerts(drafts, { deliver: true });
    setHistory(readReachHistory());
    setSendNote(
      quiet
        ? 'Quiet hours are on. Alerts stayed in history and were not pushed.'
        : 'Delivery checked against this device. Server push still needs owner-held VAPID keys.'
    );
  };

  const previewSend = async () => {
    const result = await sendWeeklyDigest({ html, optedIn });
    if (result.status === 'opted_out')
      setSendNote('Digest is off. Turn it on to queue a send. Nothing was emailed.');
    else if (result.status === 'quiet_hours')
      setSendNote('Quiet hours held the digest. Nothing was emailed.');
    else
      setSendNote(
        'No digest webhook is configured. The HTML stays on this page and nothing was emailed.'
      );
  };

  return (
    <section
      aria-label="Alerts center"
      className="space-y-4 rounded-2xl border border-slate-800 bg-brand-slate p-4"
    >
      <div className="space-y-1">
        <h2 className="text-lg font-bold text-white">Alerts center</h2>
        <p className="text-xs leading-relaxed text-slate-400">{REACH_ALERT_DISCLOSURE}</p>
        {quiet && (
          <p className="text-sm text-amber-200">
            Quiet hours are on. Pushes and the digest stay held.
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2 sm:flex-row">
        <button
          type="button"
          onClick={deliver}
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-brand-lime px-4 text-sm font-bold text-brand-charcoal"
        >
          Deliver alerts
        </button>
        <Link
          to="/weekly-intelligence"
          className="inline-flex min-h-[44px] items-center text-sm font-bold text-brand-lime"
        >
          Weekly intelligence
        </Link>
      </div>
      {sendNote && (
        <p role="status" className="text-sm text-slate-200">
          {sendNote}
        </p>
      )}
      <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">History</h3>
      {history.length === 0 ? (
        <p className="text-sm text-slate-400">No price, move, deal, or graded-watch alerts yet.</p>
      ) : (
        <ul aria-label="Alert history" className="space-y-2">
          {history.slice(0, 12).map(alert => (
            <li key={alert.id} className="rounded-xl border border-slate-800 px-3 py-2">
              <p className="text-sm text-white">{alert.title}</p>
              <p className="text-xs text-slate-400">
                {alert.kind.replace(/_/g, ' ')} · {alert.delivery.replace(/_/g, ' ')}
              </p>
            </li>
          ))}
        </ul>
      )}
      <div className="space-y-2 border-t border-slate-800 pt-3">
        <h3 className="text-xs font-black uppercase tracking-widest text-slate-400">
          Weekly email digest
        </h3>
        <p className="text-xs text-slate-400">{WEEKLY_DIGEST_DISCLOSURE}</p>
        <label className="flex min-h-[44px] items-center gap-2 text-sm text-white">
          <input
            type="checkbox"
            checked={optedIn}
            onChange={event => {
              setDigestOptIn(event.target.checked);
              setOptedIn(event.target.checked);
            }}
          />
          Opt in to the weekly digest
        </label>
        <button
          type="button"
          onClick={() => {
            void previewSend();
          }}
          className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-700 px-4 text-sm font-bold text-white"
        >
          Queue digest
        </button>
        <iframe
          title="Weekly email digest preview"
          sandbox=""
          srcDoc={html}
          className="h-64 w-full rounded-xl border border-slate-800 bg-white"
        />
      </div>
    </section>
  );
};

export default ReachAlertsCenter;
