import {
  Component, OnInit, OnDestroy, AfterViewInit, ElementRef,
  inject, signal, computed, effect, untracked, viewChild, HostListener,
  afterNextRender, Injector,
} from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ProductosService, Producto } from './services/productos';
import { CarritoService, ItemCarrito } from './services/carrito';
import { AuthService } from './services/auth';
import { HorarioService } from './services/horario';
import { PedidosService, PedidoRespuesta, PedidoCuenta } from './services/pedidos';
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


// =============================================================================
// MODO FIESTA — "Armar mi Cava"  ·  AJUSTA AQUÍ LOS VALORES DEL MÓDULO
// =============================================================================
export const MODO_FIESTA = {
  totalBotellas: 30,               // tamaño de la cava (la opción surtida reparte mitad y mitad)
  precioServicioCavaHielo: 15000,  // Servicio de Cava + Hielo. Pon 0 para ofrecerlo gratis.
  precioDepositoEnvase: 18000,     // Depósito canasta / envase retornable. Pon 0 para no cobrarlo.
  nombreServicio: 'Servicio Cava + Hielo (bien heladas)',
  nombreDeposito: 'Depósito canasta / envase retornable',
  idServicio: -9001,               // ids negativos: nunca chocan con productos reales
  idDeposito: -9002,
};

export type ModoCava = 'una' | 'surtida';

/** Producto que el cliente ya compró (agrupado a partir de su historial de pedidos). */
export interface CompraFrecuente {
  clave: string;
  producto_id: number | null;
  nombre: string;
  imagen_url: string | null;
  veces: number;                 // en cuántos pedidos aparece
  unidades: number;              // total de unidades compradas
  ultimaFecha: string;
  ultimoPrecio: number;
  precioHoy: number | null;      // precio actual del catálogo (null si ya no existe)
  catalogo: Producto | null;     // producto vivo del catálogo (el que se agrega al carrito)
  disponibilidad: 'ok' | 'agotado' | 'no-disponible' | 'verificando';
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
  private injector = inject(Injector);
  private intervaloSlide: any;

  readonly tienda = TIENDA;
  readonly whatsappRapidoUrl = urlWhatsapp(
    '¡Hola Supermercado Cataluña! Quiero hacer un pedido en Yopal.'
  );
  readonly whatsappFlotanteUrl = urlWhatsapp('¡Hola Supermercado Cataluña!  Necesito ayuda con un pedido.');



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
aceptaMayorEdad = signal<boolean>(false);
modalLegal = signal<'terminos' | 'privacidad' | 'alcohol' | null>(null);

