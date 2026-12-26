import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import AdminUsers from '../../src/pages/AdminUsers';
import adminService from '../../src/services/adminService';

vi.mock('../../src/services/adminService', () => ({
  default: {
    getUsersList: vi.fn(),
    getRegistrationRequests: vi.fn(),
    approveRegistrationRequest: vi.fn(),
    rejectRegistrationRequest: vi.fn(),
  },
}));

// The real layout loads the sidebar, notifications and sockets; only the page content matters here
vi.mock('../../src/components/DashboardLayout', () => ({
  default: ({ children }) => <div>{children}</div>,
}));

const toast = { error: vi.fn(), success: vi.fn() };
vi.mock('../../src/hooks/useToast', () => ({
  useToast: () => toast,
}));

const pendingRequest = { id: 7, name: 'Nimal Perera', email: 'nimal@example.com', status: 'PENDING', createdAt: '2026-12-20T10:00:00Z' };
const rejectedRequest = { id: 8, name: 'Old Request', email: 'old@example.com', status: 'REJECTED', createdAt: '2026-12-01T10:00:00Z' };

const renderPage = (url = '/admin/users') =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <AdminUsers />
    </MemoryRouter>
  );

describe('AdminUsers user search', () => {
  beforeEach(() => {
    adminService.getUsersList.mockReset().mockResolvedValue({ success: true, data: [] });
    adminService.getRegistrationRequests.mockResolvedValue({ success: true, data: [] });
  });

  it('searches when the form is submitted, not on every keystroke', async () => {
    renderPage();
    await waitFor(() => expect(adminService.getUsersList).toHaveBeenCalledTimes(1));

    await userEvent.type(screen.getByPlaceholderText('Search name/email...'), 'raj');
    expect(adminService.getUsersList).toHaveBeenCalledTimes(1);

    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(adminService.getUsersList).toHaveBeenLastCalledWith('raj', null));
  });
});

describe('AdminUsers access requests', () => {
  beforeEach(() => {
    adminService.getUsersList.mockResolvedValue({ success: true, data: [] });
    adminService.getRegistrationRequests.mockResolvedValue({ success: true, data: [pendingRequest, rejectedRequest] });
  });

  it('shows the number of pending requests on the tab', async () => {
    renderPage();

    const tab = screen.getByRole('tab', { name: /Access Requests/ });
    expect(await within(tab).findByText('1')).toBeInTheDocument();
  });

  it('lists only pending requests on the Access Requests tab', async () => {
    renderPage();

    await userEvent.click(screen.getByRole('tab', { name: /Access Requests/ }));

    expect(await screen.findByText('Nimal Perera')).toBeInTheDocument();
    expect(screen.getByText('nimal@example.com')).toBeInTheDocument();
    expect(screen.queryByText('Old Request')).not.toBeInTheDocument();
  });

  it('opens the tab directly from ?tab=requests', async () => {
    renderPage('/admin/users?tab=requests');

    expect(await screen.findByText('Nimal Perera')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Access Requests/ })).toHaveAttribute('aria-selected', 'true');
  });

  it('approves a request with the chosen role', async () => {
    adminService.approveRegistrationRequest.mockResolvedValue({
      success: true,
      data: { name: 'Nimal Perera', email: 'nimal@example.com' },
    });
    renderPage('/admin/users?tab=requests');

    await userEvent.click(await screen.findByRole('button', { name: 'Approve' }));
    expect(screen.getByText('Approve Access Request')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Confirm Approval' }));

    expect(adminService.approveRegistrationRequest).toHaveBeenCalledWith(7, 3); // default role: Collaborator
    expect(await screen.findByText(/Account successfully registered/)).toBeInTheDocument();
    expect(screen.getByText('No pending access requests.')).toBeInTheDocument();
  });

  it('rejects a request after confirmation', async () => {
    adminService.rejectRegistrationRequest.mockResolvedValue({ success: true });
    renderPage('/admin/users?tab=requests');

    await userEvent.click(await screen.findByRole('button', { name: 'Reject' }));
    // The confirmation dialog adds a second "Reject" button; it is rendered last
    expect(screen.getByText('Reject Request')).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Reject' }).at(-1));

    expect(adminService.rejectRegistrationRequest).toHaveBeenCalledWith(7);
    await waitFor(() => expect(screen.queryByText('Nimal Perera')).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith('Access request rejected successfully.');
  });
});
