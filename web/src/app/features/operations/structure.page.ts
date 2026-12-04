import { Pagination, PageSelection, loadPage, pageCount } from '../../shared/pagination';
import { errorMessage, Page } from '../users/users.api';
import { FieldFeedback } from '../../shared/field-feedback';
import { SidePanel } from '../../shared/side-panel';
import { Component, OnInit, signal } from '@angular/core';
import { RoomContents } from './room-contents';
import { StructureTree } from './structure-tree';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import {
  emptyVersion,
  OperationPage,
  OrgUnit,
  Room,
  Building,
  StaffMember,
  RoomDirectoryRow,
} from './operations.api';

@Component({
  selector: 'app-structure-page',
  imports: [Pagination, FieldFeedback, SidePanel, OperationState, ReactiveFormsModule, RoomContents, StructureTree],
  templateUrl: './structure.page.html',
  styleUrl: './structure.page.scss',
})
export class StructurePage extends OperationPage implements OnInit {
  readonly viewingRoom = signal<Room | null>(null);
  readonly roomFaculty = new FormControl('', { nonNullable: true, validators: Validators.required });
  selectedOrgUnit() { return this.units().find(x => x.id === this.selectedUnit()); }
  globalUnitPermission(permission: string) { return this.auth.actor()?.permissions.some(x => x.permission === permission && x.allUnits) ?? false; }
  roomRoots() {
    return this.units().filter(x => ['school','faculty','office'].includes(x.type) || x.type === 'department' && /^Phòng\s/i.test(x.name));
  }
  private roomRoot(id: string) {
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      seen.add(id);
      const unit = this.units().find(x => x.id === id);
      if (!unit) return '';
      if (this.roomRoots().some(x => x.id === id)) return id;
      id = unit.parentId ?? '';
    }
    return '';
  }
  addUnit(type: 'center' | 'office') {
    this.editUnit(null);
    const root = this.roomRoot(this.selectedUnit());
    const faculty = this.units().find(x => x.id === root && x.type === 'faculty');
    this.unitForm.patchValue({type,parentId:type === 'center' ? faculty?.id ?? '' : this.selectedUnit() || 'TRUONG'});
  }
  unitPath(id: string): string {
    const names: string[] = [];
    const seen = new Set<string>();
    while (id && !seen.has(id)) {
      seen.add(id);
      const unit = this.units().find(x => x.id === id);
      if (!unit) break;
      names.unshift(unit.name);
      id = unit.parentId ?? '';
    }
    return names.join(' → ');
  }
  roomUnitOptions() {
    const root = this.roomFaculty.value;
    return this.treeUnits().filter(entry => {
      if (!root || entry.unit.isContext) return false;
      let unit: OrgUnit | undefined = entry.unit;
      const seen = new Set<string>();
      while (unit && !seen.has(unit.id)) {
        if (unit.id === root) return true;
        seen.add(unit.id);
        unit = this.units().find(x => x.id === unit!.parentId);
      }
      return false;
    });
  }
  selectRoomFaculty() {
    this.roomForm.controls.unitId.setValue('');
    this.roomForm.markAsDirty();
  }
  readonly catalog = signal<'rooms' | 'buildings' | 'staff'>('rooms');
  readonly staffPage = signal(1);
  readonly staffPageSize = signal(20);
  readonly buildingPage = signal(1);
  readonly buildingPageSize = signal(20);
  readonly staffSearch = new FormControl('', { nonNullable: true });
  readonly staffFilter = new FormGroup({ search: this.staffSearch });
  filteredStaff() {
    const search = this.staffSearch.value.trim().toLocaleLowerCase('vi');
    return this.staff().filter((row) =>
      `${row.code} ${row.fullName} ${row.jobTitle} ${this.unitName(row.unitId)}`
        .toLocaleLowerCase('vi')
        .includes(search),
    );
  }
  visibleStaff() {
    return this.filteredStaff().slice(
      (this.staffPage() - 1) * this.staffPageSize(),
      this.staffPage() * this.staffPageSize(),
    );
  }
  visibleBuildings() {
    return this.buildings().slice(
      (this.buildingPage() - 1) * this.buildingPageSize(),
      this.buildingPage() * this.buildingPageSize(),
    );
  }
  paginateStaff(selection: PageSelection) {
    this.staffPage.set(selection.page);
    this.staffPageSize.set(selection.pageSize);
  }
  paginateBuildings(selection: PageSelection) {
    this.buildingPage.set(selection.page);
    this.buildingPageSize.set(selection.pageSize);
  }
  readonly buildings = signal<Building[]>([]);
  readonly staff = signal<StaffMember[]>([]);
  readonly campusEdit = signal<'building' | 'staff' | null>(null);
  readonly campusRow = signal<Building | StaffMember | null>(null);
  readonly campusForm = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: Validators.required }),
    name: new FormControl('', { nonNullable: true, validators: Validators.required }),
    unitId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    detail: new FormControl('', { nonNullable: true }),
  });
  buildingName(id: string | null | undefined) {
    return this.buildings().find((x) => x.id === id)?.name ?? 'Chưa chọn tòa nhà';
  }
  staffName(id: string | null | undefined) {
    return this.staff().find((x) => x.id === id)?.fullName ?? 'Chưa phân công';
  }
  roomKind(kind: string | undefined) {
    return (
      (
        {
          classroom: 'Phòng học',
          computer_lab: 'Phòng máy',
          laboratory: 'Phòng thí nghiệm',
          office: 'Văn phòng',
          warehouse: 'Kho',
          technical: 'Phòng kỹ thuật',
        } as Record<string, string>
      )[kind ?? ''] ?? 'Phòng học'
    );
  }
  editCampus(type: 'building' | 'staff', row: Building | StaffMember | null) {
    this.campusEdit.set(type);
    this.campusRow.set(row);
    this.campusForm.reset({
      code: row?.code ?? '',
      name: row ? ('name' in row ? row.name : row.fullName) : '',
      unitId: row?.unitId ?? '',
      detail: row ? ('address' in row ? row.address : row.jobTitle) : '',
    });
  }
  async saveCampus() {
    if (this.campusForm.invalid) return;
    const kind = this.campusEdit();
    const row = this.campusRow();
    const v = this.campusForm.getRawValue();
    await this.perform(async () => {
      const data =
        kind === 'building'
          ? {
              code: v.code,
              name: v.name,
              unitId: v.unitId,
              address: v.detail,
              version: row?.version ?? emptyVersion,
            }
          : {
              code: v.code,
              fullName: v.name,
              unitId: v.unitId,
              jobTitle: v.detail,
              userId: row && 'userId' in row ? row.userId : null,
              version: row?.version ?? emptyVersion,
            };
      const url = kind === 'building' ? 'buildings' : 'staff';
      if (row) await this.api.put(url + '/' + row.id, data);
      else await this.api.post(url, data);
      this.campusEdit.set(null);
    }, 'Đã lưu danh mục.');
  }
  readonly selectedUnit = signal('');
  readonly roomPage = signal(1);
  readonly roomPageSize = signal(20);
  private appliedRoomSearch = '';
  readonly roomTotal = signal(0);
  readonly roomSearch = new FormControl('', { nonNullable: true });
  readonly roomFilter = new FormGroup({ search: this.roomSearch });
  private roomRequest = 0;
  async selectRoom(room: Room) {
    this.selectedUnit.set(room.unitId);
    this.roomSearch.setValue(room.code);
    this.viewingRoom.set(room);
    await this.searchRooms();
  }
  async selectUnit(id: string) {
    this.selectedUnit.set(id);
    await this.searchRooms();
  }
  async searchRooms() {
    this.appliedRoomSearch = this.roomSearch.value;
    this.roomPage.set(1);
    await this.load();
  }
  async paginateRooms(selection: PageSelection) {
    this.roomPage.set(selection.page);
    this.roomPageSize.set(selection.pageSize);
    await this.load();
  }
  unitType(type: string) {
    return (
      (
        { school: 'Trường', faculty: 'Khoa', department: 'Bộ môn', center: 'Trung tâm trực thuộc khoa', office: 'Phòng ban', group: 'Phòng ban / nhóm' } as Record<
          string,
          string
        >
      )[type] ?? type
    );
  }
  treeUnits() {
    const rows = this.units();
    const output: { unit: OrgUnit; depth: number }[] = [];
    const visited = new Set<string>();
    const walk = (parent: string | null, depth: number) => {
      for (const unit of rows.filter((x) => x.parentId === parent)) {
        if (visited.has(unit.id)) continue;
        visited.add(unit.id);
        output.push({ unit, depth });
        walk(unit.id, depth + 1);
      }
    };
    walk(null, 0);
    for (const unit of rows) {
      if (!visited.has(unit.id)) {
        visited.add(unit.id);
        output.push({ unit, depth: 0 });
        walk(unit.id, 1);
      }
    }
    return output;
  }
  filteredRooms() {
    return this.rooms();
  }
  readonly unitEdit = signal<OrgUnit | null>(null);
  readonly roomEdit = signal<Room | null>(null);
  readonly unitOpen = signal(false);
  readonly roomOpen = signal(false);
  readonly unitForm = new FormGroup({
    id: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(80)],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    type: new FormControl('department', { nonNullable: true }),
    parentId: new FormControl('', { nonNullable: true }),
  });
  readonly roomForm = new FormGroup({
    buildingId: new FormControl('', { nonNullable: true }),
    responsibleStaffId: new FormControl('', { nonNullable: true }),
    kind: new FormControl('classroom', { nonNullable: true }),
    capacity: new FormControl(150, {
      nonNullable: true,
      validators: [Validators.required, Validators.min(1), Validators.max(2000)],
    }),
    code: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.maxLength(80)],
    }),
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    unitId: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
  async ngOnInit() {
    await this.load();
  }
  async load() {
    const request = ++this.roomRequest;
    const params = {
      page: this.roomPage(),
      pageSize: this.roomPageSize(),
      unitId: this.selectedUnit(),
      includeDescendants: 'true',
      search: this.appliedRoomSearch,
    };
    this.loading.set(true);
    this.failedLoad.set(false);
    this.error.set('');
    try {
      this.units.set(await this.api.get<OrgUnit[]>('structure/tree'));
      this.buildings.set(await this.api.get<Building[]>('buildings'));
      this.staff.set(await this.api.get<StaffMember[]>('staff'));
      const data = await loadPage(
        (page, pageSize) => this.api.get<Page<RoomDirectoryRow>>('structure/rooms', { ...params, page, pageSize }),
        this.roomPage(),
        this.roomPageSize(),
      );
      if (request !== this.roomRequest) return;
      this.roomPage.set(data.page);
      this.staffPage.set(
        Math.min(this.staffPage(), pageCount(this.filteredStaff().length, this.staffPageSize())),
      );
      this.buildingPage.set(
        Math.min(this.buildingPage(), pageCount(this.buildings().length, this.buildingPageSize())),
      );
      this.rooms.set(data.items.map(row => ({...row.room,responsiblePerson:row.responsiblePerson,assetCount:row.assetCount})));
      this.roomTotal.set(data.total);
    } catch (e) {
      if (request === this.roomRequest) {
        this.failedLoad.set(true);
        this.error.set(errorMessage(e));
      }
    } finally {
      if (request === this.roomRequest) this.loading.set(false);
    }
  }
  editUnit(unit: OrgUnit | null) {
    this.unitEdit.set(unit);
    this.unitForm.reset({
      id: unit?.id ?? '',
      name: unit?.name ?? '',
      type: unit?.type ?? 'department',
      parentId: unit?.parentId ?? this.selectedUnit(),
    });
    this.unitOpen.set(true);
  }
  editRoom(room: Room | null) {
    this.roomFaculty.setValue(this.roomRoot(room?.unitId ?? this.selectedUnit()));
    this.roomEdit.set(room);
    this.roomForm.reset({
      buildingId: room?.buildingId ?? '',
      responsibleStaffId: room?.responsibleStaffId ?? '',
      kind: room?.kind ?? 'classroom',
      capacity: room?.capacity ?? 150,
      code: room?.code ?? '',
      name: room?.name ?? '',
      unitId: room?.unitId ?? (this.selectedOrgUnit()?.isContext ? '' : this.selectedUnit()),
    });
    this.roomOpen.set(true);
  }
  async saveUnit() {
    if (this.unitForm.invalid) return;
    const v = this.unitForm.getRawValue();
    const row = this.unitEdit();
    await this.perform(async () => {
      const input = { ...v, parentId: v.parentId || null, version: row?.version ?? emptyVersion };
      if (row) await this.api.put('units/' + encodeURIComponent(row.id), input);
      else await this.api.post('units', input);
      this.unitOpen.set(false);
    }, 'Đã lưu đơn vị.');
  }
  async saveRoom() {
    if (this.roomForm.invalid || this.roomFaculty.invalid) return;
    const row = this.roomEdit();
    await this.perform(async () => {
      const v = this.roomForm.getRawValue();
      const input = {
        ...v,
        buildingId: v.buildingId || null,
        responsibleStaffId: v.responsibleStaffId || null,
        version: row?.version ?? emptyVersion,
      };
      if (row) await this.api.put('rooms/' + row.id, input);
      else await this.api.post('rooms', input);
      this.roomOpen.set(false);
    }, 'Đã lưu phòng.');
  }
  remove(type: string, row: OrgUnit | Room) {
    this.confirmation.set({
      message: 'Xóa ' + row.name + '? Chỉ xóa được khi không có dữ liệu liên kết.',
      run: () =>
        this.perform(
          () => this.api.delete(type + '/' + encodeURIComponent(row.id), row.version),
          'Đã xóa danh mục.',
        ),
    });
  }
}
