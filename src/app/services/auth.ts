import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, of, tap } from 'rxjs';
import { API_URL } from '../config';

export interface Usuario {
  id: number;
  nombre: string;
  telefono: string;
  email: string;
  direccion: string;
}

export interface Sesion {
  token: string;
  usuario: Usuario;
}

export interface RegistroPayload {
  nombre: string;
  telefono?: string;
  email?: string;
  password: string;
}

export const CLAVE_SESION = 'cataluna_sesion';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);

  sesion = signal<Sesion | null>(this.leerSesion());
  usuario = computed(() => this.sesion()?.usuario ?? null);
  logueado = computed(() => this.sesion() !== null);

  /** Modal de acceso que está abierto en este momento (controlado desde el header y el checkout). */
  modal = signal<'login' | 'registro' | null>(null);

  constructor() {
    // Persiste la sesión automáticamente en localStorage
    effect(() => {
      const s = this.sesion();
      try {
        if (s) localStorage.setItem(CLAVE_SESION, JSON.stringify(s));
        else localStorage.removeItem(CLAVE_SESION);
      } catch {
        /* almacenamiento no disponible (modo privado): la sesión dura mientras la pestaña */
      }
    });
  }

  registro(datos: RegistroPayload): Observable<Sesion> {
    return this.http.post<Sesion>(`${API_URL}/auth/registro/`, datos).pipe(tap((s) => this.guardarSesion(s)));
  }

  login(identificador: string, password: string): Observable<Sesion> {
    return this.http
      .post<Sesion>(`${API_URL}/auth/login/`, { identificador, password })
      .pipe(tap((s) => this.guardarSesion(s)));
  }

  guardarSesion(sesion: Sesion): void {
    this.sesion.set(sesion);
  }

  /** Cierra la sesión localmente y avisa al servidor (si falla no importa). */
  logout(): void {
    const hayToken = this.sesion()?.token;
    this.sesion.set(null);
    if (hayToken) {
      this.http.post(`${API_URL}/auth/logout/`, {}, { headers: { Authorization: `Token ${hayToken}` } })
        .pipe(catchError(() => of(null)))
        .subscribe();
    }
  }

  /** Al arrancar: confirma que el token guardado sigue vigente y refresca los datos del cliente. */
  verificarSesion(): void {
    const actual = this.sesion();
    if (!actual) return;
    this.http
      .get<{ usuario: Usuario }>(`${API_URL}/auth/perfil/`)
      .pipe(
        catchError((err) => {
          if (err?.status === 401) this.sesion.set(null); // token vencido o revocado
          return of(null);
        })
      )
      .subscribe((resp) => {
        if (resp?.usuario) this.sesion.set({ token: actual.token, usuario: resp.usuario });
      });
  }

  private leerSesion(): Sesion | null {
    try {
      const raw = localStorage.getItem(CLAVE_SESION);
      if (!raw) return null;
      const s = JSON.parse(raw);
      return s && typeof s.token === 'string' && s.usuario ? (s as Sesion) : null;
    } catch {
      return null;
    }
  }
}
