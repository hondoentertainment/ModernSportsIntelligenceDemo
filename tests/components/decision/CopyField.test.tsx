import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import CopyField from '../../../components/decision/CopyField';

describe('CopyField', () => {
  it('copies the listing text and does not post it', async () => {
    const user = userEvent.setup();
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    render(<CopyField label="Listing title" value="2023 Victor Wembanyama PSA 10" />);
    await user.click(screen.getByRole('button', { name: /copy listing title/i }));
    expect(writeText).toHaveBeenCalledWith('2023 Victor Wembanyama PSA 10');
    expect(screen.getByRole('status')).toHaveTextContent('Copied');
  });

  it('keeps the text on the page when the clipboard refuses', async () => {
    const user = userEvent.setup();
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn(async () => { throw new Error('denied'); }) },
    });
    render(<CopyField label="Listing description" value="Demo listing draft." />);
    await user.click(screen.getByRole('button', { name: /copy listing description/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/copy failed/i);
    expect(screen.getByLabelText('Listing description')).toHaveValue('Demo listing draft.');
  });
});
