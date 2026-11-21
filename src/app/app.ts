import { Component, OnInit, OnDestroy, inject, signal, computed, effect } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductosService, Producto } from './services/productos';
import { CarritoService } from './services/carrito';


export interface ZonaDomicilio {
  id: number;
  nombre: string;
  descripcion: string;
  tarifa_base: number;
  descuento_compra_grande: number;
  monto_minimo_descuento: number;
}


@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, OnDestroy {
  private productosService = inject(ProductosService);
  carritoService = inject(CarritoService);
  private http = inject(HttpClient);
  private intervaloSlide: any;



  // --- Estado del Checkout Directo ---
  checkoutAbierto = signal<boolean>(false);
  zonasDomicilio = signal<ZonaDomicilio[]>([]);
  zonaSeleccionadaId = signal<number | null>(null);
  tipoEntrega = signal<'domicilio' | 'recoger'>('domicilio');
  clienteNombre = signal<string>('');
  clienteTelefono = signal<string>('');
  clienteDireccion = signal<string>('');
  metodoPago = signal<string>('Efectivo al recibir');

  metodosPagoDisponibles = computed(() => {
    if (this.tipoEntrega() === 'domicilio') {
      return [
        'Efectivo al recibir',
        'Transferencia (Nequi / Daviplata)',
      ];
    }
    return [
      'Pagar en caja',
      'Transferencia (Nequi / Daviplata)',
    ];
  });
  notasPedido = signal<string>('');

  procesandoPedido = signal<boolean>(false);
  errorCheckout = signal<string | null>(null);
  pedidoConfirmado = signal<{
    pedido_id: number;
    subtotal: number;
    costo_envio: number;
    total: number;
    url_whatsapp: string;
  } | null>(null);

  zonaActual = computed(() => {
    const id = this.zonaSeleccionadaId();
    return this.zonasDomicilio().find((z) => z.id === id) || null;
  });

  costoEnvioCalculado = computed(() => {
    if (this.tipoEntrega() === 'recoger') return 0;
    const zona = this.zonaActual();
    if (!zona) return 4500;
    const sub = this.carritoService.totalGeneral();
    const tarifa = Number(zona.tarifa_base);
    const descuento = Number(zona.descuento_compra_grande);
    const minimo = Number(zona.monto_minimo_descuento);
    return sub >= minimo ? Math.max(0, tarifa - descuento) : tarifa;
  });

  cambiarTipoEntrega(tipo: 'domicilio' | 'recoger'): void {
    this.tipoEntrega.set(tipo);
    this.metodoPago.set(tipo === 'domicilio' ? 'Efectivo al recibir' : 'Pagar en caja');
  }
  
  aplicaDescuentoEnvio = computed(() => {
    if (this.tipoEntrega() === 'recoger') return false;
    const zona = this.zonaActual();
    if (!zona) return false;
    return this.carritoService.totalGeneral() >= Number(zona.monto_minimo_descuento);
  });

  totalFinalCheckout = computed(() => {
    return this.carritoService.totalGeneral() + this.costoEnvioCalculado();
  });
  todosLosProductos = signal<Producto[]>([]);
  busqueda = signal<string>('');
  mostrarSugerencias = signal<boolean>(false);
  categoriaActiva = signal<string>('TODAS');
  cargando = signal<boolean>(true);
  error = signal<string | null>(null);

  // Control nativo del Slider
  slideActual = signal<number>(0);
  banners = [
    {
      imagen: 'http://127.0.0.1:8000/static/banner_cerveza.jfif?v=2',
      alt: 'Tu cerveza favorita al mejor precio',
      categoria: 'CERVEZAS'
    },
    {
      imagen: 'http://127.0.0.1:8000/static/banner_aseog.jfif?v=2',
      alt: 'Tu aseo completo y fresco al mejor precio',
      categoria: 'ASEO'
    },
    {
      imagen: 'http://127.0.0.1:8000/static/banner_snacks.jfif?v=2',
      alt: 'Tus snacks favoritos al mejor precio',
      categoria: 'SNACKS'
    }
  ];

  categorias = computed(() => {
    const nombres = new Set<string>();
    for (const p of this.todosLosProductos()) {
      if (p.categoria_nombre && p.categoria_nombre !== 'General' && p.categoria_nombre !== '- Sin Departamento -') {
        nombres.add(p.categoria_nombre);
      }
    }
    return Array.from(nombres).sort();
  });

  productosFiltrados = computed(() => {
  const cat = this.categoriaActiva();
  const texto = this.busqueda().trim().toLowerCase();
  let lista = this.todosLosProductos();

  if (cat !== 'TODAS') {
    lista = lista.filter((p) => p.categoria_nombre?.toUpperCase() === cat.toUpperCase());
  }
  if (texto) {
    lista = lista.filter(
      (p) =>
        p.nombre.toLowerCase().includes(texto) ||
        (p.codigo && p.codigo.toLowerCase().includes(texto))
    );
  }
  return lista;
});


  paginaActual = signal<number>(1);
  productosPorPagina = 48;

  totalPaginas = computed(() => {
    const total = this.productosFiltrados().length;
    return Math.max(1, Math.ceil(total / this.productosPorPagina));
  });

  productosPaginados = computed(() => {
    const inicio = (this.paginaActual() - 1) * this.productosPorPagina;
    return this.productosFiltrados().slice(inicio, inicio + this.productosPorPagina);
  });

  paginasVisibles = computed(() => {
    const total = this.totalPaginas();
    const actual = this.paginaActual();
    const paginas: (number | string)[] = [];

    if (total <= 7) {
      for (let i = 1; i <= total; i++) paginas.push(i);
    } else {
      paginas.push(1);
      if (actual > 3) paginas.push('...');

      const inicio = Math.max(2, actual - 1);
      const fin = Math.min(total - 1, actual + 1);
      for (let i = inicio; i <= fin; i++) paginas.push(i);

      if (actual < total - 2) paginas.push('...');
      paginas.push(total);
    }
    return paginas;
  });

  constructor() {
    effect(() => {
      this.busqueda();
      this.categoriaActiva();
      this.paginaActual.set(1);
    });
  }

sugerenciasBusqueda = computed(() => {
    const texto = this.busqueda()
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    if (texto.length < 2) return [];

    return this.todosLosProductos()
      .filter((p) => {
        const nombre = (p.nombre || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const categoria = (p.categoria_nombre || '')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        const codigo = (p.codigo || '').toLowerCase();

        return (
          nombre.includes(texto) ||
          categoria.includes(texto) ||
          codigo.includes(texto)
        );
      })
      .sort((a, b) => {
        const aEmpieza = (a.nombre || '').toLowerCase().startsWith(texto) ? 0 : 1;
        const bEmpieza = (b.nombre || '').toLowerCase().startsWith(texto) ? 0 : 1;
        return aEmpieza - bEmpieza;
      })
      .slice(0, 8);
  });

  ngOnInit(): void {
    this.cargarProductos();
    this.carritoService.cargarCarrito();
    this.iniciarAutoSlide();
    this.cargarZonasDomicilio();
  }

  ngOnDestroy(): void {
    if (this.intervaloSlide) {
      clearInterval(this.intervaloSlide);
    }
  }

  iniciarAutoSlide(): void {
    this.intervaloSlide = setInterval(() => {
      this.siguienteSlide();
    }, 5000);
  }

  siguienteSlide(): void {
    this.slideActual.update((i) => (i + 1) % this.banners.length);
  }

  anteriorSlide(): void {
    this.slideActual.update((i) => (i - 1 + this.banners.length) % this.banners.length);
  }

  irASlide(indice: number): void {
    this.slideActual.set(indice);
  }

  pausarSlide(): void {
    if (this.intervaloSlide) {
      clearInterval(this.intervaloSlide);
      this.intervaloSlide = null;
    }
  }

  reanudarSlide(): void {
    if (!this.intervaloSlide) {
      this.iniciarAutoSlide();
    }
  }

  cargarProductos(): void {
    this.cargando.set(true);
    this.error.set(null);

    this.productosService.obtenerProductos(this.busqueda()).subscribe({
      next: (data) => {
        this.todosLosProductos.set(data);
        this.cargando.set(false);
      },
      error: (err) => {
        console.error('Error al cargar productos:', err);
        this.error.set('No se pudieron cargar los productos. Verifica que Django esté corriendo en el puerto 8000.');
        this.cargando.set(false);
      }

      
    });
  }

  alEscribirBusqueda(valor: string): void {
  this.busqueda.set(valor);
  this.mostrarSugerencias.set(valor.trim().length >= 2);
}

seleccionarSugerencia(producto: Producto): void {
  this.busqueda.set(producto.nombre);
  this.mostrarSugerencias.set(false);
}

  seleccionarCategoria(cat: string): void {
    this.categoriaActiva.set(cat);
  }

  getIconoCategoria(cat: string): string {
    const c = cat.toUpperCase();
    if (c.includes('ABARROTE')) return 'bi-basket2-fill';
    if (c.includes('PERSONAL')) return 'bi-person-heart';
    if (c.includes('ASEO')) return 'bi-droplet-fill';
    if (c.includes('BEBIDA')) return 'bi-cup-straw';
    if (c.includes('CERVEZA') || c.includes('LICOR')) return 'bi-tropical-drink';
    if (c.includes('FARMACIA')) return 'bi-capsule';
    if (c.includes('SNACK') || c.includes('DULCE')) return 'bi-bag-heart-fill';
    if (c.includes('EMBUTIDO') || c.includes('CARNE')) return 'bi-egg-fried';
    if (c.includes('PANADERIA')) return 'bi-shop';
    return 'bi-tag-fill';
  }

  getImagenUrl(imagenUrl: string | null): string {
    if (!imagenUrl) return 'https://placehold.co/300x200/ffffff/6c757d?text=Sin+Imagen';
    return imagenUrl.startsWith('http') ? imagenUrl : `http://127.0.0.1:8000${imagenUrl}`;
  }


cargarZonasDomicilio(): void {
    this.http.get<ZonaDomicilio[]>('http://127.0.0.1:8000/api/zonas/').subscribe({
      next: (zonas) => {
        this.zonasDomicilio.set(zonas);
        if (zonas.length > 0 && !this.zonaSeleccionadaId()) {
          this.zonaSeleccionadaId.set(zonas[0].id);
        }
      },
      error: (err) => console.error('Error cargando zonas de domicilio:', err),
    });
  }

  abrirCheckout(): void {
    this.carritoService.abierto.set(false);
    this.errorCheckout.set(null);
    this.pedidoConfirmado.set(null);
    if (this.zonasDomicilio().length === 0) {
      this.cargarZonasDomicilio();
    }
    this.checkoutAbierto.set(true);
  }

  cerrarCheckout(): void {
    this.checkoutAbierto.set(false);
    this.errorCheckout.set(null);
  }

  confirmarPedido(): void {
    this.errorCheckout.set(null);

    if (!this.clienteNombre().trim() || !this.clienteTelefono().trim()) {
      this.errorCheckout.set('Por favor ingresa tu nombre completo y teléfono de contacto.');
      return;
    }
    if (this.tipoEntrega() === 'domicilio' && !this.clienteDireccion().trim()) {
      this.errorCheckout.set('Por favor ingresa la dirección y barrio de entrega en Yopal.');
      return;
    }

    const payload = {
      nombre: this.clienteNombre().trim(),
      telefono: this.clienteTelefono().trim(),
      tipo_entrega: this.tipoEntrega(),
      zona_id: this.tipoEntrega() === 'domicilio' ? this.zonaSeleccionadaId() : null,
      direccion: this.clienteDireccion().trim(),
      metodo_pago: this.metodoPago(),
      notas: this.notasPedido().trim(),
      items: this.carritoService.items().map((item) => ({
        id: item.producto_id,
        cantidad: item.cantidad,
      })),
    };

    this.procesandoPedido.set(true);

    this.http.post<any>('http://127.0.0.1:8000/api/checkout/', payload).subscribe({
      next: (resp) => {
        this.procesandoPedido.set(false);
        this.pedidoConfirmado.set(resp);
        this.carritoService.vaciarCarrito();
        this.cargarProductos(); // Actualiza stock en el catálogo
        window.open(resp.url_whatsapp, '_blank');
      },
      error: (err) => {
        this.procesandoPedido.set(false);
        this.errorCheckout.set(
          err?.error?.error || 'Ocurrió un error al procesar el pedido. Verifica conexión con Django.'
        );
      },
    });
  }

irAPagina(pagina: number | string): void {
    if (typeof pagina !== 'number') return;
    if (pagina < 1 || pagina > this.totalPaginas()) return;
    this.paginaActual.set(pagina);
    window.scrollTo({ top: 320, behavior: 'smooth' });
  }

}