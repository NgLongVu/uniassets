import { Pagination, PageSelection, loadPage } from '../../shared/pagination';
import { WorkflowReviewPanel, reviewApproved, reviewLabel } from './workflow-review';
import { LookupSelect } from '../../shared/lookup-select';
import { FieldFeedback } from '../../shared/field-feedback';
import { SidePanel } from '../../shared/side-panel';
import { StatusBadge } from '../../shared/status-badge';
import { Component, OnInit, computed, signal } from '@angular/core';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { OperationState } from '../../shared/operation-state';
import { Page } from '../users/users.api';
import { emptyVersion, Inventory, InventoryDetail, OperationPage } from './operations.api';
import { EvidenceImage } from './evidence-image';
import { buildInventoryDocumentHtml, openLegalDocumentPreview } from '../../shared/legal-document';

@Component({
  selector: 'app-inventories-page',
  imports: [
    WorkflowReviewPanel,
    Pagination,
    LookupSelect,
    FieldFeedback,
    SidePanel,
    StatusBadge,
    OperationState,
    ReactiveFormsModule,
    EvidenceImage,
  ],
  templateUrl: './inventories.page.html',
})
export class InventoriesPage extends OperationPage implements OnInit {
  readonly reviewApproved = reviewApproved;
  readonly reviewLabel = reviewLabel;
  readonly rows = signal<Inventory[]>([]);
  readonly page = signal(1);
  readonly pageSize = signal(20);
  readonly total = signal(0);
  readonly selected = signal<InventoryDetail | null>(null);
  readonly editing = signal(false);
  readonly headerEdit = signal<Inventory | null>(null);
  readonly form = new FormGroup({
    name: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.minLength(2)],
    }),
    roomId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    unitId: new FormControl('', { nonNullable: true, validators: Validators.required }),
  });
  readonly records = new FormArray<
    FormGroup<{
      id: FormControl<string>;
      result: FormControl<string>;
      actualStatus: FormControl<string>;
      observedRoomId: FormControl<string>;
      note: FormControl<string>;
    }>
  >([]);
  readonly draft = new FormGroup({ items: this.records });
  readonly extraDescription = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(5)],
  });
  readonly resolution = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.minLength(5)],
  });
  readonly activeRows = computed(
    () => this.selected()?.items.filter((item) => item.isActive) ?? [],
  );
  readonly rowFilter = signal('all');
  readonly resolving = signal<string | null>(null);
  async ngOnInit() {
    await this.load();
  }
  async load() {
    await this.fetch(async () => {
      await this.references();
      const data = await loadPage(
        (page, pageSize) => this.api.get<Page<Inventory>>('inventories', { page, pageSize }),
        this.page(),
        this.pageSize(),
      );
      this.page.set(data.page);
      this.rows.set(data.items);
      this.total.set(data.total);
      if (this.selected()) await this.detail(this.selected()!.header.id);
    });
  }
  async paginate(selection: PageSelection) {
    this.page.set(selection.page);
    this.pageSize.set(selection.pageSize);
    await this.load();
  }
  edit(row: Inventory | null) {
    this.headerEdit.set(row);
    this.form.enable();
    this.form.reset({
      name: row?.name ?? '',
      roomId: row?.roomId ?? '',
      unitId: row?.unitId ?? '',
    });
    if (row) {
      this.form.controls.roomId.disable();
      this.form.controls.unitId.disable();
    }
    this.editing.set(true);
  }
  async save() {
    if (this.form.invalid) return;
    const row = this.headerEdit();
    await this.perform(async () => {
      const input = { ...this.form.getRawValue(), version: row?.version ?? emptyVersion };
      if (row) await this.api.put('inventories/' + row.id, input);
      else await this.api.post('inventories', input);
      this.editing.set(false);
    }, 'Đã lưu đợt kiểm kê và danh sách theo phạm vi được cấp.');
  }
  async detail(id: string) {
    const detail = await this.api.get<InventoryDetail>('inventories/' + id);
    this.selected.set(detail);
    this.records.clear();
    for (const item of detail.items.filter((x) => x.isActive)) {
      const control = new FormGroup({
        id: new FormControl(item.id, { nonNullable: true }),
        result: new FormControl(item.result ?? '', { nonNullable: true }),
        actualStatus: new FormControl(item.actualStatus ?? '', { nonNullable: true }),
        observedRoomId: new FormControl(item.observedRoomId ?? '', { nonNullable: true }),
        note: new FormControl(item.note, { nonNullable: true }),
      });
      if (detail.header.status !== 'open' || !reviewApproved(detail.header) || !this.can('inventories.record', item.unitId))
        control.disable();
      this.records.push(control);
    }
    this.draft.markAsPristine();
  }
  async open(row: Inventory) {
    await this.fetch(() => this.detail(row.id));
  }
  counts() {
    const rows = this.records.getRawValue();
    const expected = new Map(this.activeItems().map((item) => [item.id, item.expectedStatus]));
    const matched = rows.filter(
      (x) =>
        x.result === 'present' &&
        x.actualStatus === expected.get(x.id) &&
        x.observedRoomId === this.selected()?.header.roomId,
    ).length;
    return {
      unresolvedExtras: this.selected()?.extras.filter((extra) => !extra.resolved).length ?? 0,
      total: rows.length,
      recorded: rows.filter((x) => x.result).length,
      matched,
      discrepancy: rows.filter((x) => x.result).length - matched,
    };
  }
  matches(index: number) {
    const row = this.records.at(index)?.getRawValue();
    if (!row) return false;
    const matched =
      row.result === 'present' &&
      row.actualStatus === this.activeItems()[index]?.expectedStatus &&
      row.observedRoomId === this.selected()?.header.roomId;
    return (
      this.rowFilter() === 'all' ||
      (this.rowFilter() === 'unchecked' && !row.result) ||
      (this.rowFilter() === 'matched' && matched) ||
      (this.rowFilter() === 'discrepancy' && !!row.result && !matched)
    );
  }
  draftSaved() {
    if (!this.draft.dirty) return true;
    this.error.set(
      'Bạn có thay đổi kiểm kê chưa lưu. Hãy lưu bản nháp trước khi thực hiện thao tác này.',
    );
    return false;
  }
  activeItems() {
    return this.activeRows();
  }
  async record() {
    const detail = this.selected();
    if (!detail) return;
    const allowed = new Set(
      detail.items.filter((x) => this.can('inventories.record', x.unitId)).map((x) => x.id),
    );
    const items = this.records
      .getRawValue()
      .filter((x) => allowed.has(x.id))
      .map((x) => ({
        ...x,
        result: x.result || null,
        actualStatus: x.actualStatus || null,
        observedRoomId: x.observedRoomId || null,
      }));
    await this.perform(
      () =>
        this.api.post('inventories/' + detail.header.id + '/record', {
          version: detail.header.version,
          items,
        }),
      'Đã lưu ghi nhận kiểm kê.',
    );
  }
  action(row: Inventory, action: 'sync' | 'finalize' | 'delete') {
    if (!this.draftSaved()) return;
    this.confirmation.set({
      message:
        action === 'finalize'
          ? 'Chốt đợt kiểm kê? Kết quả và ảnh sẽ bị khóa. Chỉ chốt khi đã ghi nhận đủ dòng, khớp hiện trạng hoặc đã giải trình rõ tài sản thiếu.'
          : action === 'sync'
            ? 'Đồng bộ lại danh sách với hồ sơ hiện tại? Dòng cũ được lưu trữ, kết quả và ảnh được giữ. Hãy lưu bản nháp trước.'
            : 'Xóa đợt đang mở cùng kết quả và ảnh?',
      run: () =>
        this.perform(async () => {
          if (action === 'delete') {
            await this.api.delete('inventories/' + row.id, row.version);
            if (this.selected()?.header.id === row.id) this.selected.set(null);
          } else
            await this.api.post('inventories/' + row.id + '/' + action, { version: row.version });
        }, 'Đã xử lý đợt kiểm kê.'),
    });
  }
  async upload(itemId: string, event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    const detail = this.selected();
    if (!file || !detail) return;
    if (!this.draftSaved()) {
      input.value = '';
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      this.error.set('Ảnh vượt quá 5 MB.');
      input.value = '';
      return;
    }
    const data = new FormData();
    data.append('file', file);
    data.append('version', detail.header.version);
    await this.perform(
      () => this.api.post('inventory-items/' + itemId + '/attachments', data),
      'Đã lưu ảnh minh chứng.',
    );
    input.value = '';
  }
  async download(id: string) {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.download('attachments/' + id, id);
      this.notice.set('Đã tải ảnh minh chứng.');
    } catch {
      this.error.set('Không tải được ảnh. Hãy thử lại.');
    } finally {
      this.busy.set(false);
    }
  }
  removeImage(id: string) {
    if (!this.draftSaved()) return;
    const detail = this.selected();
    if (!detail) return;
    this.confirmation.set({
      message: 'Gỡ ảnh minh chứng này?',
      run: () =>
        this.perform(
          () => this.api.delete('attachments/' + id, detail.header.version),
          'Đã gỡ ảnh.',
        ),
    });
  }
  printInventory() {
    const detail = this.selected();
    if (!detail) return;
    const html = buildInventoryDocumentHtml(detail, {
      unitName: this.unitName(detail.header.unitId),
      roomName: detail.roomName || this.roomName(detail.header.roomId),
    });
    openLegalDocumentPreview(html, 'Biên bản kiểm kê tài sản');
  }
  async addExtra() {
    if (!this.draftSaved()) return;
    const inv = this.selected()?.header;
    if (!inv || this.extraDescription.invalid) return;
    await this.perform(async () => {
      await this.api.post('inventories/' + inv.id + '/extras', {
        version: inv.version,
        description: this.extraDescription.value,
      });
      this.extraDescription.reset();
    }, 'Đã ghi nhận thiết bị thừa.');
  }
  async resolveExtra() {
    if (!this.draftSaved()) return;
    const inv = this.selected()?.header;
    const extra = this.resolving();
    if (!inv || !extra || this.resolution.invalid) return;
    await this.perform(async () => {
      await this.api.post('inventories/' + inv.id + '/extras/' + extra + '/resolve', {
        version: inv.version,
        description: this.resolution.value,
      });
      this.resolution.reset();
      this.resolving.set(null);
    }, 'Đã lưu kết quả xử lý thiết bị thừa.');
  }
}
