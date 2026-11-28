import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { OperationsApi, OrgUnit } from './operations.api';
import { StructureTree } from './structure-tree';

describe('Cây đơn vị và phòng', () => {
  const get = vi.fn();
  const units: OrgUnit[] = [
    { id: 'school', name: 'Trường', type: 'school', parentId: null, version: '', directRooms: 0, subtreeRooms: 1 },
    { id: 'faculty', name: 'Khoa', type: 'faculty', parentId: 'school', version: '', directRooms: 0, subtreeRooms: 1 },
    { id: 'center', name: 'Trung tâm', type: 'center', parentId: 'faculty', version: '', directRooms: 1, subtreeRooms: 1 },
  ];
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ items: [], total: 0, page: 1 });
    TestBed.configureTestingModule({ providers: [{ provide: OperationsApi, useValue: { get } }] });
  });
  function create() {
    const fixture = TestBed.createComponent(StructureTree);
    fixture.componentRef.setInput('units', units);
    fixture.detectChanges();
    return fixture;
  }
  it('loads rooms only when the corresponding branch is opened', async () => {
    const fixture = create();
    expect(get).not.toHaveBeenCalled();
    expect(fixture.componentInstance.visible().map(x => x.unit.id)).toEqual(['school', 'faculty']);
    await fixture.componentInstance.toggle(units[1]);
    await fixture.componentInstance.toggle(units[2]);
    expect(get).toHaveBeenCalledWith('structure/rooms', { unitId: 'center', page: 1, pageSize: 20 });
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('ignores room responses after the visible scope changes', async () => {
    let resolve!: (value: unknown) => void;
    get.mockImplementation(() => new Promise(r => { resolve = r; }));
    const fixture = create();
    const pending = fixture.componentInstance.toggle(units[2]);
    fixture.componentRef.setInput('units', [units[0]]);
    fixture.detectChanges();
    resolve({ items: [{ room: { id: 'hidden' } }], total: 1, page: 1 });
    await pending;
    expect(fixture.componentInstance.rooms()).toEqual({});
  });
});
