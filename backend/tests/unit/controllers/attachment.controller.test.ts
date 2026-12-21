import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Role } from '@prisma/client';
import { AttachmentController } from '../../../src/controllers/attachment.controller';
import { StorageService } from '../../../src/services/storage.service';
import { prismaMock } from '../../helpers/prisma-mock';
import { asUser, mockNext, mockRequest, mockResponse } from '../../helpers/http';

describe('AttachmentController.downloadAttachment', () => {
  beforeEach(() => {
    prismaMock.attachment.findUnique.mockResolvedValue({
      id: 100,
      taskId: 1,
      projectId: null,
      storageKey: 'tasks/1/report.pdf',
      fileUrl: '',
      filename: 'report.pdf',
      mimeType: 'application/pdf',
    });
    prismaMock.task.findUnique.mockResolvedValue({ id: 1, projectId: 5 });
    vi.spyOn(StorageService, 'getDownloadUrl').mockResolvedValue('https://files.example.com/signed');
  });

  it('lets an admin download any attachment without a membership check', async () => {
    const res = mockResponse();
    const next = mockNext();

    await AttachmentController.downloadAttachment(
      mockRequest({ params: { id: '100' }, ...asUser(1, Role.ADMIN) }),
      res,
      next
    );

    expect(next).not.toHaveBeenCalled();
    expect(prismaMock.projectMember.findFirst).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json.mock.calls[0][0].data.url).toBe('https://files.example.com/signed');
  });

  it('blocks a collaborator who is not a member of the attachment\'s project', async () => {
    prismaMock.projectMember.findFirst.mockResolvedValue(null);
    const next = mockNext();

    await AttachmentController.downloadAttachment(
      mockRequest({ params: { id: '100' }, ...asUser(10, Role.COLLABORATOR) }),
      mockResponse(),
      next
    );

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(StorageService.getDownloadUrl).not.toHaveBeenCalled();
  });

  it('lets a project member download the attachment', async () => {
    prismaMock.projectMember.findFirst.mockResolvedValue({ projectId: 5, userId: 10 });
    const res = mockResponse();

    await AttachmentController.downloadAttachment(
      mockRequest({ params: { id: '100' }, ...asUser(10, Role.COLLABORATOR) }),
      res,
      mockNext()
    );

    expect(res.status).toHaveBeenCalledWith(200);
  });

  it('rejects an attachment ID that is not a number', async () => {
    const next = mockNext();

    await AttachmentController.downloadAttachment(
      mockRequest({ params: { id: 'abc' }, ...asUser(1, Role.ADMIN) }),
      mockResponse(),
      next
    );

    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 400 }));
  });
});
