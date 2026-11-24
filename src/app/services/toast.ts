import { Injectable, signal } from '@angular/core';

export type TipoToast = 'success' | 'info' | 'warning' | 'danger';

export interface Toast {
  id: number;
  texto: string;
  tipo: TipoToast;
}

/** Notificaciones sutiles (toasts) de la tienda. */
@Injectable({ providedIn: 'root' })
export class ToastService {
  private siguienteId = 1;
  private readonly MAX_VISIBLES = 3;

  toasts = signal<Toast[]>([]);

  mostrar(texto: string, tipo: TipoToast = 'success', duracionMs = 2800): void {
    const toast: Toast = { id: this.siguienteId++, texto, tipo };
    this.toasts.update((lista) => {
      // Si ya hay uno igual lo reemplaza (evita apilar 5 avisos por clics repetidos)
      const sinRepetido = lista.filter((t) => t.texto !== texto);
      return [...sinRepetido, toast].slice(-this.MAX_VISIBLES);
    });
    setTimeout(() => this.cerrar(toast.id), duracionMs);
  }

  cerrar(id: number): void {
    this.toasts.update((lista) => lista.filter((t) => t.id !== id));
  }
}
