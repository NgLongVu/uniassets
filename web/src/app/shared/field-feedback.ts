import { AfterViewInit, DestroyRef, Directive, ElementRef, Renderer2, inject } from '@angular/core';
import { NgControl, Validators } from '@angular/forms';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

let nextFieldId = 0;

/** Keep validation feedback next to the input, including forms inside a sheet. */
@Directive({
  selector:
    'input[formControlName],select[formControlName],textarea[formControlName],input[formControl],select[formControl],textarea[formControl]',
})
export class FieldFeedback implements AfterViewInit {
  private readonly ngControl = inject(NgControl, { self: true });
  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef);
  private readonly renderer = inject(Renderer2);
  private readonly destroyRef = inject(DestroyRef);
  ngAfterViewInit() {
    const control = this.ngControl.control;
    if (!control) return;
    const input = this.element.nativeElement;
    const message: HTMLElement = this.renderer.createElement('small');
    const id = 'field-feedback-' + ++nextFieldId;
    this.renderer.setAttribute(message, 'id', id);
    this.renderer.addClass(message, 'field-feedback');
    this.renderer.appendChild(input.parentElement, message);
    const existing = input.getAttribute('aria-describedby') || '';
    const update = () => {
      const errors = control.errors;
      const invalid = control.invalid && (control.touched || control.dirty);
      let text = '';
      if (invalid && errors) {
        if (errors['required']) text = 'Vui lòng nhập hoặc chọn trường này.';
        else if (errors['email']) text = 'Địa chỉ email chưa đúng định dạng.';
        else if (errors['minlength'])
          text = 'Cần ít nhất ' + errors['minlength'].requiredLength + ' ký tự.';
        else if (errors['maxlength'])
          text = 'Tối đa ' + errors['maxlength'].requiredLength + ' ký tự.';
        else if (errors['min']) text = 'Giá trị tối thiểu là ' + errors['min'].min + '.';
        else text = 'Vui lòng kiểm tra lại giá trị.';
      }
      this.renderer.setProperty(message, 'textContent', text);
      this.renderer.setProperty(message, 'hidden', !text);
      this.renderer.setAttribute(input, 'aria-invalid', String(invalid));
      this.renderer.setAttribute(
        input,
        'aria-describedby',
        [existing, text ? id : ''].filter(Boolean).join(' '),
      );
      if (control.hasValidator(Validators.required))
        this.renderer.setAttribute(input, 'aria-required', 'true');
    };
    control.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe(update);
    update();
    this.destroyRef.onDestroy(() => this.renderer.removeChild(input.parentElement, message));
  }
}
