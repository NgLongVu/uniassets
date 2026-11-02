import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { OperationsApi, Room } from './operations.api';
import { StructurePage } from './structure.page';

describe('Chọn phòng từ cây cơ cấu', () => {
  it('shows A15 in its own unit after another faculty and page were selected', async () => {
    const room: Room = {
      id: 'room-a15', code: 'A15', name: 'PHÒNG A15', unitId: 'HOA_DAI_CUONG',
      version: '', createdAt: '', updatedAt: '',
    };
    const get = vi.fn(async (path: string) => {
      if (path === 'structure/rooms') {
        return { items: [{ room, responsiblePerson: null, assetCount: 1 }], total: 1, page: 1, pageSize: 20 };
      }
      return [];
    });
    TestBed.configureTestingModule({ providers: [
      { provide: OperationsApi, useValue: { get } },
      { provide: AuthService, useValue: {} },
    ] });
    const page = TestBed.runInInjectionContext(() => new StructurePage());
    page.selectedUnit.set('KHOA_KINH_TE');
    page.roomSearch.setValue('B-101');
    page.roomPage.set(5);

    await page.selectRoom(room);

    expect(get).toHaveBeenCalledWith('structure/rooms', expect.objectContaining({
      unitId: 'HOA_DAI_CUONG', search: 'A15', page: 1,
    }));
    expect(page.selectedUnit()).toBe(room.unitId);
    expect(page.roomSearch.value).toBe('A15');
    expect(page.rooms().map(row => row.id)).toEqual([room.id]);
    expect(page.viewingRoom()).toBe(room);
    page.viewingRoom.set(null);
    expect(page.rooms()[0].code).toBe('A15');
  });
});
