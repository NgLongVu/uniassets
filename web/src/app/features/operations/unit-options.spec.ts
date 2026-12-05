import { OrgUnit } from './operations.api';
import { unitOptionGroups, unitPath } from './unit-options';

describe('Đơn vị quản lý tài sản', () => {
  const unit = (id: string, name: string, type: string, parentId: string | null): OrgUnit => ({
    id,
    name,
    type,
    parentId,
    version: '',
  });
  const units = [
    unit('school', 'Trường', 'school', null),
    unit('faculty', 'Khoa Công nghệ', 'faculty', 'school'),
    unit('center', 'Trung tâm thực hành', 'center', 'faculty'),
    unit('office', 'Phòng Đào tạo', 'office', 'school'),
  ];
  it('groups centers and offices with their full parent paths', () => {
    const groups = unitOptionGroups(units);
    expect(groups.find((x) => x.type === 'center')).toEqual({
      type: 'center',
      label: 'Trung tâm trực thuộc khoa',
      options: [{ id: 'center', label: 'Trường → Khoa Công nghệ → Trung tâm thực hành' }],
    });
    expect(groups.find((x) => x.type === 'office')?.options).toEqual([
      { id: 'office', label: 'Trường → Phòng Đào tạo' },
    ]);
  });
  it('keeps parent context without making it selectable outside the create permission', () => {
    const groups = unitOptionGroups(units, (unit) => unit.id === 'center');
    expect(groups.flatMap((x) => x.options).map((x) => x.id)).toEqual(['center']);
    expect(groups[0].options[0].label).toContain('Khoa Công nghệ');
  });
  it('handles missing ancestors, unknown types and cyclic legacy data', () => {
    expect(unitPath([units[2]], 'center')).toBe('Trung tâm thực hành');
    expect(unitPath([], 'missing')).toBe('missing');
    expect(unitPath([unit('a', 'A', 'center', 'b'), unit('b', 'B', 'faculty', 'a')], 'a')).toBe(
      'B → A',
    );
    expect(
      unitOptionGroups([unit('legacy', 'Đơn vị cũ', '', null)]).flatMap((x) => x.options),
    ).toEqual([{ id: 'legacy', label: 'Đơn vị cũ' }]);
  });
});
