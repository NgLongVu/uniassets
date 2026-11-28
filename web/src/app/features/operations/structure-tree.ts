import { Component, OnChanges, SimpleChanges, inject, input, output, signal } from '@angular/core';
import { OperationsApi, OrgUnit, Room, RoomDirectoryRow } from './operations.api';
import { Page, errorMessage } from '../users/users.api';
import { Icon } from '../../shared/icon';

interface BranchRooms {
  rows: RoomDirectoryRow[];
  total: number;
  page: number;
  loading: boolean;
  error: string;
}
@Component({
  selector: 'app-structure-tree',
  imports: [Icon],
  templateUrl: './structure-tree.html',
  styleUrl: './structure-tree.scss',
})
export class StructureTree implements OnChanges {
  readonly units = input.required<OrgUnit[]>();
  readonly selectedId = input('');
  readonly disabled = input(false);
  readonly unitSelected = output<string>();
  readonly roomSelected = output<Room>();
  readonly expanded = signal(new Set<string>());
  readonly rooms = signal<Record<string, BranchRooms>>({});
  private readonly api = inject(OperationsApi);
  private generation = 0;
  ngOnChanges(changes: SimpleChanges) {
    if (!changes['units'] && !changes['selectedId']) return;
    this.generation++;
    const existing = new Set(this.units().map((x) => x.id));
    const expanded = new Set([...this.expanded()].filter((x) => existing.has(x)));
    for (const unit of this.units())
      if (!unit.parentId || !existing.has(unit.parentId)) expanded.add(unit.id);
    let selected = this.units().find((x) => x.id === this.selectedId());
    const seen = new Set<string>();
    while (selected && !seen.has(selected.id)) {
      seen.add(selected.id);
      expanded.add(selected.id);
      selected = this.units().find((x) => x.id === selected!.parentId);
    }
    this.expanded.set(expanded);
    this.rooms.set({});
    for (const id of expanded)
      if ((this.units().find((x) => x.id === id)?.directRooms ?? 0) > 0) void this.loadRooms(id);
  }
  label(unit: OrgUnit) {
    return (
      (
        {
          school: 'Trường',
          faculty: 'Khoa',
          department: 'Bộ môn',
          center: 'Trung tâm trực thuộc khoa',
          office: 'Phòng ban',
          group: 'Nhóm / tổ',
        } as Record<string, string>
      )[unit.type] ?? unit.type
    );
  }
  expandable(unit: OrgUnit) {
    return (unit.directRooms ?? 0) > 0 || this.units().some((x) => x.parentId === unit.id);
  }
  visible() {
    const rows: { unit: OrgUnit; depth: number }[] = [];
    const seen = new Set<string>();
    const ids = new Set(this.units().map((x) => x.id));
    const visit = (unit: OrgUnit, depth: number) => {
      if (seen.has(unit.id)) return;
      seen.add(unit.id);
      rows.push({ unit, depth });
      if (this.expanded().has(unit.id))
        for (const child of this.units()
          .filter((x) => x.parentId === unit.id)
          .sort((a, b) => a.name.localeCompare(b.name, 'vi')))
          visit(child, depth + 1);
    };
    for (const unit of this.units().filter((x) => !x.parentId || !ids.has(x.parentId)))
      visit(unit, 0);
    return rows;
  }
  async toggle(unit: OrgUnit) {
    const expanded = new Set(this.expanded());
    if (expanded.has(unit.id)) expanded.delete(unit.id);
    else expanded.add(unit.id);
    this.expanded.set(expanded);
    if (expanded.has(unit.id) && (unit.directRooms ?? 0) > 0 && !this.rooms()[unit.id])
      await this.loadRooms(unit.id);
  }
  select(unit: OrgUnit) {
    this.unitSelected.emit(unit.id);
  }
  async loadRooms(id: string, append = false) {
    const generation = this.generation;
    const previous = this.rooms()[id];
    if (previous?.loading) return;
    const page = append ? (previous?.page ?? 0) + 1 : 1;
    this.rooms.update((rows) => ({
      ...rows,
      [id]: {
        rows: append ? (previous?.rows ?? []) : [],
        total: previous?.total ?? 0,
        page: append ? (previous?.page ?? 0) : 0,
        loading: true,
        error: '',
      },
    }));
    try {
      const data = await this.api.get<Page<RoomDirectoryRow>>('structure/rooms', {
        unitId: id,
        page,
        pageSize: 20,
      });
      if (generation !== this.generation) return;
      this.rooms.update((rows) => ({
        ...rows,
        [id]: {
          rows: append ? [...(previous?.rows ?? []), ...data.items] : data.items,
          total: data.total,
          page: data.page,
          loading: false,
          error: '',
        },
      }));
    } catch (error) {
      if (generation === this.generation)
        this.rooms.update((rows) => ({
          ...rows,
          [id]: { ...rows[id], loading: false, error: errorMessage(error) },
        }));
    }
  }
}
