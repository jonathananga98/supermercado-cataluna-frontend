import { Injectable, inject, signal, computed } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Producto } from './productos';

export interface ItemCarrito {
  producto_id: number;
  nombre: string;
  precio_venta: number;
  stock: number;
  imagen_url: string | null;
  cantidad: number;
  subtotal: number;
}

@Injectable({
  providedIn: 'root'
})
export class CarritoService {
  private http = inject(HttpClient);
  private apiUrl = 'http://127.0.0.1:8000/api/carrito';
  private storageKey = 'cataluna_carrito';

  items = signal<ItemCarrito[]>(this.leerLocal());
  abierto = signal<boolean>(false);
  notificacion = signal<{ texto: string; tipo: 'success' | 'warning' } | null>(null);

  cantidadTotal = computed(() =>
    this.items().reduce((acc, item) => acc + item.cantidad, 0)
  );

  totalGeneral = computed(() =>
    this.items().reduce((acc, item) => acc + item.subtotal, 0)
  );

  cargarCarrito(): void {
    this.items.set(this.leerLocal());
  }

  agregarProducto(producto: Producto): void {
    const actual = this.items().find((i) => i.producto_id === producto.id);
    const nuevaCantidad = (actual ? actual.cantidad : 0) + 1;

    if (nuevaCantidad > producto.stock) {
      this.mostrarAviso(`Stock insuficiente. Solo quedan ${producto.stock} unidades.`, 'warning');
      return;
    }

    this.actualizarListaLocal(producto, nuevaCantidad);
    this.mostrarAviso(`¡${producto.nombre} agregado al carrito!`, 'success');

    // Sincroniza en segundo plano con Django
    this.http
      .post<any>(`${this.apiUrl}/agregar/${producto.id}/`, {}, { withCredentials: true })
      .subscribe({ error: () => {} });
  }

  actualizarCantidad(item: ItemCarrito, accion: 'sumar' | 'restar' | 'eliminar'): void {
    if (accion === 'sumar') {
      if (item.cantidad + 1 > item.stock) {
        this.mostrarAviso(`Stock máximo alcanzado (${item.stock} disponibles).`, 'warning');
        return;
      }
      this.cambiarCantidadItem(item.producto_id, item.cantidad + 1);
    } else if (accion === 'restar') {
      if (item.cantidad > 1) {
        this.cambiarCantidadItem(item.producto_id, item.cantidad - 1);
      } else {
        this.eliminarItem(item.producto_id);
      }
    } else if (accion === 'eliminar') {
      this.eliminarItem(item.producto_id);
    }

    // Sincroniza en segundo plano con Django
    this.http
      .post<any>(
        `${this.apiUrl}/actualizar/${item.producto_id}/`,
        { accion },
        { withCredentials: true }
      )
      .subscribe({ error: () => {} });
  }

  vaciarCarrito(): void {
    this.items.set([]);
    localStorage.removeItem(this.storageKey);
  }

  private cambiarCantidadItem(productoId: number, nuevaCantidad: number): void {
    this.items.update((lista) => {
      const actualizada = lista.map((i) =>
        i.producto_id === productoId
          ? { ...i, cantidad: nuevaCantidad, subtotal: i.precio_venta * nuevaCantidad }
          : i
      );
      this.guardarLocal(actualizada);
      return actualizada;
    });
  }

  private eliminarItem(productoId: number): void {
    this.items.update((lista) => {
      const filtrada = lista.filter((i) => i.producto_id !== productoId);
      this.guardarLocal(filtrada);
      return filtrada;
    });
  }

  private actualizarListaLocal(producto: Producto, nuevaCantidad: number): void {
    this.items.update((lista) => {
      const existe = lista.find((i) => i.producto_id === producto.id);
      const actualizada = existe
        ? lista.map((i) =>
            i.producto_id === producto.id
              ? {
                  ...i,
                  cantidad: nuevaCantidad,
                  subtotal: Number(producto.precio_venta) * nuevaCantidad
                }
              : i
          )
        : [
            ...lista,
            {
              producto_id: producto.id,
              nombre: producto.nombre,
              precio_venta: Number(producto.precio_venta),
              stock: producto.stock,
              imagen_url: producto.imagen_url,
              cantidad: nuevaCantidad,
              subtotal: Number(producto.precio_venta) * nuevaCantidad
            }
          ];
      this.guardarLocal(actualizada);
      return actualizada;
    });
  }

  private guardarLocal(lista: ItemCarrito[]): void {
    localStorage.setItem(this.storageKey, JSON.stringify(lista));
  }

  private leerLocal(): ItemCarrito[] {
    try {
      const raw = localStorage.getItem(this.storageKey);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private mostrarAviso(texto: string, tipo: 'success' | 'warning'): void {
    this.notificacion.set({ texto, tipo });
    setTimeout(() => {
      if (this.notificacion()?.texto === texto) {
        this.notificacion.set(null);
      }
    }, 3000);
  }
}