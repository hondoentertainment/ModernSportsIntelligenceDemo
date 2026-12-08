import { describe, expect, it, vi } from 'vitest';
import {
  escapeHtml,
  readDigestOptIn,
  renderWeeklyDigestHtml,
  sendWeeklyDigest,
  setDigestOptIn,
} from '../../lib/alerts/weeklyDigest';
import { setAlertPreferences } from '../../lib/utils/alertPreferences';

const html = renderWeeklyDigestHtml({
  title: 'Week',
  disclosure: 'Demo only',
  sections: [{ heading: 'Deals', lines: ['<script>alert(1)</script>'] }],
});

describe('weekly digest', () => {
  it('escapes HTML and does not include a raw script tag', () => {
    expect(escapeHtml(`<script>"'`)).toBe('&lt;script&gt;&quot;&#39;');
    expect(html).toContain('&lt;script&gt;');
    expect(html).not.toContain('<script>');
  });

  it('does not call a transport without keys, when opted out, or during quiet hours', async () => {
    const transport = vi.fn(async () => undefined);
    setDigestOptIn(false);
    expect(readDigestOptIn()).toBe(false);
    const optedOut = await sendWeeklyDigest({
      html,
      transport,
      env: { MSI_WEEKLY_DIGEST_WEBHOOK: 'https://example.test/hook' },
    });
    expect(optedOut.status).toBe('opted_out');

    setDigestOptIn(true);
    setAlertPreferences({
      quietHoursEnabled: true,
      quietHoursStart: '00:00',
      quietHoursEnd: '23:59',
    });
    const quiet = await sendWeeklyDigest({
      html,
      now: new Date('2026-12-08T15:00:00.000Z'),
      transport,
      env: { MSI_WEEKLY_DIGEST_WEBHOOK: 'https://example.test/hook' },
    });
    expect(quiet.status).toBe('quiet_hours');

    setAlertPreferences({ quietHoursEnabled: false });
    const missing = await sendWeeklyDigest({ html, transport, env: {} });
    expect(missing.status).toBe('noop_no_keys');
    expect(transport).not.toHaveBeenCalled();

    const stubbed = await sendWeeklyDigest({
      html,
      env: { MSI_WEEKLY_DIGEST_WEBHOOK: 'https://example.test/hook' },
    });
    expect(stubbed.status).toBe('noop_no_transport');
  });
});
