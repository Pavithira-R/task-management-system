import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ToastProvider } from '../../src/context/ToastProvider';
import { useToast } from '../../src/hooks/useToast';

const seen = [];

function ToastButton() {
  const toast = useToast();
  seen.push(toast);
  return (
    <button type="button" onClick={() => toast.success('Saved!')}>
      Save
    </button>
  );
}

describe('ToastProvider', () => {
  it('shows a toast message', async () => {
    render(
      <ToastProvider>
        <ToastButton />
      </ToastProvider>
    );

    await act(async () => screen.getByRole('button', { name: 'Save' }).click());

    expect(screen.getByText('Saved!')).toBeInTheDocument();
  });

  it('gives components the same toast object after a toast appears', async () => {
    seen.length = 0;
    render(
      <ToastProvider>
        <ToastButton />
      </ToastProvider>
    );

    await act(async () => screen.getByRole('button', { name: 'Save' }).click());

    // A new object here would re-render every component using toasts and re-run effects that depend on it
    expect(new Set(seen).size).toBe(1);
  });

  it('throws a clear error when used outside the provider', () => {
    const Broken = () => {
      useToast();
      return null;
    };

    expect(() => render(<Broken />)).toThrow('useToast must be used within ToastProvider');
  });
});
