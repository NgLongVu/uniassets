import { errorMessage, Page } from '../users/users.api';
import { FieldFeedback } from '../../shared/field-feedback';
import { SidePanel } from '../../shared/side-panel';
import { Component, OnInit, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import { emptyVersion, OperationPage, OrgUnit, Room } from './operations.api';

@Component({
  selector: 'app-structure-page',
  imports: [FieldFeedback, SidePanel, OperationState, ReactiveFormsModule],
  templateUrl: './structure.page.html',
})
export class StructurePage extends OperationPage implements OnInit {
  readonly selectedUnit = signal('');
  readonly roomPage = signal(1);
  readonly roomTotal = signal(0);
  readonly roomSearch = new FormControl('', { nonNullable: true });
  readonly roomFilter = new FormGroup({ search: this.roomSearch });
  private roomRequest = 0;
  async selectUnit(id: string) {
    this.selectedUnit.set(id);
    await this.searchRooms();
  }
  async searchRooms() {
    this.roomPage.set(1);
    await this.load();
  }
  async moveRooms(delta: number) {
    this.roomPage.update((p) => p + delta);
    await this.load();
  }
  unitType(type: string) {
    return (
      (
        { school: 'Trường', faculty: 'Khoa', department: 'Bộ môn', group: 'Nhóm' } as Record<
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
      pageSize: 20,
      unitId: this.selectedUnit(),
      search: this.roomSearch.value,
    };
    this.loading.set(true);
    this.failedLoad.set(false);
    this.error.set('');
    try {
      await this.references();
      const data = await this.api.get<Page<Room>>('rooms', params);
      if (request !== this.roomRequest) return;
      this.rooms.set(data.items);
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
      parentId: unit?.parentId ?? '',
    });
    this.unitOpen.set(true);
  }
  editRoom(room: Room | null) {
    this.roomEdit.set(room);
    this.roomForm.reset({
      code: room?.code ?? '',
      name: room?.name ?? '',
      unitId: room?.unitId ?? '',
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
    if (this.roomForm.invalid) return;
    const row = this.roomEdit();
    await this.perform(async () => {
      const input = { ...this.roomForm.getRawValue(), version: row?.version ?? emptyVersion };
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
