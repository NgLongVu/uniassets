import { OrgUnit } from './operations.api';
import { transferAllowed } from './transfers.page';

const unit = (id: string, parentId: string | null): OrgUnit => ({ id, name: id, type: '', parentId, version: '' });
const tree = [
  unit('TRUONG', null), unit('QT', 'TRUONG'), unit('KA', 'TRUONG'), unit('KB', 'TRUONG'),
  unit('A1', 'KA'), unit('TTA', 'KA'), unit('B1', 'KB'),
];

describe('transferAllowed', () => {
  it('cho phép giao xuống một cấp, xếp phòng trong đơn vị và trả lên cấp trên', () => {
    expect(transferAllowed(tree, 'QT', 'KA')).toBe(true);
    expect(transferAllowed(tree, 'KA', 'A1')).toBe(true);
    expect(transferAllowed(tree, 'KA', 'TTA')).toBe(true);
    expect(transferAllowed(tree, 'A1', 'A1')).toBe(true);
    expect(transferAllowed(tree, 'A1', 'KA')).toBe(true);
    expect(transferAllowed(tree, 'A1', 'QT')).toBe(true);
  });

  it('chặn giao vượt cấp xuống đơn vị nhỏ hơn', () => {
    expect(transferAllowed(tree, 'QT', 'A1')).toBe(false);
    expect(transferAllowed(tree, 'QT', 'TTA')).toBe(false);
    expect(transferAllowed(tree, 'KB', 'A1')).toBe(false);
    expect(transferAllowed(tree, 'A1', 'B1')).toBe(false);
  });
});
