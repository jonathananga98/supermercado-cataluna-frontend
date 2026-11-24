import {
  Component, OnInit, OnDestroy, AfterViewInit, ElementRef,
  inject, signal, computed, effect, untracked, viewChild,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductosService, Producto } from './services/productos';
import { CarritoService } from './services/carrito';
import { AuthService } from './services/auth';
import { HorarioService } from './services/horario';
import { PedidosService, PedidoRespuesta } from './services/pedidos';
import { ToastService } from './services/toast';
import { AuthModal } from './components/auth-modal';
import { API_URL, BACKEND_URL, TIENDA, urlWhatsapp } from './config';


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
  imports: [CommonModule, FormsModule, AuthModal],
  templateUrl: './app.html',
  styleUrl: './app.css'
})
export class App implements OnInit, AfterViewInit, OnDestroy {
  private productosService = inject(ProductosService);
  carritoService = inject(CarritoService);
  auth = inject(AuthService);
  horario = inject(HorarioService);
  toast = inject(ToastService);
  private pedidosService = inject(PedidosService);
  private http = inject(HttpClient);
  private intervaloSlide: any;

  readonly tienda = TIENDA;
  readonly whatsappRapidoUrl = urlWhatsapp(
    '¡Hola Supermercado Cataluña! 👋 Quiero hacer un pedido a domicilio en Yopal.'
  );
  readonly whatsappFlotanteUrl = urlWhatsapp('¡Hola Supermercado Cataluña! 👋 Necesito ayuda con un pedido.');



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
  pedidoConfirmado = signal<PedidoRespuesta | null>(null);

