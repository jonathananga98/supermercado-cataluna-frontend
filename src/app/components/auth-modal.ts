import { Component, HostListener, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth';
import { ToastService } from '../services/toast';

/** Modal de "Entrar" / "Registrarse". Se abre con auth.modal.set('login' | 'registro'). */
@Component({
  selector: 'app-auth-modal',
  standalone: true,
  imports: [FormsModule],
  template: `
    @if (auth.modal(); as modo) {
      <div
        class="position-fixed top-0 start-0 w-100 h-100 bg-dark bg-opacity-75 d-flex align-items-center justify-content-center p-3"
        style="z-index: 1200; overflow-y: auto;"
        (click)="cerrar()"
      >
        <div
          class="bg-white rounded-4 shadow-lg w-100 overflow-hidden my-auto"
          style="max-width: 430px;"
          role="dialog"
          aria-modal="true"
          (click)="$event.stopPropagation()"
        >
          <div class="p-3 px-4 bg-dark text-white d-flex justify-content-between align-items-center">
            <h5 class="m-0 fw-bold">
              <i class="bi bi-person-circle text-success me-2"></i>
              {{ modo === 'login' ? 'Iniciar sesión' : 'Crear cuenta' }}
            </h5>
            <button type="button" class="btn btn-sm btn-outline-light rounded-circle" (click)="cerrar()" aria-label="Cerrar">
              <i class="bi bi-x-lg"></i>
            </button>
          </div>

          <form class="p-4" (ngSubmit)="enviar()" autocomplete="on">
            @if (error()) {
              <div class="alert alert-danger py-2 px-3 small fw-semibold">
                <i class="bi bi-exclamation-triangle-fill me-2"></i>{{ error() }}
              </div>
            }

            @if (modo === 'registro') {
              <div class="mb-3">
                <label class="form-label small fw-bold text-uppercase text-muted">Nombre completo *</label>
                <input type="text" name="nombre" class="form-control bg-light border-0 py-2" autocomplete="name"
                  placeholder="Ej: Juan Pérez" [(ngModel)]="nombre" />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-uppercase text-muted">Teléfono / WhatsApp *</label>
                <input type="tel" name="telefono" class="form-control bg-light border-0 py-2" autocomplete="tel"
                  placeholder="Ej: 310 123 4567" [(ngModel)]="telefono" />
              </div>
              <div class="mb-3">
                <label class="form-label small fw-bold text-uppercase text-muted">Correo (opcional)</label>
                <input type="email" name="email" class="form-control bg-light border-0 py-2" autocomplete="email"
                  placeholder="tucorreo&#64;ejemplo.com" [(ngModel)]="email" />
              </div>
            } @else {
              <div class="mb-3">
                <label class="form-label small fw-bold text-uppercase text-muted">Teléfono o correo *</label>
                <input type="text" name="identificador" class="form-control bg-light border-0 py-2" autocomplete="username"
                  placeholder="310 123 4567 o tucorreo&#64;ejemplo.com" [(ngModel)]="identificador" />
              </div>
            }

            <div class="mb-3">
              <label class="form-label small fw-bold text-uppercase text-muted">Contraseña *</label>
              <input type="password" name="password" class="form-control bg-light border-0 py-2"
                [attr.autocomplete]="modo === 'login' ? 'current-password' : 'new-password'"
                [placeholder]="modo === 'registro' ? 'Mínimo 6 caracteres' : 'Tu contraseña'" [(ngModel)]="password" />
            </div>

            @if (modo === 'registro') {
              <div class="form-check mb-4">
                <input
                  class="form-check-input"
                  type="checkbox"
                  name="aceptaDatos"
                  id="chkHabeasDataRegistro"
                  [(ngModel)]="aceptaDatos"
                />
                <label class="form-check-label small text-muted" for="chkHabeasDataRegistro">
                  Autorizo el tratamiento de mis datos personales conforme a la <strong>Política de Privacidad</strong> de Supermercado Cataluña (Ley 1581 de 2012).
                </label>
              </div>
            }

            <button type="submit" class="btn btn-success w-100 py-2 fw-bold rounded-3 shadow-sm" [disabled]="cargando()">
              @if (cargando()) {
                <span class="spinner-border spinner-border-sm me-2"></span>Un momento...
              } @else {
                {{ modo === 'login' ? 'Entrar' : 'Crear mi cuenta' }}
              }
            </button>

            <div class="text-center small text-muted mt-3">
              @if (modo === 'login') {
                ¿Aún no tienes cuenta?
                <a href="#" class="fw-bold text-success" (click)="$event.preventDefault(); cambiar('registro')">Regístrate</a>
              } @else {
                ¿Ya tienes cuenta?
                <a href="#" class="fw-bold text-success" (click)="$event.preventDefault(); cambiar('login')">Inicia sesión</a>
              }
              <div class="mt-1">También puedes comprar como invitado, sin registrarte.</div>
            </div>
          </form>
        </div>
      </div>
    }
  `,
})
export class AuthModal {
  auth = inject(AuthService);
  private toast = inject(ToastService);

  nombre = '';
  telefono = '';
  email = '';
  identificador = '';
  password = '';
  aceptaDatos = false;

  cargando = signal(false);
  error = signal<string | null>(null);

  @HostListener('document:keydown.escape')
  cerrar(): void {
    if (!this.auth.modal()) return;
    this.auth.modal.set(null);
    this.error.set(null);
    this.password = '';
  }

  cambiar(modo: 'login' | 'registro'): void {
    this.error.set(null);
    this.auth.modal.set(modo);
  }

  enviar(): void {
    if (this.cargando()) return;
    this.error.set(null);

    const modo = this.auth.modal();
    if (modo === 'registro') {
      if (!this.nombre.trim()) return this.fallo('Ingresa tu nombre completo.');
      if (!this.telefono.trim() && !this.email.trim()) return this.fallo('Ingresa tu teléfono o tu correo.');
      if (this.password.length < 6) return this.fallo('La contraseña debe tener al menos 6 caracteres.');
      if (!this.aceptaDatos) return this.fallo('Debes autorizar el tratamiento de tus datos personales para crear tu cuenta.');
    } else {
      if (!this.identificador.trim() || !this.password) return this.fallo('Ingresa tu teléfono/correo y tu contraseña.');
    }

    this.cargando.set(true);
    const peticion =
      modo === 'registro'
        ? this.auth.registro({
            nombre: this.nombre.trim(),
            telefono: this.telefono.trim(),
            email: this.email.trim(),
            password: this.password,
          })
        : this.auth.login(this.identificador.trim(), this.password);

    peticion.subscribe({
      next: (s) => {
        this.cargando.set(false);
        this.toast.mostrar(
          modo === 'registro' ? `¡Cuenta creada! Bienvenido, ${s.usuario.nombre}` : `¡Hola de nuevo, ${s.usuario.nombre}!`,
          'success'
        );
        this.limpiar();
        this.auth.modal.set(null);
      },
      error: (err) => {
        this.cargando.set(false);
        this.error.set(
          err?.status === 0
            ? 'No se pudo conectar con el servidor. Verifica tu conexión a internet e intenta de nuevo.'
            : err?.error?.error || 'No pudimos completar la solicitud. Intenta de nuevo.'
        );
      },
    });
  }

  private fallo(mensaje: string): void {
    this.error.set(mensaje);
  }

  private limpiar(): void {
    this.nombre = this.telefono = this.email = this.identificador = this.password = '';
    this.aceptaDatos = false;
    this.error.set(null);
  }
}