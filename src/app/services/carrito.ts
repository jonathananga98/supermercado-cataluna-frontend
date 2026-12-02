import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { Producto } from './productos';
import { ToastService } from './toast';
import { TIENDA } from '../config';

export interface ItemCarrito {
  producto_id: number;
  nombre: string;
  precio_venta: number;
  stock: number;
  imagen_url: string | null;
  cantidad: number;
  subtotal: number;
  /** Ítem de servicio (ej. Cava + Hielo, depósito de envase): no existe en el catálogo ni descuenta stock. */
  extra?: boolean;
}

const CLAVE_CARRITO = 'cataluna_carrito';

@Injectable({
  providedIn: 'root'
})
export class CarritoService {
  private toast = inject(ToastService);

  items = signal<ItemCarrito[]>(this.leerLocal());
  abierto = signal<boolean>(false);

  // Meta de domicilio (se puede ajustar con la zona elegida; por defecto $90.000 → $1.000 de descuento)
  metaDescuento = signal<number>(TIENDA.metaDescuento);
  valorDescuento = signal<number>(TIENDA.valorDescuento);

  cantidadTotal = computed(() => this.items().reduce((acc, item) => acc + item.cantidad, 0));

  totalGeneral = computed(() => this.items().reduce((acc, item) => acc + item.subtotal, 0));

  /** 0–100: avance hacia la meta del descuento en domicilio. */
  progresoDescuento = computed(() => {
    const meta = this.metaDescuento();
    return meta > 0 ? Math.min(100, Math.round((this.totalGeneral() / meta) * 100)) : 100;
  });

  faltanteDescuento = computed(() => Math.max(0, this.metaDescuento() - this.totalGeneral()));

  descuentoLogrado = computed(() => this.items().length > 0 && this.faltanteDescuento() === 0);

