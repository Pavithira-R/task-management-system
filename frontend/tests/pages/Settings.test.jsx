import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Settings from '../../src/pages/Settings';
import { useAuth } from '../../src/hooks/useAuth';

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../src/hooks/useToast', () => ({
  useToast: () => ({ success: vi.fn(), error: vi.fn() }),
}));

vi.mock('../../src/components/DashboardLayout', () => ({
  default: ({ children }) => <div>{children}</div>,
}));

describe('Settings', () => {
  const updateProfile = vi.fn();

  beforeEach(() => {
    useAuth.mockReturnValue({
      user: { id: 1, name: 'Pavi', email: 'pavi@example.com', role: 'PROJECT_MANAGER' },
      updateProfile,
      changePassword: vi.fn(),
    });
  });

  it('keeps focus in the name field while typing', async () => {
    render(<Settings />);
    const nameInput = screen.getByPlaceholderText('Enter your full name');

    await userEvent.clear(nameInput);
    await userEvent.type(nameInput, 'Pavithira Rajkumar');

    // If the input were re-created on every keystroke, focus would be lost and only the first letter would be typed
    expect(screen.getByPlaceholderText('Enter your full name')).toHaveValue('Pavithira Rajkumar');
    expect(screen.getByPlaceholderText('Enter your full name')).toHaveFocus();
  });

  it('keeps the password visible after toggling it while typing', async () => {
    render(<Settings />);
    const [currentPassword] = screen.getAllByPlaceholderText('••••••••');

    await userEvent.type(currentPassword, 'Secret#1');
    const toggle = currentPassword.parentElement.querySelector('button');
    await userEvent.click(toggle);
    await userEvent.type(screen.getAllByPlaceholderText('••••••••')[0], '23');

    const field = screen.getAllByPlaceholderText('••••••••')[0];
    expect(field).toHaveAttribute('type', 'text');
    expect(field).toHaveValue('Secret#123');
  });
});
