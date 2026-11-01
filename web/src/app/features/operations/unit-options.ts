import { OrgUnit } from './operations.api';

const types: Record<string, string> = {
  school: 'Trường',
  faculty: 'Khoa',
  department: 'Bộ môn',
  center: 'Trung tâm trực thuộc khoa',
  office: 'Phòng ban',
  group: 'Nhóm / tổ',
};

export function unitPath(units: readonly OrgUnit[], id: string): string {
  const byId = new Map(units.map((unit) => [unit.id, unit]));
  const names: string[] = [];
  const seen = new Set<string>();
  while (id && !seen.has(id)) {
    seen.add(id);
    const unit = byId.get(id);
    if (!unit) break;
    names.unshift(unit.name);
    id = unit.parentId ?? '';
  }
  return names.join(' → ') || id;
}

export function unitOptionGroups(
  units: readonly OrgUnit[],
  allowed: (unit: OrgUnit) => boolean = () => true,
) {
  const groups = Object.entries(types).map(([type, label]) => ({
    type,
    label,
    options: units
      .filter((unit) => unit.type === type && !unit.isContext && allowed(unit))
      .map((unit) => ({ id: unit.id, label: unitPath(units, unit.id) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi')),
  }));
  const other = units
    .filter((unit) => !types[unit.type] && !unit.isContext && allowed(unit))
    .map((unit) => ({ id: unit.id, label: unitPath(units, unit.id) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  if (other.length) groups.push({ type: 'other', label: 'Đơn vị khác', options: other });
  return groups.filter(
    (group) => group.options.length || ['center', 'office'].includes(group.type),
  );
}

export function unitTypeLabel(type: string): string {
  return types[type] ?? 'Đơn vị';
}
