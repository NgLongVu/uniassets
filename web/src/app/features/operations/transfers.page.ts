import { Pagination, PageSelection, loadPage } from '../../shared/pagination';
import { LookupSelect } from '../../shared/lookup-select';
import { LookupOption } from '../../shared/lookup.api';
import { FieldFeedback } from '../../shared/field-feedback';
import { SidePanel } from '../../shared/side-panel';
import { StatusBadge } from '../../shared/status-badge';
import { Component, OnInit, computed, signal } from '@angular/core';
import { unitPath } from './unit-options';
import { DatePipe } from '@angular/common';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import { Page } from '../users/users.api';
import { emptyVersion, OperationPage, OrgUnit, Transfer } from './operations.api';
import { buildTransferDocumentHtml, openLegalDocumentPreview } from '../../shared/legal-document';

function ancestorsOf(units: readonly OrgUnit[], id: string) {
  const parent = new Map(units.map((unit) => [unit.id, unit.parentId]));
  const result = new Set<string>();
  for (let next = parent.get(id); next && !result.has(next); next = parent.get(next)) result.add(next);
  return result;
}
/** Giao xuống đúng một cấp, cùng đơn vị, cùng cấp hoặc lên cấp trên; không giao vượt cấp xuống đơn vị nhỏ hơn. */
export function transferAllowed(units: readonly OrgUnit[], from: string, to: string) {
  if (from === to) return true;
  const parent = units.find((unit) => unit.id === to)?.parentId ?? null;
  if (parent === from) return true;
  const ancestors = ancestorsOf(units, from);
  return ancestors.has(to) || (parent !== null && ancestors.has(parent));
}

