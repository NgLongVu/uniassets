import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { FormControl, FormGroup } from '@angular/forms';
import { RUNTIME_CONFIG } from '../core/config/runtime-config';
import { LookupSelect } from './lookup-select';

describe('Searchable scoped lookup', () => {
  let http: HttpTestingController;
  const option = (id: string) => ({
    id,
    label: 'Phòng ' + id,
    unitId: 'U',
    roomId: null,
    status: null,
  });
  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [LookupSelect],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: RUNTIME_CONFIG, useValue: { apiBaseUrl: '/api/v1' } },
      ],
    });
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => http.verify());
  function create(value = '', lazy = false, selectedLabel = '') {
    const fixture = TestBed.createComponent(LookupSelect);
    const control = new FormControl(value, { nonNullable: true });
    const parent = new FormGroup({ room: control });
    fixture.componentRef.setInput('control', control);
    fixture.componentRef.setInput('label', 'Phòng');
    fixture.componentRef.setInput('kind', 'rooms');
    fixture.componentRef.setInput('lazy', lazy);
    fixture.componentRef.setInput('selectedLabel', selectedLabel);
    fixture.detectChanges();
    return { fixture, component: fixture.componentInstance, control, parent };
  }
  const matchPage = (page: number) =>
    http.expectOne(
      (r) => r.url === '/api/v1/lookups/rooms' && r.params.get('page') === String(page),
    );

  it('cancels stale pages and retains the selected label across pages', () => {
    const { fixture, component, control } = create('old', false, 'Phòng đã chọn');
    const stale = matchPage(1);
    component.move(1);
    expect(stale.cancelled).toBe(true);
    matchPage(2).flush({ items: [option('new')], total: 45, page: 2, pageSize: 20 });
    fixture.detectChanges();
    expect(component.loading()).toBe(false);
    expect(control.value).toBe('old');
    const selected = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    expect(selected.selectedOptions[0].textContent).toContain('Phòng đã chọn');
  });

  it('does not fetch every inventory row or mark its parent dirty on search/paging', () => {
    const { fixture, component, control, parent } = create('saved', true, 'Phòng lưu');
    http.expectNone((r) => r.url.includes('lookups'));
    component.search.setValue('phòng');
    component.activate();
    matchPage(1).flush({ items: [option('other')], total: 1, page: 1, pageSize: 20 });
    fixture.detectChanges();
    expect(parent.pristine).toBe(true);
    expect(control.value).toBe('saved');
    const select = fixture.nativeElement.querySelector('select') as HTMLSelectElement;
    select.value = 'other';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(parent.dirty).toBe(true);
    expect(control.value).toBe('other');
    fixture.destroy();
  });

  it('hydrates a saved id through the scoped endpoint and cancels it when selection changes', () => {
    const { component, control } = create('one', true);
    const stale = http.expectOne((r) => r.params.get('id') === 'one');
    control.setValue('two');
    expect(stale.cancelled).toBe(true);
    http
      .expectOne((r) => r.params.get('id') === 'two')
      .flush({ items: [option('two')], total: 1, page: 1, pageSize: 20 });
    expect(component.selectedText()).toBe('Phòng two');
  });

  it('retries a failed saved-id lookup independently of the search page', () => {
    const { component } = create('saved', true);
    http
      .expectOne((r) => r.params.get('id') === 'saved')
      .flush({}, { status: 503, statusText: 'Unavailable' });
    expect(component.error()).toBeTruthy();
    component.reload();
    http
      .expectOne((r) => r.params.get('id') === 'saved')
      .flush({ items: [option('saved')], total: 1, page: 1, pageSize: 20 });
    matchPage(1).flush({ items: [], total: 0, page: 1, pageSize: 20 });
    expect(component.error()).toBe('');
    expect(component.selectedText()).toBe('Phòng saved');
  });

  it('shows an error and retries without losing the chosen value', () => {
    const { fixture, component, control } = create('saved', false, 'Phòng lưu');
    matchPage(1).flush({}, { status: 503, statusText: 'Unavailable' });
    fixture.detectChanges();
    expect(component.error()).toBeTruthy();
    expect((fixture.nativeElement.querySelector('select') as HTMLSelectElement).disabled).toBe(
      false,
    );
    expect(fixture.nativeElement.querySelector('fieldset').disabled).toBe(true);
    component.reload();
    matchPage(1).flush({ items: [], total: 0, page: 1, pageSize: 20 });
    expect(component.error()).toBe('');
    expect(control.value).toBe('saved');
  });
});
