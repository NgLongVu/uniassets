import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { PanelState } from '../../shared/side-panel';
import { OperationsApi, Ticket } from './operations.api';
import { RepairAssetState } from './repair-asset-state';

describe('Assigned technician device state', () => {
  const ticket: Ticket = {
    review: { stage: 'approved' },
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
    component.form.setValue({ status: 'good', reason: 'Đã sửa và kiểm tra hoạt động ổn định', cost: 500000 });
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
      cost: 500000,
      ticketVersion: 'ticket-v',
      assetVersion: 'asset-v',
    });
  });
  it('does not discard another repair form when discard is cancelled', async () => {
    const fixture = create();
    const component = fixture.componentInstance;
    fixture.componentRef.setInput('otherDirty', true);
    fixture.detectChanges();
    component.form.setValue({ status: 'retired', reason: 'Thiết bị hư hỏng không còn sử dụng', cost: 0 });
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
    component.form.setValue({ status: 'repair', reason: 'Phát hiện thêm lỗi cần kiểm tra lại', cost: 0 });
    await component.save();
    expect(post).toHaveBeenCalledWith('tickets/ticket/asset-status', {
      status: 'repair',
      reason: 'Phát hiện thêm lỗi cần kiểm tra lại',
      cost: 0,
      ticketVersion: 'ticket-v',
      assetVersion: 'asset-v',
    });
  });
  it('explains the handover requirement instead of silently hiding the editor', () => {
    const fixture = create();
    fixture.componentRef.setInput('ticket', { ...ticket, status: 'received', requiresHandover: true });
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('Chưa bàn giao thiết bị đi sửa');
  });
  it('allows an administrator to update an assigned technicians device', () => {
    const fixture = create();
    TestBed.inject(AuthService).actor.set({ userId: 'admin', permissions: [
      { permission: 'repairs.update', allUnits: true, unitIds: [] },
      { permission: 'repairs.assign', allUnits: true, unitIds: [] },
    ] } as any);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('form')).not.toBeNull();
  });
  it('saves a cost correction without requiring a different physical state', async () => {
    const fixture = create();
    const component = fixture.componentInstance;
    component.form.setValue({ status: 'repair', reason: 'Bổ sung chi phí kiểm tra nguồn', cost: 150000 });
    await component.save();
    expect(post).toHaveBeenCalledWith('tickets/ticket/asset-status', expect.objectContaining({
      status: 'repair', cost: 150000, reason: 'Bổ sung chi phí kiểm tra nguồn',
    }));
  });
  it('rejects negative costs and amounts with more than two decimal places', async () => {
    const fixture = create();
    const component = fixture.componentInstance;
    for (const cost of [-1, 12.345]) {
      component.form.setValue({ status: 'good', reason: 'Đã sửa và kiểm tra nguồn', cost });
      await component.save();
    }
    expect(post).not.toHaveBeenCalled();
  });
});
