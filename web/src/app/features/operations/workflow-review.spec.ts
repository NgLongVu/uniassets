import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { PanelState } from '../../shared/side-panel';
import { OperationsApi } from './operations.api';
import { WorkflowReviewPanel, reviewApproved } from './workflow-review';

describe('Faculty and school approval workflow', () => {
  const actor = signal<any>(null);
  const post = vi.fn();
  const row = { id:'id', version:'v1', unitId:'BM_HTTT', creatorId:'department',
    review: { stage:'faculty_pending', facultyUnitId:'K_CNTT' } };
  beforeEach(() => {
    actor.set({ userId:'faculty', roles:[], permissions:[{ permission:'disposals.reviewfaculty', allUnits:false, unitIds:['K_CNTT','BM_HTTT'] }] });
    post.mockReset().mockResolvedValue({});
    TestBed.configureTestingModule({ imports:[WorkflowReviewPanel], providers:[
      { provide:AuthService, useValue:{actor} },
      { provide:OperationsApi, useValue:{post} },
      { provide:PanelState, useValue:{mayLeave:async()=>true} },
    ] });
  });
  function create(kind='disposals', item:any=row) {
    const fixture=TestBed.createComponent(WorkflowReviewPanel);
    fixture.componentRef.setInput('kind',kind); fixture.componentRef.setInput('row',item); fixture.detectChanges();
    return fixture;
  }
  it('offers the faculty a forwarding approval, without marking the asset disposed', async () => {
    const fixture=create();
    expect(fixture.nativeElement.textContent).toContain('Duyệt chuyển cấp trường');
    await fixture.componentInstance.review(true);
    expect(post).toHaveBeenCalledWith('workflows/disposals/id/review',{version:'v1',approve:true,reason:null});
    expect(reviewApproved(row)).toBe(false);
  });
  it('does not let another faculty review the proposal', () => {
    actor.set({ userId:'other',roles:[],permissions:[{permission:'disposals.reviewfaculty',allUnits:false,unitIds:['K_KINHTE']}] });
    expect(create().componentInstance.canReview()).toBe(false);
  });
  it('does not let the school skip faculty approval', () => {
    actor.set({userId:'manager',roles:[],permissions:[{permission:'disposals.reviewschool',allUnits:true,unitIds:[]}]});
    const fixture=create();
    expect(fixture.componentInstance.canReview()).toBe(false);
    fixture.componentRef.setInput('row',{...row,review:{...row.review,stage:'school_pending'}});
    fixture.detectChanges(); expect(fixture.componentInstance.canReview()).toBe(true);
  });
  it('requires a return reason and sends the current version', async () => {
    const component=create().componentInstance;
    await component.review(false); expect(post).not.toHaveBeenCalled();
    component.reason.setValue('Bổ sung kết quả kiểm tra thiết bị');
    await component.review(false);
    expect(post).toHaveBeenCalledWith('workflows/disposals/id/review',expect.objectContaining({approve:false,version:'v1',reason:'Bổ sung kết quả kiểm tra thiết bị'}));
  });
  it('requires department verification before faculty approval of a damage report', () => {
    actor.set({userId:'faculty',roles:[],permissions:[{permission:'repairs.reviewfaculty',allUnits:false,unitIds:['K_CNTT']}]});
    const fixture=create('tickets'); expect(fixture.componentInstance.canReview()).toBe(false);
    fixture.componentRef.setInput('row',{...row,verifiedAt:'2026-12-06T10:00:00Z'});
    fixture.detectChanges(); expect(fixture.componentInstance.canReview()).toBe(true);
  });
  it('lets the requesting department revise and resubmit a returned proposal', async () => {
    actor.set({userId:'department',roles:[{roleCode:'department'}],permissions:[{permission:'disposals.create',allUnits:false,unitIds:['BM_HTTT']}]});
    const fixture=create('disposals',{...row,review:{...row.review,stage:'returned',returnReason:'Thiếu thông tin'}});
    fixture.componentInstance.revision.setValue('Thiết bị hỏng, đã bổ sung kết quả kiểm tra');
    await fixture.componentInstance.resubmit();
    expect(post).toHaveBeenCalledWith('workflows/disposals/id/resubmit',expect.objectContaining({version:'v1',revision:'Thiết bị hỏng, đã bổ sung kết quả kiểm tra'}));
  });
});
