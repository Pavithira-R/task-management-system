import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import Register from '../../src/pages/Register';
import { useAuth } from '../../src/hooks/useAuth';

vi.mock('../../src/hooks/useAuth', () => ({
  useAuth: vi.fn(),
}));

vi.mock('../../src/hooks/useTheme', () => ({
  useTheme: () => ({ isDarkMode: false, toggleTheme: vi.fn() }),
}));

const renderPage = () =>
  render(
    <MemoryRouter>
      <Register />
    </MemoryRouter>,
  );

describe('Register', () => {
  const register = vi.fn();

  beforeEach(() => {
    register.mockReset();
    useAuth.mockReturnValue({ register });
  });

  it('asks for a name before sending the request', async () => {
    renderPage();
    await userEvent.type(screen.getByLabelText('Email address'), 'jane@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Request access' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Please enter your full name.');
    expect(register).not.toHaveBeenCalled();
  });

  it('rejects an invalid email address', async () => {
    renderPage();
    await userEvent.type(screen.getByLabelText('Full name'), 'Jane Smith');
    await userEvent.type(screen.getByLabelText('Email address'), 'not-an-email');
    await userEvent.click(screen.getByRole('button', { name: 'Request access' }));

    expect(screen.getByRole('alert')).toHaveTextContent('valid email address');
    expect(register).not.toHaveBeenCalled();
  });

  it('sends the trimmed name and email and shows a confirmation', async () => {
    register.mockResolvedValue({});
    renderPage();
    await userEvent.type(screen.getByLabelText('Full name'), '  Jane Smith ');
    await userEvent.type(screen.getByLabelText('Email address'), ' jane@example.com ');
    await userEvent.click(screen.getByRole('button', { name: 'Request access' }));

    expect(register).toHaveBeenCalledWith('Jane Smith', 'jane@example.com');
    expect(await screen.findByRole('status')).toHaveTextContent('Request submitted!');
    expect(screen.getByRole('button', { name: 'Request submitted' })).toBeDisabled();
  });

  it('shows the server error when the request fails', async () => {
    register.mockRejectedValue(new Error('A request for this email already exists.'));
    renderPage();
    await userEvent.type(screen.getByLabelText('Full name'), 'Jane Smith');
    await userEvent.type(screen.getByLabelText('Email address'), 'jane@example.com');
    await userEvent.click(screen.getByRole('button', { name: 'Request access' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('A request for this email already exists.');
    expect(screen.getByRole('button', { name: 'Request access' })).toBeEnabled();
  });

  it('links back to the sign-in page', () => {
    renderPage();
    expect(screen.getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  });
});