  // Checkout híbrido: invitado o con cuenta
  crearCuenta = signal<boolean>(false);
  passwordCuenta = signal<string>('');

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
      imagen: `${BACKEND_URL}/static/banner_cerveza.jfif?v=2`,
      alt: 'Tu cerveza favorita al mejor precio',
      categoria: 'CERVEZAS'
    },
    {
      imagen: `${BACKEND_URL}/static/banner_aseog.jfif?v=2`,
      alt: 'Tu aseo completo y fresco al mejor precio',
      categoria: 'ASEO'
    },
    {
      imagen: `${BACKEND_URL}/static/banner_snacks.jfif?v=2`,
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

    // La meta del descuento en domicilio sigue a la zona elegida (por defecto $90.000 → $1.000)
    effect(() => {
      const zona = this.zonaActual();
      if (zona) {
        this.carritoService.metaDescuento.set(Number(zona.monto_minimo_descuento));
        this.carritoService.valorDescuento.set(Number(zona.descuento_compra_grande));
      }
    });

    // Si el cliente inicia sesión con el checkout abierto, se autocompletan sus datos
    effect(() => {
      this.auth.usuario();
      if (untracked(() => this.checkoutAbierto())) {
        untracked(() => this.autocompletarDatosCliente());
      }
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
    this.auth.verificarSesion();
  }

  ngAfterViewInit(): void {
    this.iniciarEfectoHero();
  }

  ngOnDestroy(): void {
    if (this.intervaloSlide) {
      clearInterval(this.intervaloSlide);
    }
    this.detenerEfectoHero();
  }

  // ---------------------------------------------------------------------------
  // Hero interactivo: spotlight + parallax sutil (mouse y touch)
  // Se maneja con listeners nativos pasivos y requestAnimationFrame escribiendo variables CSS:
  // no dispara detección de cambios de Angular, así que es ligero incluso en móviles.
  // ---------------------------------------------------------------------------
  private heroEl = viewChild<ElementRef<HTMLElement>>('hero');
  private heroListeners: Array<[string, EventListener]> = [];
  private heroRaf = 0;
  private heroPunto = { x: 0, y: 0 };
  private heroRect: DOMRect | null = null;

  private iniciarEfectoHero(): void {
    const el = this.heroEl()?.nativeElement;
    if (!el || typeof window === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const medir = () => (this.heroRect = el.getBoundingClientRect());
    const mover = (clientX: number, clientY: number) => {
      if (!this.heroRect) medir();
      this.heroPunto = { x: clientX - this.heroRect!.left, y: clientY - this.heroRect!.top };
      if (!this.heroRaf) this.heroRaf = requestAnimationFrame(() => this.pintarHero(el));
    };
    const entrar = () => {
      medir();
      el.classList.add('hero-activo');
    };
    const salir = () => {
      el.classList.remove('hero-activo');
      el.style.setProperty('--nx', '0');
      el.style.setProperty('--ny', '0');
    };

    const oyentes: Array<[string, EventListener]> = [
      ['mouseenter', entrar],
      ['mousemove', ((e: MouseEvent) => mover(e.clientX, e.clientY)) as EventListener],
      ['mouseleave', salir],
      ['touchstart', ((e: TouchEvent) => { entrar(); mover(e.touches[0].clientX, e.touches[0].clientY); }) as EventListener],
      ['touchmove', ((e: TouchEvent) => mover(e.touches[0].clientX, e.touches[0].clientY)) as EventListener],
      ['touchend', salir],
      ['touchcancel', salir],
    ];
    for (const [tipo, fn] of oyentes) el.addEventListener(tipo, fn, { passive: true });
    this.heroListeners = oyentes;
    window.addEventListener('resize', medir, { passive: true });
    this.heroListeners.push(['resize', medir as EventListener]);
  }

  private pintarHero(el: HTMLElement): void {
    this.heroRaf = 0;
    const r = this.heroRect;
    if (!r || !r.width || !r.height) return;
    const { x, y } = this.heroPunto;
    // Spotlight: posición exacta del cursor/dedo
    el.style.setProperty('--mx', `${x}px`);
    el.style.setProperty('--my', `${y}px`);
    // Parallax: posición normalizada (-1…1); el CSS la convierte en un desplazamiento de la imagen
    // proporcional a su tamaño (así nunca se ve un borde, ni en móviles con banners bajitos).
    const nx = Math.max(-1, Math.min(1, (x / r.width - 0.5) * 2));
    const ny = Math.max(-1, Math.min(1, (y / r.height - 0.5) * 2));
    el.style.setProperty('--nx', nx.toFixed(3));
    el.style.setProperty('--ny', ny.toFixed(3));
  }

  private detenerEfectoHero(): void {
    const el = this.heroEl()?.nativeElement;
    for (const [tipo, fn] of this.heroListeners) {
      if (tipo === 'resize') window.removeEventListener(tipo, fn);
      else el?.removeEventListener(tipo, fn);
    }
    this.heroListeners = [];
    if (this.heroRaf) cancelAnimationFrame(this.heroRaf);
  }

  verProductos(): void {
    document.getElementById('catalogo')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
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

    // Siempre se descarga el catálogo completo: la búsqueda y los filtros se hacen en el cliente
    this.productosService.obtenerProductos().subscribe({
      next: (data) => {
        this.todosLosProductos.set(data);
        this.cargando.set(false);
        this.carritoService.sincronizarConCatalogo(data);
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
    return imagenUrl.startsWith('http') ? imagenUrl : `${BACKEND_URL}${imagenUrl}`;
  }


cargarZonasDomicilio(): void {
    this.http.get<ZonaDomicilio[]>(`${API_URL}/zonas/`).subscribe({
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
    this.crearCuenta.set(false);
    this.passwordCuenta.set('');
    if (this.zonasDomicilio().length === 0) {
      this.cargarZonasDomicilio();
    }
    this.autocompletarDatosCliente();
    this.checkoutAbierto.set(true);
  }

  cerrarCheckout(): void {
    this.checkoutAbierto.set(false);
    this.errorCheckout.set(null);
  }

  /** Si hay sesión, rellena nombre, teléfono y dirección (sin pisar lo que el cliente ya escribió). */
  private autocompletarDatosCliente(): void {
    const u = this.auth.usuario();
    if (!u) return;
    if (!this.clienteNombre().trim()) this.clienteNombre.set(u.nombre);
    if (!this.clienteTelefono().trim()) this.clienteTelefono.set(u.telefono);
    if (!this.clienteDireccion().trim() && u.direccion) this.clienteDireccion.set(u.direccion);
  }

  confirmarPedido(): void {
    if (this.procesandoPedido()) return; // evita pedidos duplicados por doble clic
    this.errorCheckout.set(null);

    if (this.carritoService.items().length === 0) {
      this.errorCheckout.set('Tu carrito está vacío.');
      return;
    }
    if (!this.clienteNombre().trim() || !this.clienteTelefono().trim()) {
      this.errorCheckout.set('Por favor ingresa tu nombre completo y teléfono de contacto.');
      return;
    }
    if (this.clienteTelefono().replace(/\D/g, '').length < 7) {
      this.errorCheckout.set('Ingresa un teléfono válido (ej. 310 123 4567).');
      return;
    }
    if (this.tipoEntrega() === 'domicilio' && !this.clienteDireccion().trim()) {
      this.errorCheckout.set('Por favor ingresa la dirección y barrio de entrega en Yopal.');
      return;
    }
    const quiereCuenta = this.crearCuenta() && !this.auth.logueado();
    if (quiereCuenta && this.passwordCuenta().length < 6) {
      this.errorCheckout.set('La contraseña de tu cuenta debe tener al menos 6 caracteres.');
      return;
    }

    this.procesandoPedido.set(true);

    this.pedidosService
      .crear({
        nombre: this.clienteNombre().trim(),
        telefono: this.clienteTelefono().trim(),
        tipo_entrega: this.tipoEntrega(),
        zona_id: this.tipoEntrega() === 'domicilio' ? this.zonaSeleccionadaId() : null,
        direccion: this.clienteDireccion().trim(),
        metodo_pago: this.metodoPago(),
        notas: this.notasPedido().trim(),
        items: this.carritoService.items().map((item) => ({ id: item.producto_id, cantidad: item.cantidad })),
        ...(quiereCuenta ? { crear_cuenta: true, password: this.passwordCuenta() } : {}),
      })
      .subscribe({
        next: (resp) => {
          this.procesandoPedido.set(false);
          this.pedidoConfirmado.set(resp);
          this.carritoService.vaciarCarrito();
          this.notasPedido.set('');
          this.crearCuenta.set(false);
          this.passwordCuenta.set('');

          if (resp.sesion) this.auth.guardarSesion(resp.sesion);
          if (resp.cuenta) this.toast.mostrar(resp.cuenta.mensaje, resp.cuenta.creada ? 'success' : 'warning', 5000);

          this.cargarProductos(); // refresca el stock mostrado en el catálogo

          // WhatsApp con el resumen y el número de pedido oficial. Si el navegador bloquea la
          // ventana emergente, el botón "Abrir WhatsApp" de la pantalla de confirmación sigue ahí.
          const ventana = window.open(resp.url_whatsapp, '_blank');
          if (!ventana) {
            this.toast.mostrar('Toca "Abrir WhatsApp" para enviar tu pedido.', 'info', 5000);
          }
        },
        error: (err) => {
          this.procesandoPedido.set(false);
          if (err?.status === 409 || err?.status === 404) {
            this.cargarProductos(); // el stock cambió: actualiza catálogo y ajusta el carrito
          }
          this.errorCheckout.set(
            err?.status === 0
              ? 'No se pudo conectar con el servidor. Verifica tu conexión e intenta de nuevo.'
              : err?.status === 429
                ? 'Has hecho muchos pedidos seguidos. Espera un momento o escríbenos por WhatsApp.'
                : err?.error?.error || 'Ocurrió un error al procesar el pedido. Intenta de nuevo.'
          );
        },
      });
  }

irAPagina(pagina: number | string): void {
    if (typeof pagina !== 'number') return;
    if (pagina < 1 || pagina > this.totalPaginas()) return;
    this.paginaActual.set(pagina);
    this.verProductos();
  }

}