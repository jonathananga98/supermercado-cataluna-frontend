import { TestBed } from '@angular/core/testing';
import { CarritoService } from './carrito';
import { ToastService } from './toast';
import { Producto } from './productos';

const prod = (id: number, stock: number, precio = 10000): Producto => ({
  id, nombre: `Producto ${id}`, precio_venta: precio, stock, categoria: null, categoria_nombre: 'X', imagen_url: null,
});

describe('CarritoService', () => {
  let carrito: CarritoService;
  let toast: ToastService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    carrito = TestBed.inject(CarritoService);
    toast = TestBed.inject(ToastService);
  });

  it('no permite superar el stock disponible', () => {
    const p = prod(1, 2);
    carrito.agregarProducto(p);
    carrito.agregarProducto(p);
    carrito.agregarProducto(p); // tercero: excede
    expect(carrito.cantidadTotal()).toBe(2);
    expect(toast.toasts().some((t) => t.tipo === 'warning')).toBe(true);
  });

  it('no agrega productos agotados', () => {
    carrito.agregarProducto(prod(1, 0));
    expect(carrito.items().length).toBe(0);
  });

  it('calcula el progreso hacia la meta de $90.000', () => {
    carrito.agregarProducto(prod(1, 10, 45000));
    expect(carrito.progresoDescuento()).toBe(50);
    expect(carrito.faltanteDescuento()).toBe(45000);
    expect(carrito.descuentoLogrado()).toBe(false);
    carrito.agregarProducto(prod(1, 10, 45000));
    expect(carrito.progresoDescuento()).toBe(100);
    expect(carrito.descuentoLogrado()).toBe(true);
  });

  it('persiste en localStorage y se recupera', async () => {
    carrito.agregarProducto(prod(7, 5));
    TestBed.tick();
    expect(JSON.parse(localStorage.getItem('cataluna_carrito')!)[0].producto_id).toBe(7);
  });

  it('avisa al eliminar y ajusta el carrito al stock real del catálogo', () => {
    const p = prod(3, 5);
    carrito.agregarProducto(p); carrito.agregarProducto(p); carrito.agregarProducto(p);
    carrito.sincronizarConCatalogo([prod(3, 1)]);
    expect(carrito.items()[0].cantidad).toBe(1);
    carrito.actualizarCantidad(carrito.items()[0], 'eliminar');
    expect(carrito.items().length).toBe(0);
    expect(toast.toasts().some((t) => t.texto.includes('eliminado'))).toBe(true);
  });
});