  carritoTieneAlcohol = computed(() =>
    this.carritoService.items().some((item) => {
      const texto = this.normalizarTexto(item.nombre);
      return (
        texto.includes('cerveza') ||
        texto.includes('aguila') ||
        texto.includes('corona') ||
        texto.includes('coronita') ||
        texto.includes('club') ||
        texto.includes('costena') ||
        texto.includes('bacana') ||
        texto.includes('tkt') ||
        texto.includes('cava') ||
        texto.includes('licor') ||
        texto.includes('aguardiente') ||
        texto.includes('ron') ||
        texto.includes('whisky')
      );
    })
  );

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
    alt: 'Modo fiesta: canastas y cavas con cervezas frías en Supermercado Cataluña',
    categoria: 'CERVEZAS'
  },
  {
    imagen: `${BACKEND_URL}/static/banner_aseog.jfif?v=2`,
    alt: 'Productos de aseo y limpieza del hogar en Supermercado Cataluña',
    categoria: 'ASEO'
  },
  {
    imagen: `${BACKEND_URL}/static/banner_snacks.jfif?v=2`,
    alt: 'Snacks y pasabocas variados en Supermercado Cataluña',
    categoria: 'SNACKS'
  },
  {
    imagen: `${BACKEND_URL}/static/banner_mascotas.jfif?v=2`,
    alt: 'Alimento y accesorios para mascotas en Supermercado Cataluña',
    categoria: 'MASCOTAS'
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

  /**
   * Siempre devuelve el MISMO número de casillas (7) cuando hay más de 7 páginas.
   * Así los botones "Anterior" / "Siguiente" y los números no se desplazan de lugar
   * entre una página y otra, y se puede hacer clic repetido en el mismo punto.
   */
  paginasVisibles = computed(() => {
    const total = this.totalPaginas();
    const actual = this.paginaActual();
    const paginas: (number | string)[] = [];

    if (total <= 7) {
      for (let i = 1; i <= total; i++) paginas.push(i);
    } else if (actual <= 4) {
      paginas.push(1, 2, 3, 4, 5, '...', total);
    } else if (actual >= total - 3) {
      paginas.push(1, '...', total - 4, total - 3, total - 2, total - 1, total);
    } else {
      paginas.push(1, '...', actual - 1, actual, actual + 1, '...', total);
    }
    return paginas;
  });

  /** Ancho del viewport (para ignorar los resize que dispara la barra del navegador móvil). */
  private anchoViewport = typeof window !== 'undefined' ? window.innerWidth : 0;

// --- Modo Góndolas Horizontales estilo Rappi (cuando está en TODAS y sin búsqueda) ---
  modoGondolas = computed(() => {
    return this.categoriaActiva() === 'TODAS' && !this.busqueda().trim();
  });

  gondolasPorCategoria = computed(() => {
    const mapa = new Map<string, Producto[]>();
    const MIN_PRODUCTOS_GONDOLA = 5;

    for (const p of this.todosLosProductos()) {
      const cat = p.categoria_nombre?.trim();
      if (!cat || cat === 'General' || cat === '- SIN DEPARTAMENTO -') continue;
      if (!mapa.has(cat)) mapa.set(cat, []);
      mapa.get(cat)!.push(p);
    }

    return Array.from(mapa.entries())
      .sort(([catA, itemsA], [catB, itemsB]) => {
        const aCorta = itemsA.length < MIN_PRODUCTOS_GONDOLA ? 1 : 0;
        const bCorta = itemsB.length < MIN_PRODUCTOS_GONDOLA ? 1 : 0;
        if (aCorta !== bCorta) return aCorta - bCorta;
        return catA.localeCompare(catB);
      })
      .map(([nombre, items]) => {
        // Prioriza productos con stock disponible en la vista previa horizontal
        const ordenados = [...items].sort(
          (a, b) => (b.stock > 0 ? 1 : 0) - (a.stock > 0 ? 1 : 0)
        );
        return {
          nombre,
          total: items.length,
          productos: ordenados.slice(0, 12),
        };
      });
  });
 
  desplazarGondola(contenedor: HTMLElement, direccion: number): void {
    const paso = Math.max(260, contenedor.clientWidth * 0.75);
    contenedor.scrollBy({ left: direccion * paso, behavior: 'smooth' });
  }

  verCategoriaCompleta(categoria: string): void {
    this.categoriaActiva.set(categoria);
    this.asegurarInicioCatalogo();
  }

  // ---------------------------------------------------------------------------
  // MODO FIESTA — Armar mi Cava (30 botellas)
  // ---------------------------------------------------------------------------
  readonly fiesta = MODO_FIESTA;
  modalFiestaAbierto = signal<boolean>(false);
  modoCava = signal<ModoCava>('una');
  marcaPrincipal = signal<number | null>(null);   // id de producto
  marcaSecundaria = signal<number | null>(null);  // id de producto (solo modo surtida)
  incluirHieloCava = signal<boolean>(false);
  incluirEnvase = signal<boolean>(false);
  busquedaFiesta = signal<string>('');

  /** Partículas decorativas del banner (deterministas: sin aleatoriedad en el render). */
  readonly particulasFiesta = Array.from({ length: 18 }, (_, i) => ({
    izq: (i * 53 + 7) % 96,
    retraso: (i * 0.77) % 6,
    duracion: 6 + ((i * 1.3) % 5),
    tam: 3 + ((i * 7) % 5),
    tipo: i % 4 === 0 ? 'chispa' : 'hielo',
  }));

  unidadesPorMarca = computed(() =>
    this.modoCava() === 'una' ? MODO_FIESTA.totalBotellas : MODO_FIESTA.totalBotellas / 2
  );

  /** Cervezas reales del catálogo con su disponibilidad (stock menos lo que ya hay en el carrito). */
  cervezasFiesta = computed(() => {
    const unidades = this.unidadesPorMarca();
    const texto = this.normalizarTexto(this.busquedaFiesta());
    return this.todosLosProductos()
      .filter((p) => (p.categoria_nombre || '').toUpperCase().includes('CERVEZA'))
      .filter((p) => !texto || this.normalizarTexto(p.nombre).includes(texto))
      .map((p) => {
        const disponible = this.stockDisponible(p);
        return { producto: p, disponible, alcanza: disponible >= unidades };
      })
      .sort(
        (a, b) =>
          Number(b.alcanza) - Number(a.alcanza) || a.producto.nombre.localeCompare(b.producto.nombre)
      );
  });

  totalCervezasCatalogo = computed(
    () => this.todosLosProductos().filter((p) => (p.categoria_nombre || '').toUpperCase().includes('CERVEZA')).length
  );

  productoPrincipal = computed(() => this.buscarProducto(this.marcaPrincipal()));
  productoSecundario = computed(() => this.buscarProducto(this.marcaSecundaria()));

  /** Líneas de botellas según lo elegido hasta ahora (sirve también como vista previa parcial). */
  lineasCava = computed(() => {
    const unidades = this.unidadesPorMarca();
    const lineas: { producto: Producto; cantidad: number; subtotal: number }[] = [];
    const a = this.productoPrincipal();
    if (a) lineas.push({ producto: a, cantidad: unidades, subtotal: Number(a.precio_venta) * unidades });
    if (this.modoCava() === 'surtida') {
      const b = this.productoSecundario();
      if (b) lineas.push({ producto: b, cantidad: unidades, subtotal: Number(b.precio_venta) * unidades });
    }
    return lineas;
  });

  subtotalBotellasFiesta = computed(() =>
    this.lineasCava().reduce((acc, l) => acc + l.subtotal, 0)
  );
  costoServicioFiesta = computed(() => (this.incluirHieloCava() ? MODO_FIESTA.precioServicioCavaHielo : 0));
  costoDepositoFiesta = computed(() => (this.incluirEnvase() ? MODO_FIESTA.precioDepositoEnvase : 0));
  totalFiesta = computed(
    () => this.subtotalBotellasFiesta() + this.costoServicioFiesta() + this.costoDepositoFiesta()
  );

  cavaLista = computed(() => {
    const unidades = this.unidadesPorMarca();
    const a = this.productoPrincipal();
    if (!a || this.stockDisponible(a) < unidades) return false;
    if (this.modoCava() === 'una') return true;
    const b = this.productoSecundario();
    return !!b && b.id !== a.id && this.stockDisponible(b) >= unidades;
  });

  mensajeFiesta = computed(() => {
    if (this.cavaLista()) return '';
    return this.modoCava() === 'una'
      ? 'Elige la cerveza para tus 30 botellas.'
      : this.marcaPrincipal() === null
        ? 'Elige la primera marca (15 botellas).'
        : 'Elige una segunda marca distinta (15 botellas).';
  });

  // ---------------------------------------------------------------------------
  // MI CUENTA — historial de pedidos y compras frecuentes (solo clientes con sesión)
  // ---------------------------------------------------------------------------
  cuentaAbierta = signal<boolean>(false);
  cuentaTab = signal<'pedidos' | 'compras'>('pedidos');
  misPedidos = signal<PedidoCuenta[]>([]);
  cuentaCargando = signal<boolean>(false);
  cuentaCargada = signal<boolean>(false);
  cuentaError = signal<string | null>(null);
  pedidoExpandidoId = signal<number | null>(null);

  /** Productos comprados antes, agrupados (los pedidos cancelados no cuentan como compra). */
  comprasFrecuentes = computed<CompraFrecuente[]>(() => {
    const catalogo = new Map(this.todosLosProductos().map((p) => [p.id, p]));
    const catalogoListo = catalogo.size > 0;
    const grupos = new Map<string, {
      producto_id: number | null; nombre: string; imagen: string | null;
      veces: number; unidades: number; fecha: string; precio: number;
    }>();

    for (const pedido of this.misPedidos()) {
      if (pedido.estado === 'CANCELADO') continue;
      const vistos = new Set<string>();
      for (const d of pedido.detalles ?? []) {
        const clave = d.producto_id !== null ? `p${d.producto_id}` : `n${this.normalizarTexto(d.nombre_producto)}`;
        let g = grupos.get(clave);
        if (!g) {
          g = {
            producto_id: d.producto_id, nombre: d.nombre_producto, imagen: d.imagen_url,
            veces: 0, unidades: 0, fecha: pedido.fecha_creacion, precio: Number(d.precio_unitario),
          };
          grupos.set(clave, g);
        }
        g.unidades += Number(d.cantidad) || 0;
        if (!vistos.has(clave)) { g.veces++; vistos.add(clave); }
        if (!g.imagen && d.imagen_url) g.imagen = d.imagen_url;
        if (Date.parse(pedido.fecha_creacion) > Date.parse(g.fecha)) {   // se queda con la compra más reciente
          g.fecha = pedido.fecha_creacion;
          g.precio = Number(d.precio_unitario);
          g.nombre = d.nombre_producto;
        }
      }
    }

    return Array.from(grupos.entries())
      .map(([clave, g]): CompraFrecuente => {
        const vivo = g.producto_id !== null ? catalogo.get(g.producto_id) ?? null : null;
        let disponibilidad: CompraFrecuente['disponibilidad'];
        if (!catalogoListo && this.cargando()) disponibilidad = 'verificando';
        else if (!vivo) disponibilidad = 'no-disponible';
        else disponibilidad = (Number(vivo.stock) || 0) > 0 ? 'ok' : 'agotado';
        return {
          clave,
          producto_id: g.producto_id,
          nombre: vivo?.nombre ?? g.nombre,
          imagen_url: vivo?.imagen_url ?? g.imagen,
          veces: g.veces,
          unidades: g.unidades,
          ultimaFecha: g.fecha,
          ultimoPrecio: g.precio,
          precioHoy: vivo ? Number(vivo.precio_venta) : null,
          catalogo: vivo,
          disponibilidad,
        };
      })
      .sort((a, b) => b.veces - a.veces || b.unidades - a.unidades || Date.parse(b.ultimaFecha) - Date.parse(a.ultimaFecha));
  });

  /** Pedidos que cuentan como compra real (los cancelados no). */
  pedidosValidos = computed(() => this.misPedidos().filter((p) => p.estado !== 'CANCELADO').length);

  /**
   * "Mis compras" = recompra útil: SOLO productos comprados en 2 o más pedidos distintos.
   * Así la pestaña nunca clona la lista de un único pedido (eso ya se ve en "Mis pedidos").
   */
  comprasRecurrentes = computed<CompraFrecuente[]>(() =>
    this.comprasFrecuentes().filter((c) => c.veces >= 2)
  );

  /** Cuántos productos del pedido se pueden volver a pedir hoy (existen en catálogo y tienen stock). */
  disponiblesPedido(p: PedidoCuenta): number {
    const catalogo = new Map(this.todosLosProductos().map((x) => [x.id, x]));
    return (p.detalles ?? []).filter((d) => {
      const vivo = d.producto_id !== null ? catalogo.get(d.producto_id) : undefined;
      return !!vivo && this.stockDisponible(vivo) > 0;
    }).length;
  }

  /**
   * Repetir pedido: agrega al carrito los ítems que sigan disponibles (precio y stock actuales del catálogo).
   * Si no hay stock suficiente agrega lo que alcance y avisa; no toca el backend ni el checkout.
   */
  repetirPedido(p: PedidoCuenta): void {
    const catalogo = new Map(this.todosLosProductos().map((x) => [x.id, x]));
    const nuevos: ItemCarrito[] = [];
    let omitidos = 0;
    let parciales = 0;

    // Se acumulan cantidades por producto por si el pedido repite el mismo id en dos líneas
    const pedidas = new Map<number, number>();
    for (const d of p.detalles ?? []) {
      if (d.producto_id === null) { omitidos++; continue; }
      pedidas.set(d.producto_id, (pedidas.get(d.producto_id) ?? 0) + (Number(d.cantidad) || 0));
    }

    for (const [id, pedida] of pedidas) {
      const vivo = catalogo.get(id);
      const disponible = vivo ? this.stockDisponible(vivo) : 0;
      if (!vivo || disponible <= 0) { omitidos++; continue; }
      const cantidad = Math.min(pedida, disponible);
      if (cantidad < pedida) parciales++;
      const precio = Number(vivo.precio_venta);
      nuevos.push({
        producto_id: vivo.id,
        nombre: vivo.nombre,
        precio_venta: precio,
        stock: Number(vivo.stock) || 0,
        imagen_url: vivo.imagen_url,
        cantidad,
        subtotal: precio * cantidad,
      });
    }

    if (nuevos.length === 0) {
      this.toast.mostrar('Ningún producto de este pedido está disponible por ahora.', 'warning', 4500);
      return;
    }

    this.carritoService.items.update((lista) => {
      let nueva = lista;
      for (const n of nuevos) nueva = this.upsertItemCarrito(nueva, n);
      return nueva;
    });

    const aviso = omitidos + parciales > 0
      ? ` (${omitidos > 0 ? omitidos + ' sin disponibilidad' : ''}${omitidos > 0 && parciales > 0 ? ' · ' : ''}${parciales > 0 ? parciales + ' con cantidad ajustada al stock' : ''})`
      : '';
    this.toast.mostrar(
      `Agregamos ${nuevos.length} ${nuevos.length === 1 ? 'producto' : 'productos'} de ${p.codigo} a tu carrito.${aviso}`,
      omitidos + parciales > 0 ? 'warning' : 'success',
      4500
    );
    this.verCarritoDesdeCuenta();
  }

  /** Desde el estado vacío de "Mis compras": lleva al historial para repetir un pedido. */
  irAMisPedidos(): void {
    this.cuentaTab.set('pedidos');
  }

  abrirCuenta(tab: 'pedidos' | 'compras' = 'pedidos'): void {
    if (!this.auth.logueado()) {
      this.auth.modal.set('login');
      return;
    }
    this.cuentaTab.set(tab);
    this.cuentaAbierta.set(true);
    document.body.style.overflow = 'hidden';
    this.cargarMisPedidos(); // siempre refresca; mientras tanto se ve lo ya cargado
  }

  cerrarCuenta(): void {
    this.cuentaAbierta.set(false);
    document.body.style.overflow = '';
  }

  cargarMisPedidos(): void {
    if (this.cuentaCargando()) return;
    this.cuentaCargando.set(true);
    this.cuentaError.set(null);

    this.pedidosService.misPedidos().subscribe({
      next: (lista) => {
        this.cuentaCargando.set(false);
        if (!this.auth.logueado()) return; // cerró sesión mientras cargaba: se descarta
        this.misPedidos.set(Array.isArray(lista) ? lista : []);
        this.cuentaCargada.set(true);
      },
      error: (err) => {
        this.cuentaCargando.set(false);
        if (err?.status === 401) {
          // Token vencido o revocado: mismo criterio que AuthService.verificarSesion()
          this.auth.sesion.set(null);
          this.toast.mostrar('Tu sesión venció. Inicia sesión de nuevo.', 'warning', 4500);
          this.auth.modal.set('login');
          return;
        }
        this.cuentaError.set(
          err?.status === 0
            ? 'No se pudo conectar con el servidor. Verifica tu conexión.'
            : 'No pudimos cargar tu historial. Intenta de nuevo.'
        );
      },
    });
  }

  alternarPedido(id: number): void {
    this.pedidoExpandidoId.update((actual) => (actual === id ? null : id));
  }

  unidadesPedido(p: PedidoCuenta): number {
    return (p.detalles ?? []).reduce((acc, d) => acc + (Number(d.cantidad) || 0), 0);
  }

  textoEntrega(tipo: string): string {
    return tipo === 'recoger' ? 'Recoger en tienda' : 'Domicilio';
  }

  claseEstado(estado: string): string {
    return estado === 'ENTREGADO' ? 'ok' : estado === 'CANCELADO' ? 'cancelado' : 'pendiente';
  }

  /** Reutiliza la lógica del carrito (respeta stock y muestra sus propios avisos con ToastService). */
  agregarCompra(c: CompraFrecuente): void {
    if (!c.catalogo) {
      this.toast.mostrar(`${c.nombre} ya no está disponible en la tienda.`, 'warning');
      return;
    }
    this.carritoService.agregarProducto(c.catalogo);
  }

  verCarritoDesdeCuenta(): void {
    this.cerrarCuenta();
    this.carritoService.abierto.set(true);
  }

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

    // Al cerrar sesión (o vencer el token) se borra todo rastro de "Mi cuenta"
    effect(() => {
      if (!this.auth.usuario()) {
        untracked(() => {
          this.misPedidos.set([]);
          this.cuentaCargada.set(false);
          this.cuentaError.set(null);
          this.pedidoExpandidoId.set(null);
          if (this.cuentaAbierta()) this.cerrarCuenta();
        });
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

  // ---------------------------------------------------------------------------
  // MODO FIESTA — métodos
  // ---------------------------------------------------------------------------
  /** El slide de la cerveza se identifica por su imagen, así sigue funcionando si se reordenan los banners. */
  esBannerFiesta(banner: { imagen: string }): boolean {
    return banner.imagen.includes('banner_cerveza');
  }

  alHacerClicBanner(banner: { imagen: string; categoria: string }): void {
    if (this.esBannerFiesta(banner)) {
      this.abrirModalFiesta();
    } else {
      this.seleccionarCategoria(banner.categoria);
      this.verProductos();
    }
  }

  abrirModalFiesta(): void {
    this.modalFiestaAbierto.set(true);
    this.pausarSlide();
    document.body.style.overflow = 'hidden';
  }

  cerrarModalFiesta(): void {
    this.modalFiestaAbierto.set(false);
    this.reanudarSlide();
    document.body.style.overflow = '';
  }

  @HostListener('document:keydown.escape')
  alPresionarEscape(): void {
    if (this.modalFiestaAbierto()) this.cerrarModalFiesta();
    if (this.cuentaAbierta()) this.cerrarCuenta();
  }

  cambiarModoCava(modo: ModoCava): void {
    this.modoCava.set(modo);
    if (modo === 'una') this.marcaSecundaria.set(null);
    // Al cambiar de 15 a 30 unidades por marca, descarta marcas que ya no alcanzan en stock
    const unidades = this.unidadesPorMarca();
    const a = this.productoPrincipal();
    if (a && this.stockDisponible(a) < unidades) this.marcaPrincipal.set(null);
    const b = this.productoSecundario();
    if (b && this.stockDisponible(b) < unidades) this.marcaSecundaria.set(null);
  }

  seleccionarMarcaFiesta(item: { producto: Producto; disponible: number; alcanza: boolean }): void {
    const id = item.producto.id;
    if (!item.alcanza) {
      this.toast.mostrar(
        item.disponible <= 0
          ? `${item.producto.nombre} está agotada.`
          : `Solo quedan ${item.disponible} de ${item.producto.nombre}; necesitas ${this.unidadesPorMarca()}.`,
        'warning'
      );
      return;
    }
    if (this.modoCava() === 'una') {
      this.marcaPrincipal.set(this.marcaPrincipal() === id ? null : id);
      return;
    }
    if (this.marcaPrincipal() === id) {            // quitar la primera: la segunda pasa a ser primera
      this.marcaPrincipal.set(this.marcaSecundaria());
      this.marcaSecundaria.set(null);
    } else if (this.marcaSecundaria() === id) {    // quitar la segunda
      this.marcaSecundaria.set(null);
    } else if (this.marcaPrincipal() === null) {
      this.marcaPrincipal.set(id);
    } else {
      this.marcaSecundaria.set(id);                // si ya había segunda, la reemplaza
    }
  }

  /** 0 = no elegida · 1 = marca principal · 2 = marca secundaria. */
  posicionMarca(id: number): 0 | 1 | 2 {
    if (this.marcaPrincipal() === id) return 1;
    if (this.modoCava() === 'surtida' && this.marcaSecundaria() === id) return 2;
    return 0;
  }

  agregarCavaAlCarrito(): void {
    if (!this.cavaLista()) return;
    const lineas = this.lineasCava();

    // Revalida contra el catálogo y el carrito actuales justo antes de insertar
    for (const l of lineas) {
      const disp = this.stockDisponible(l.producto);
      if (disp < l.cantidad) {
        this.toast.mostrar(`Solo quedan ${disp} de ${l.producto.nombre}. Ajusta tu cava.`, 'warning', 4000);
        return;
      }
    }

    this.carritoService.items.update((lista) => {
      let nueva = lista;
      for (const l of lineas) {
        const precio = Number(l.producto.precio_venta);
        const stock = Number(l.producto.stock) || 0;
        nueva = this.upsertItemCarrito(nueva, {
          producto_id: l.producto.id,
          nombre: l.producto.nombre,
          precio_venta: precio,
          stock,
          imagen_url: l.producto.imagen_url,
          cantidad: l.cantidad,
          subtotal: precio * l.cantidad,
        });
      }
      if (this.incluirHieloCava()) {
        nueva = this.upsertItemCarrito(nueva, this.itemExtra(MODO_FIESTA.idServicio, MODO_FIESTA.nombreServicio, MODO_FIESTA.precioServicioCavaHielo));
      }
      if (this.incluirEnvase()) {
        nueva = this.upsertItemCarrito(nueva, this.itemExtra(MODO_FIESTA.idDeposito, MODO_FIESTA.nombreDeposito, MODO_FIESTA.precioDepositoEnvase));
      }
      return nueva;
    });

    this.toast.mostrar(`¡Tu cava de ${MODO_FIESTA.totalBotellas} botellas fue agregada al carrito! 🍻`, 'success', 4000);

    // Reinicia el configurador para una próxima cava, cierra el modal y abre el carrito lateral
    this.marcaPrincipal.set(null);
    this.marcaSecundaria.set(null);
    this.incluirHieloCava.set(false);
    this.incluirEnvase.set(false);
    this.busquedaFiesta.set('');
    this.modoCava.set('una');
    this.cerrarModalFiesta();
    this.carritoService.abierto.set(true);
  }

  private itemExtra(id: number, nombre: string, precio: number): ItemCarrito {
    return {
      producto_id: id,
      nombre,
      precio_venta: precio,
      stock: 99,
      imagen_url: null,
      cantidad: 1,
      subtotal: precio,
      extra: true,
    };
  }

  /** Si el producto ya está en el carrito suma la cantidad (y actualiza precio/stock); si no, lo agrega. */
  private upsertItemCarrito(lista: ItemCarrito[], nuevo: ItemCarrito): ItemCarrito[] {
    const existe = lista.find((i) => i.producto_id === nuevo.producto_id);
    if (!existe) return [...lista, nuevo];
    return lista.map((i) => {
      if (i.producto_id !== nuevo.producto_id) return i;
      const cantidad = i.cantidad + nuevo.cantidad;
      return { ...i, stock: nuevo.stock, precio_venta: nuevo.precio_venta, cantidad, subtotal: nuevo.precio_venta * cantidad };
    });
  }

  /** Stock real del catálogo menos lo que el cliente ya tiene en el carrito de ese producto. */
  private stockDisponible(p: Producto): number {
    const enCarrito = this.carritoService.items().find((i) => i.producto_id === p.id)?.cantidad ?? 0;
    return Math.max(0, (Number(p.stock) || 0) - enCarrito);
  }

  private buscarProducto(id: number | null): Producto | null {
    return id === null ? null : this.todosLosProductos().find((p) => p.id === id) ?? null;
  }

  private normalizarTexto(s: string): string {
    return (s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }

  /**
   * Los servicios de la cava (hielo, depósito) no son productos del catálogo, así que no viajan en `items`
   * al backend; se anexan a las notas del pedido para que queden registrados y salgan en el WhatsApp.
   */
  private notasConExtras(): string {
    const base = this.notasPedido().trim();
    const extras = this.carritoService.items().filter((i) => i.extra);
    if (extras.length === 0) return base;
    const detalle = extras
      .map((e) => `${e.cantidad}x ${e.nombre} (${e.subtotal > 0 ? '$' + Math.round(e.subtotal).toLocaleString('es-CO') : 'sin costo'})`)
      .join('; ');
    const linea = `MODO FIESTA - Extras a cobrar aparte del subtotal de productos: ${detalle}.`;
    return base ? `${base}\n${linea}` : linea;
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

  /**
   * @param silencioso true = refresca datos sin mostrar el spinner ni desmontar el catálogo
   *                   (evita que la página se encoja y el scroll salte hacia el footer).
   */
  cargarProductos(silencioso = false): void {
    if (!silencioso) {
      this.cargando.set(true);
      this.error.set(null);
    }

    // Siempre se descarga el catálogo completo: la búsqueda y los filtros se hacen en el cliente
    this.productosService.obtenerProductos().subscribe({
      next: (data) => {
        this.todosLosProductos.set(data);
        this.cargando.set(false);
        this.carritoService.sincronizarConCatalogo(data);
      },
      error: (err) => {
        console.error('Error al cargar productos:', err);
        if (silencioso && this.todosLosProductos().length > 0) return; // conserva lo que ya se ve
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
    this.asegurarInicioCatalogo();
  }

  /**
   * Deja el encabezado del catálogo ("Catálogo Completo" / nombre de la categoría) justo debajo de la barra
   * fija de departamentos. Se llama al cambiar de categoría o de página. Una sola corrección de scroll,
   * sin animación, DESPUÉS de pintar (así no hay saltos aunque la nueva vista sea mucho más corta o larga).
   * Con `soloSiSeTapa` solo se mueve si el encabezado quedó oculto detrás de la barra.
   */
  private asegurarInicioCatalogo(soloSiSeTapa = true): void {
    afterNextRender(() => {
      const cabecera = document.getElementById('catalogo-cabecera');
      const barra = document.getElementById('catalogo');
      if (!cabecera || !barra) return;
      const altoBarra = barra.getBoundingClientRect().height;
      const top = cabecera.getBoundingClientRect().top;
      if (soloSiSeTapa && top >= altoBarra) return; // ya se ve completo: no mover nada
      const delta = top - altoBarra - 8;
      if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: 'instant' });
    }, { injector: this.injector });
  }

  @HostListener('window:resize')
  alRedimensionar(): void {
    // Solo si cambia el ancho (la barra del navegador móvil dispara resize al hacer scroll)
    if (window.innerWidth !== this.anchoViewport) {
      this.anchoViewport = window.innerWidth;
    }
  }


getIconoCategoria(cat: string): string {
    const c = (cat || '').toUpperCase();
    if (c.includes('ABARROTE')) return 'bi-basket2-fill';
    if (c.includes('PERSONAL')) return 'bi-person-heart';
    if (c.includes('ASEO')) return 'bi-droplet-fill';
    if (c.includes('BEBIDA')) return 'bi-cup-straw';
    if (c.includes('CERVEZA') || c.includes('LICOR')) return 'bi-cup-fill';
    if (c.includes('FARMACIA')) return 'bi-capsule';
    if (c.includes('SNACK') || c.includes('DULCE')) return 'bi-bag-heart-fill';
    if (c.includes('EMBUTIDO') || c.includes('CARNE')) return 'bi-egg-fried';
    if (c.includes('PANADERIA')) return 'bi-shop';
    if (c.includes('HOGAR') || c.includes('DESECHABLE')) return 'bi-house-fill';
    if (c.includes('MASCOTA')) return 'bi-heart-fill';
    if (c.includes('PAPELERIA')) return 'bi-pencil-fill';
    if (c.includes('VERDURA') || c.includes('FRUTA')) return 'bi-flower1';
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
    if (this.carritoTieneAlcohol() && !this.aceptaMayorEdad()) {
      this.errorCheckout.set('Debes confirmar que eres mayor de 18 años para pedir bebidas embriagantes.');
      return;
    }

    if (this.procesandoPedido()) return; // evita pedidos duplicados por doble clic
    this.errorCheckout.set(null);

    if (this.carritoService.items().length === 0) {
      this.errorCheckout.set('Tu carrito está vacío.');
      return;
    }
    const itemsReales = this.carritoService.items().filter((i) => !i.extra);
    if (itemsReales.length === 0) {
      this.errorCheckout.set('Agrega al menos un producto a tu pedido (los servicios de cava no se piden solos).');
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
        notas: this.notasConExtras(),
        items: itemsReales.map((item) => ({ id: item.producto_id, cantidad: item.cantidad })),
        ...(quiereCuenta ? { crear_cuenta: true, password: this.passwordCuenta() } : {}),
      })
      .subscribe({
        next: (resp) => {
          this.procesandoPedido.set(false);
          this.pedidoConfirmado.set(resp);
          this.carritoService.vaciarCarrito();
          this.notasPedido.set('');
          this.aceptaMayorEdad.set(false);
          this.crearCuenta.set(false);
          this.passwordCuenta.set('');

          if (resp.sesion) this.auth.guardarSesion(resp.sesion);
          if (resp.cuenta) this.toast.mostrar(resp.cuenta.mensaje, resp.cuenta.creada ? 'success' : 'warning', 5000);

          this.cargarProductos(true); // refresca el stock mostrado en el catálogo (sin parpadeo)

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
            this.cargarProductos(true); // el stock cambió: actualiza catálogo y ajusta el carrito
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
    if (pagina < 1 || pagina > this.totalPaginas() || pagina === this.paginaActual()) return;

    this.paginaActual.set(pagina);

    // Cada página nueva empieza en el encabezado del catálogo (bajo la barra fija de departamentos).
    // Ya no se "congela" la altura de la cuadrícula: la última página con pocos productos queda compacta
    // y el scroll no depende de la altura de la página anterior.
    this.asegurarInicioCatalogo(false);
  }
}