@Component({
  selector: 'app-transfers-page',
  imports: [
    Pagination,
    LookupSelect,
    FieldFeedback,
    SidePanel,
    StatusBadge,
    OperationState,
    ReactiveFormsModule,
    DatePipe,
  ],
  templateUrl: './transfers.page.html',
})
export class TransfersPage extends OperationPage implements OnInit {
  readonly rows = signal<Transfer[]>([]);
  readonly total = signal(0);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly editing = signal(false);
  readonly selected = signal<Transfer | null>(null);
  readonly incomingOnly = signal(false);
  readonly incomingCount = signal(0);
  readonly assetStatus = signal('good');
  readonly form = new FormGroup({
    assetId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    toUnitId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    toRoomId: new FormControl('', { nonNullable: true }),
    receiver: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    reason: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(3)],
    }),
  });
  // Phòng nhận được tra cứu trong đơn vị nhận, không theo phạm vi xem phòng của bên giao.
  readonly destinationUnit = toSignal(
    this.form.controls.toUnitId.valueChanges.pipe(map((value) => value.trim())),
    { initialValue: '' },
  );
  // Gợi ý đơn vị nhận theo cơ cấu: khi đã chọn tài sản, chỉ còn đơn vị được nhận từ đơn vị đang quản lý tài sản
  // (giao xuống một cấp, cùng cấp hoặc trả lên cấp trên). Máy chủ kiểm tra lại cùng quy tắc.
  readonly destinationUnits = signal<OrgUnit[]>([]);
  readonly sourceUnit = signal('');
  readonly destinationOptions = computed(() => {
    const all = this.destinationUnits();
    const from = this.sourceUnit();
    return all
      .filter((unit) => unit.type !== 'school' && (!from || transferAllowed(all, from, unit.id)))
      .map((unit) => ({ id: unit.id, label: unitPath(all, unit.id) }))
      .sort((a, b) => a.label.localeCompare(b.label, 'vi'));
  });
  assetChosen(asset: LookupOption | null) {
    if (this.selected()) return;
    this.sourceUnit.set(asset?.unitId ?? '');
    const unit = this.form.controls.toUnitId;
    if (unit.value && asset && !transferAllowed(this.destinationUnits(), asset.unitId, unit.value.trim())) {
      unit.setValue('');
      this.form.controls.toRoomId.setValue('');
    }
  }
  // Đơn vị mà tài khoản đang đăng nhập được xác nhận nhận bàn giao.
  receivingUnits() {
    const scope = this.auth.actor()?.permissions.find((p) => p.permission === 'transfers.confirm');
    if (!scope) return '';
    if (scope.allUnits) return 'tất cả đơn vị';
    const ids = scope.unitIds;
    const top = ids.filter((id) => !ids.includes(this.destinationUnits().find((u) => u.id === id)?.parentId ?? ''));
    return top.map((id) => this.destinationName(id).split(' → ').pop()).join(', ') + (top.length < ids.length ? ' và các đơn vị trực thuộc' : '');
  }
  destinationName(id: string) {
    return this.destinationOptions().find((unit) => unit.id === id)?.label ?? this.unitName(id);
  }
  readonly correction = signal(false);
  readonly correctionReason = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(5)],
  });
  async ngOnInit() {
    await this.load();
  }
  async load() {
    await this.fetch(async () => {
      await this.references();
      if (['transfers.create', 'transfers.update', 'transfers.confirm'].some((p) => this.auth.has(p))) {
        const options = await this.api.get<{ id: string; name: string; type: string; parentId: string | null }[]>('lookups/transfer-units');
        this.destinationUnits.set(options.map((unit) => ({ ...unit, version: '' })));
      }
      if (this.auth.has('transfers.confirm')) {
        const incoming = await this.api.get<Page<Transfer>>('transfers', { incoming: 'true', pageSize: 1 });
        this.incomingCount.set(incoming.total);
      }
      const data = await loadPage(
        (page, pageSize) => this.api.get<Page<Transfer>>('transfers', { page, pageSize, incoming: String(this.incomingOnly()) }),
        this.page(),
        this.pageSize(),
      );
      this.page.set(data.page);
      this.rows.set(data.items);
      this.total.set(data.total);
    });
  }
  async paginate(selection: PageSelection) {
    this.page.set(selection.page);
    this.pageSize.set(selection.pageSize);
    await this.load();
  }
  async filterIncoming(incoming: boolean) {
    this.incomingOnly.set(incoming);
    this.page.set(1);
    await this.load();
  }
  selectAssetStatus(event: Event) {
    this.assetStatus.set((event.target as HTMLSelectElement).value);
    this.form.controls.assetId.setValue('');
    // Đưa vào kho chỉ chọn phòng kho: bỏ phòng đã chọn theo loại bàn giao trước.
    this.form.controls.toRoomId.setValue('');
  }
  // Chọn phòng khi chưa có đơn vị nhận thì lấy đơn vị quản lý của phòng đó.
  roomChosen(room: LookupOption | null) {
    const unit = this.form.controls.toUnitId;
    if (room && !unit.value.trim() && unit.enabled) {
      unit.setValue(room.unitId);
      unit.markAsDirty();
    }
  }
  edit(row: Transfer | null, correction = false) {
    this.assetStatus.set('good');
    this.sourceUnit.set(row?.fromUnitId ?? '');
    this.selected.set(row);
    this.correction.set(correction);
    this.correctionReason.reset();
    this.form.enable();
    this.form.reset({
      assetId: row?.assetId ?? '',
      toUnitId: row?.toUnitId ?? '',
      toRoomId: row?.toRoomId ?? '',
      receiver: row?.receiver ?? '',
      reason: row?.reason ?? '',
    });
    if (row) this.form.controls.assetId.disable();
    if (row?.status === 'confirmed' && !correction) {
      this.form.controls.toUnitId.disable();
      this.form.controls.toRoomId.disable();
    }
    if (correction) {
      this.form.controls.receiver.disable();
      this.form.controls.reason.disable();
    }
    this.editing.set(true);
  }
  async save() {
    if (this.form.invalid || (this.correction() && this.correctionReason.invalid)) return;
    const row = this.selected();
    const v = this.form.getRawValue();
    await this.perform(
      async () => {
        const input = { ...v, toRoomId: v.toRoomId || null, version: row?.version ?? emptyVersion };
        if (row && this.correction())
          await this.api.post('transfers/' + row.id + '/correction', {
            toUnitId: v.toUnitId,
            toRoomId: v.toRoomId || null,
            reason: this.correctionReason.value,
            version: row.version,
          });
        else if (row) await this.api.put('transfers/' + row.id, input);
        else await this.api.post('transfers', input);
        this.editing.set(false);
      },
      this.correction()
        ? 'Đã điều chỉnh đích phiếu và vị trí tài sản, có lưu lịch sử.'
        : row?.status === 'confirmed'
          ? 'Đã lưu người nhận và lý do; giữ nguyên vị trí tài sản.'
          : 'Đã lưu phiếu chờ nhận. Tài sản chưa đổi vị trí cho đến khi bên nhận xác nhận.',
    );
  }
  printDocument(row: Transfer) {
    const html = buildTransferDocumentHtml(row, {
      fromUnitName: row.fromUnitName || this.unitName(row.fromUnitId),
      fromRoomName: row.fromRoomName || this.roomName(row.fromRoomId),
      toUnitName: row.toUnitName || this.unitName(row.toUnitId),
      toRoomName: row.toRoomName || this.roomName(row.toRoomId),
    });
    openLegalDocumentPreview(html, 'Biên bản bàn giao, tiếp nhận tài sản');
  }
  process(row: Transfer, action: 'confirm' | 'cancel' | 'delete') {
    this.confirmation.set({
      message:
        action === 'confirm'
          ? 'Xác nhận nhận ' +
            (row.assetName || this.assetName(row.assetId)) +
            '? Vị trí và đơn vị tài sản sẽ thay đổi.'
          : action === 'cancel'
            ? 'Hủy phiếu bàn giao này?'
            : 'Xóa phiếu đang chờ nhận?',
      run: () =>
        this.perform(
          () =>
            action === 'delete'
              ? this.api.delete('transfers/' + row.id, row.version)
              : this.api.post('transfers/' + row.id + '/' + action, { version: row.version }),
          'Đã xử lý phiếu bàn giao.',
        ),
    });
  }
}
