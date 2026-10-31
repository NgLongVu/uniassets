import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { SidePanel } from '../../shared/side-panel';
import { errorMessage } from '../users/users.api';
import { OperationsApi, OrgUnit, emptyVersion } from './operations.api';

interface IntakeResult { assetId: string; code: string; alreadyCreated: boolean }
interface IntakeHistory { assetId: string; code: string; name: string; reviewNote: string }

@Component({
  selector: 'app-publication-intake',
  imports: [ReactiveFormsModule, RouterLink, SidePanel],
  template: `
    <app-side-panel #sheet title="Tiếp nhận từ hồ sơ công khai" [dirty]="form.dirty && !result()" [busy]="busy()" [error]="error()" (closed)="closed.emit()">
      <h2>Đối soát và tiếp nhận một tài sản</h2>
      <p>Nguồn: <strong>{{ source().name }}</strong></p>
      <p>Một dòng nguồn có thể là một nhóm. Chỉ tạo một hồ sơ cho một tài sản cụ thể đã kiểm tra. Nguyên giá phải là giá của tài sản này; không tự lấy tổng tiền của nhóm.</p>
      @if (result(); as saved) {
        <p role="status">Đã tiếp nhận {{ saved.code }}. Tài sản chưa bố trí phòng; lập bàn giao khi cần đưa vào sử dụng.</p>
        <a routerLink="/assets" [queryParams]="{ search: saved.code }">Xem tài sản vừa tiếp nhận</a>
      } @else {
        <form [formGroup]="form" (ngSubmit)="save()" class="form-grid">
          <label>Mã tài sản<input formControlName="code" maxlength="80" /></label>
          <label>Tên tài sản đã đối soát<input formControlName="name" maxlength="200" /></label>
          <label>Loại tài sản<input formControlName="category" maxlength="100" /></label>
          <label>Đơn vị quản lý<select aria-label="Đơn vị quản lý" formControlName="unitId"><option value="">Chọn đơn vị</option>
            @for (unit of units(); track unit.id) { <option [value]="unit.id">{{ unit.name }}</option> }
          </select></label>
          <label>Nguyên giá đã đối soát (đồng)<input type="number" formControlName="price" min="0" step="0.01" /></label>
          <label>Tình trạng đã kiểm chứng<select aria-label="Tình trạng đã kiểm chứng" formControlName="status"><option value="">Chọn tình trạng</option><option value="good">Hoạt động tốt</option><option value="broken">Hỏng</option><option value="retired">Ngừng sử dụng</option></select></label>
          <label>Ngày mua (nếu có)<input type="date" formControlName="bought" /></label>
          <label>Hạn bảo hành (nếu có)<input type="date" formControlName="warranty" /></label>
          <label>Ghi chú tài sản<textarea formControlName="note" maxlength="2000"></textarea></label>
          <label>Kết quả đối soát<textarea formControlName="reviewNote" maxlength="2000" placeholder="Căn cứ xác định tài sản, nguyên giá, tình trạng và đơn vị quản lý"></textarea></label>
          <label><input type="checkbox" formControlName="confirmed" /> Tôi đã kiểm tra thông tin của một tài sản cụ thể; đây không phải thao tác nhập tự động cả nhóm.</label>
          <button class="primary" [disabled]="busy() || form.invalid || !ready()">Tiếp nhận tài sản đã đối soát</button>
          <button type="button" (click)="sheet.requestClose()" [disabled]="busy()">Đóng</button>
        </form>
      }
      <h3>Tài sản đã tiếp nhận trong phạm vi của bạn</h3>
      @for (item of history(); track item.assetId) {
        <p><a routerLink="/assets" [queryParams]="{ search: item.code }">{{ item.code }} · {{ item.name }}</a><br />{{ item.reviewNote }}</p>
      } @empty { <p>Chưa có tài sản đã tiếp nhận trong phạm vi được xem.</p> }
    </app-side-panel>
  `,
})
export class PublicationIntake implements OnInit {
  readonly source = input.required<{ id: string; name: string }>();
  readonly closed = output();
  private readonly api = inject(OperationsApi);
  private readonly auth = inject(AuthService);
  private readonly requestId = crypto.randomUUID();
  readonly units = signal<OrgUnit[]>([]);
  readonly history = signal<IntakeHistory[]>([]);
  readonly busy = signal(false);
  readonly ready = signal(false);
  readonly error = signal('');
  readonly result = signal<IntakeResult | null>(null);
  readonly form = new FormGroup({
    code: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[a-zA-Z0-9_.-]+$/)] }),
    name: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(2)] }),
    category: new FormControl('', { nonNullable: true, validators: Validators.required }),
    unitId: new FormControl('', { nonNullable: true, validators: Validators.required }),
    price: new FormControl<number | null>(null, [Validators.required, Validators.min(0)]),
    status: new FormControl('', { nonNullable: true, validators: Validators.required }),
    bought: new FormControl('', { nonNullable: true }), warranty: new FormControl('', { nonNullable: true }),
    note: new FormControl('', { nonNullable: true }),
    reviewNote: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.minLength(5)] }),
    confirmed: new FormControl(false, { nonNullable: true, validators: Validators.requiredTrue }),
  });
  async ngOnInit() {
    this.form.controls.name.setValue(this.source().name.slice(0, 200));
    try {
      const scope = this.auth.actor()?.permissions.find(p => p.permission === 'assets.create');
      const units = this.auth.has('units.read') ? await this.api.get<OrgUnit[]>('units') :
        (scope?.unitIds ?? []).map(id => ({ id, name: id, type: '', parentId: null, version: '' }));
      const read = this.auth.actor()?.permissions.find(p => p.permission === 'assets.read');
      this.units.set(units.filter(unit => (scope?.allUnits || scope?.unitIds.includes(unit.id)) && (read?.allUnits || read?.unitIds.includes(unit.id))));
      this.history.set(await this.api.get<IntakeHistory[]>('published-assets/' + this.source().id + '/intakes'));
      this.ready.set(true);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  async save() {
    if (this.busy() || !this.ready() || this.form.invalid || this.result()) return;
    const value = this.form.getRawValue();
    this.busy.set(true); this.error.set('');
    try {
      this.result.set(await this.api.post<IntakeResult>('published-assets/' + this.source().id + '/intakes', {
        requestId: this.requestId, confirmedIndividual: value.confirmed, status: value.status, reviewNote: value.reviewNote,
        asset: { code: value.code, name: value.name, category: value.category, unitId: value.unitId, roomId: null,
          price: value.price, bought: value.bought || null, warranty: value.warranty || null, note: value.note, version: emptyVersion },
      }));
      this.form.markAsPristine();
      this.history.set(await this.api.get<IntakeHistory[]>('published-assets/' + this.source().id + '/intakes'));
    } catch (e) { this.error.set(errorMessage(e)); }
    finally { this.busy.set(false); }
  }
}
