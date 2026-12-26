import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SubtaskChecklist from '../../src/components/tasks/SubtaskChecklist';
import subtaskService from '../../src/services/subtaskService';
import { useAuth } from '../../src/context/AuthContext';

vi.mock('../../src/services/subtaskService', () => ({
  default: {
    addSubtask: vi.fn(),
    updateSubtask: vi.fn(),
    deleteSubtask: vi.fn(),
  },
}));

vi.mock('../../src/context/AuthContext', () => ({
  useAuth: vi.fn(),
}));

const toast = { error: vi.fn(), success: vi.fn() };
vi.mock('../../src/utils/ToastContext', () => ({
  useToast: () => toast,
}));

const ASSIGNEE = { id: 4, role: 'COLLABORATOR' };

const makeTask = (subtasks) => ({
  id: 1,
  assignees: [{ userId: ASSIGNEE.id }],
  subtasks,
});

const draft = { id: 20, title: 'Draft intro', isCompleted: false };
const review = { id: 21, title: 'Review', isCompleted: true };

describe('SubtaskChecklist', () => {
  beforeEach(() => {
    useAuth.mockReturnValue({ user: ASSIGNEE });
    toast.error.mockClear();
  });

  it('shows the items and the completed percentage', () => {
    render(<SubtaskChecklist task={makeTask([draft, review])} />);

    expect(screen.getByText('Draft intro')).toBeInTheDocument();
    expect(screen.getByText('1/2 done')).toBeInTheDocument();
    expect(screen.getByText('50%')).toBeInTheDocument();
  });

  it('adds a new item and notifies the parent', async () => {
    subtaskService.addSubtask.mockResolvedValue({
      success: true,
      data: { id: 22, title: 'Add charts', isCompleted: false },
    });
    const onChange = vi.fn();
    render(<SubtaskChecklist task={makeTask([])} onChange={onChange} />);

    await userEvent.type(screen.getByPlaceholderText('Add a checklist item...'), '  Add charts  ');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));

    expect(subtaskService.addSubtask).toHaveBeenCalledWith(1, 'Add charts');
    expect(await screen.findByText('Add charts')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Add a checklist item...')).toHaveValue('');
    expect(onChange).toHaveBeenCalled();
  });

  it('disables the Add button while the input is empty', () => {
    render(<SubtaskChecklist task={makeTask([])} />);

    expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  });

  it('ticks an item off straight away and saves it', async () => {
    subtaskService.updateSubtask.mockResolvedValue({ success: true });
    render(<SubtaskChecklist task={makeTask([draft])} />);

    await userEvent.click(screen.getByRole('checkbox', { name: 'Mark "Draft intro" as done' }));

    expect(screen.getByRole('checkbox')).toBeChecked();
    expect(subtaskService.updateSubtask).toHaveBeenCalledWith(20, { isCompleted: true });
  });

  it('un-ticks the item again and shows an error when saving fails', async () => {
    subtaskService.updateSubtask.mockRejectedValue({ response: { data: { message: 'Server error' } } });
    render(<SubtaskChecklist task={makeTask([draft])} />);

    await userEvent.click(screen.getByRole('checkbox'));

    await waitFor(() => expect(screen.getByRole('checkbox')).not.toBeChecked());
    expect(toast.error).toHaveBeenCalledWith('Server error');
  });

  it('deletes an item', async () => {
    subtaskService.deleteSubtask.mockResolvedValue({ success: true });
    render(<SubtaskChecklist task={makeTask([draft, review])} />);

    await userEvent.click(screen.getAllByRole('button', { name: 'Delete' })[0]);

    await waitFor(() => expect(screen.queryByText('Draft intro')).not.toBeInTheDocument());
    expect(subtaskService.deleteSubtask).toHaveBeenCalledWith(20);
  });

  it('is read-only for a collaborator who is not assigned to the task', () => {
    useAuth.mockReturnValue({ user: { id: 99, role: 'COLLABORATOR' } });
    render(<SubtaskChecklist task={makeTask([draft])} />);

    expect(screen.getByRole('checkbox')).toBeDisabled();
    expect(screen.queryByPlaceholderText('Add a checklist item...')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('is read-only for admins', () => {
    useAuth.mockReturnValue({ user: { id: 1, role: 'ADMIN' } });
    render(<SubtaskChecklist task={makeTask([])} />);

    expect(screen.getByText('No checklist items yet.')).toBeInTheDocument();
  });
});
