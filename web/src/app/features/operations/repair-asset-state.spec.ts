import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { PanelState } from '../../shared/side-panel';
import { OperationsApi, Ticket } from './operations.api';
import { RepairAssetState } from './repair-asset-state';

describe('Assigned technician device state', () => {
  const ticket: Ticket = {
    id: 'ticket',
    version: 'ticket-v',
    createdAt: '',
    updatedAt: '',
    unitId: 'unit',
    assetId: 'asset',
    assetVersion: 'asset-v',
    assetStatus: 'repair',
    roomId: null,
    description: 'Thiết bị bị hỏng',
    creatorId: 'reporter',
    technicianId: 'me',
    status: 'progress',
    cost: 0,
    result: '',
  };
  const post = vi.fn();
  const mayLeave = vi.fn();
  beforeEach(() => {
    post.mockReset().mockResolvedValue({});
    mayLeave.mockReset().mockResolvedValue(true);
    TestBed.configureTestingModule({
      imports: [RepairAssetState],
      providers: [
        {
          provide: AuthService,
          useValue: {
            actor: signal({
              userId: 'me',
              permissions: [{ permission: 'repairs.update', allUnits: false, unitIds: ['unit'] }],
            }),
          },
        },
        { provide: OperationsApi, useValue: { post } },
        { provide: PanelState, useValue: { mayLeave } },
      ],
    });
  });
  function create() {
    const fixture = TestBed.createComponent(RepairAssetState);
    fixture.componentRef.setInput('ticket', ticket);
    fixture.detectChanges();
    return fixture;
  }
  it('shows all four physical states separately from ticket progress', () => {
    const fixture = create();
    expect(
      [...fixture.nativeElement.querySelectorAll('select option')].map((x: any) =>
        x.textContent.trim(),
      ),
    ).toEqual(['Hoạt động tốt', 'Hỏng', 'Đang sửa chữa', 'Ngừng sử dụng']);
  });
  it('hides device changes for another assignee, completed tickets and room-only reports', () => {
    const fixture = create();
    for (const changed of [
      { ...ticket, technicianId: 'someone-else' },
      { ...ticket, status: 'done' },
      { ...ticket, assetId: null },
    ]) {
      fixture.componentRef.setInput('ticket', changed);
      fixture.detectChanges();
      expect(fixture.nativeElement.querySelector('form')).toBeNull();
    }
  });
  it('keeps the diagnosis when parent busy changes and an update fails', async () => {
    const fixture = create();
    const component = fixture.componentInstance;
    component.form.setValue({ status: 'good', reason: 'Đã sửa và kiểm tra hoạt động ổn định' });
    fixture.componentRef.setInput('busy', true);
    fixture.detectChanges();
    expect(component.form.controls.reason.value).toContain('Đã sửa');
    fixture.componentRef.setInput('busy', false);
    fixture.detectChanges();
    post.mockRejectedValueOnce(new Error('Mất kết nối'));
    await component.save();
    expect(component.form.controls.reason.value).toContain('Đã sửa');
    expect(component.error()).not.toBe('');
    expect(post).toHaveBeenCalledWith('tickets/ticket/asset-status', {
      status: 'good',
      reason: 'Đã sửa và kiểm tra hoạt động ổn định',
      ticketVersion: 'ticket-v',
      assetVersion: 'asset-v',
    });
  });
  it('does not discard another repair form when discard is cancelled', async () => {
    const fixture = create();
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('otherDirty', true);
    fixture.detectChanges();
    component.form.setValue({ status: 'retired', reason: 'Thiết bị hư hỏng không còn sử dụng' });
    mayLeave.mockResolvedValueOnce(false);
    await component.save();
    expect(post).not.toHaveBeenCalled();
    expect(component.form.controls.status.value).toBe('retired');
  });
  it('uses repairOutcome while waiting for return while assetStatus stays repair', async () => {
    const fixture = create();
    fixture.componentRef.setInput('ticket', {
      ...ticket,
      requiresHandover: true,
      sentAt: '2026-04-01T00:00:00Z',
      status: 'waiting',
      assetStatus: 'repair',
      repairOutcome: 'good',
    });
    fixture.detectChanges();
    const component = fixture.componentInstance;
    expect(component.form.controls.status.value).toBe('good');
    component.form.setValue({ status: 'repair', reason: 'Phát hiện thêm lỗi cần kiểm tra lại' });
    await component.save();
    expect(post).toHaveBeenCalledWith('tickets/ticket/asset-status', {
      status: 'repair',
      reason: 'Phát hiện thêm lỗi cần kiểm tra lại',
      ticketVersion: 'ticket-v',
      assetVersion: 'asset-v',
    });
  });
});
