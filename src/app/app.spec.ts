import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { App } from './app';

describe('App', () => {
  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renderiza la barra superior, el badge de horario y los CTAs', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const html = fixture.nativeElement as HTMLElement;
    expect(html.querySelector('.topbar-cataluna')?.textContent).toContain('7:00 a.m. – 9:00 p.m.');
    expect(html.querySelector('.hero-badge')?.textContent).toMatch(/Abierto ahora|Cerrado/);
    expect(html.textContent).toContain('Ver productos');
    expect(html.textContent).toContain('Pedir rápido por WhatsApp');
    expect(html.querySelector('.wa-float')).toBeTruthy();
  });
});
