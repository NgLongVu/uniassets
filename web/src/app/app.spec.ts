import { RUNTIME_CONFIG } from './core/config/runtime-config';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { provideRouter } from '@angular/router';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        {
          provide: RUNTIME_CONFIG,
          useValue: {
            authority: 'http://127.0.0.1:5180',
            clientId: 'uniassets-web',
            apiBaseUrl: '/api/v1',
          },
        },
      ],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('renders a named main region and a keyboard skip link', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('main')?.id).toBe('main-content');
    expect(compiled.querySelector('a.skip-link')?.getAttribute('href')).toBe('#main-content');
  });
});