  constructor() {
    // Persistencia automática: cualquier cambio del carrito se guarda en localStorage
    effect(() => this.guardarLocal(this.items()));

    // Si el cliente tiene la tienda abierta en dos pestañas, el carrito se mantiene igual en ambas
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === CLAVE_CARRITO) this.items.set(this.leerLocal());
      });
    }
  }

  cargarCarrito(): void {
    this.items.set(this.leerLocal());
  }

  /** Agrega 1 unidad respetando estrictamente el stock disponible. */
  agregarProducto(producto: Producto): void {
    const stock = Number(producto.stock) || 0;
    if (stock <= 0) {
      this.toast.mostrar(`${producto.nombre} está agotado.`, 'warning');
      return;
    }

    const actual = this.items().find((i) => i.producto_id === producto.id);
    const nuevaCantidad = (actual ? actual.cantidad : 0) + 1;

    if (nuevaCantidad > stock) {
      this.toast.mostrar(
        `Máximo disponible: ${stock} ${stock === 1 ? 'unidad' : 'unidades'} de ${producto.nombre}.`,
        'warning'
      );
      return;
    }

    const precio = Number(producto.precio_venta);
    this.items.update((lista) =>
      actual
        ? lista.map((i) =>
            i.producto_id === producto.id
              ? { ...i, stock, precio_venta: precio, cantidad: nuevaCantidad, subtotal: precio * nuevaCantidad }
              : i
          )
        : [
            ...lista,
            {
              producto_id: producto.id,
              nombre: producto.nombre,
              precio_venta: precio,
              stock,
              imagen_url: producto.imagen_url,
              cantidad: nuevaCantidad,
              subtotal: precio * nuevaCantidad,
            },
          ]
    );
    this.toast.mostrar(`${producto.nombre} agregado al carrito`, 'success');
  }

  actualizarCantidad(item: ItemCarrito, accion: 'sumar' | 'restar' | 'eliminar'): void {
    if (accion === 'sumar') {
      if (item.cantidad + 1 > item.stock) {
        this.toast.mostrar(`Stock máximo alcanzado (${item.stock} disponibles).`, 'warning');
        return;
      }
      this.cambiarCantidadItem(item.producto_id, item.cantidad + 1);
    } else if (accion === 'restar') {
      if (item.cantidad > 1) {
        this.cambiarCantidadItem(item.producto_id, item.cantidad - 1);
      } else {
        this.eliminarItem(item);
      }
    } else {
      this.eliminarItem(item);
    }
  }

  vaciarCarrito(): void {
    this.items.set([]);
  }

  /**
   * Reconcilia el carrito guardado con el catálogo real (stock y precios pueden haber cambiado
   * desde que el cliente agregó el producto). Se llama cada vez que se carga el catálogo completo.
   */
  sincronizarConCatalogo(catalogo: Producto[]): void {
    const actuales = this.items();
    if (actuales.length === 0 || catalogo.length === 0) return;

    const porId = new Map(catalogo.map((p) => [p.id, p]));
    let ajustes = 0;
    let preciosCambiados = false;

    const nuevos: ItemCarrito[] = [];
    for (const item of actuales) {
      if (item.extra) { nuevos.push(item); continue; } // los servicios no viven en el catálogo
      const real = porId.get(item.producto_id);
      const stock = real ? Number(real.stock) || 0 : 0;
      if (!real || stock <= 0) {
        ajustes++;
        continue; // ya no existe o se agotó
      }
      const precio = Number(real.precio_venta);
      const cantidad = Math.min(item.cantidad, stock);
      if (cantidad !== item.cantidad) ajustes++;
      if (precio !== item.precio_venta) preciosCambiados = true;
      nuevos.push({
        ...item,
        nombre: real.nombre,
        imagen_url: real.imagen_url,
        precio_venta: precio,
        stock,
        cantidad,
        subtotal: precio * cantidad,
      });
    }

    this.items.set(nuevos);
    if (ajustes > 0) {
      this.toast.mostrar('Ajustamos tu carrito según el stock disponible.', 'warning', 4500);
    } else if (preciosCambiados) {
      this.toast.mostrar('Actualizamos algunos precios de tu carrito.', 'info', 4000);
    }
  }

  private cambiarCantidadItem(productoId: number, nuevaCantidad: number): void {
    this.items.update((lista) =>
      lista.map((i) =>
        i.producto_id === productoId
          ? { ...i, cantidad: nuevaCantidad, subtotal: i.precio_venta * nuevaCantidad }
          : i
      )
    );
  }

  private eliminarItem(item: ItemCarrito): void {
    this.items.update((lista) => lista.filter((i) => i.producto_id !== item.producto_id));
    this.toast.mostrar(`${item.nombre} eliminado del carrito`, 'info');
  }

  private guardarLocal(lista: ItemCarrito[]): void {
    try {
      localStorage.setItem(CLAVE_CARRITO, JSON.stringify(lista));
    } catch {
      /* almacenamiento lleno o bloqueado: el carrito sigue funcionando en memoria */
    }
  }

  private leerLocal(): ItemCarrito[] {
    try {
      const raw = localStorage.getItem(CLAVE_CARRITO);
      const datos = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(datos)) return [];
      // Sanea lo guardado: ignora entradas corruptas y recalcula subtotales
      return datos
        .filter((i) => i && Number.isFinite(Number(i.producto_id)) && Number(i.cantidad) > 0)
        .map((i) => {
          const precio = Number(i.precio_venta) || 0;
          const stock = Math.max(0, Number(i.stock) || 0);
          const cantidad = Math.min(Math.floor(Number(i.cantidad)), stock || Number.MAX_SAFE_INTEGER);
          return {
            producto_id: Number(i.producto_id),
            nombre: String(i.nombre ?? ''),
            precio_venta: precio,
            stock,
            imagen_url: i.imagen_url ?? null,
            cantidad,
            subtotal: precio * cantidad,
            ...(i.extra === true ? { extra: true } : {}),
          } as ItemCarrito;
        });
    } catch {
      return [];
    }
  }
}
