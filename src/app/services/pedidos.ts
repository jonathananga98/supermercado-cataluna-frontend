import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { Observable, throwError } from 'rxjs';
import { API_URL } from '../config';
import { AuthService, Sesion } from './auth';

export interface PedidoPayload {
  nombre: string;
  telefono: string;
  tipo_entrega: 'domicilio' | 'recoger';
  zona_id: number | null;
  direccion: string;
  metodo_pago: string;
  notas: string;
  items: { id: number; cantidad: number }[];
  crear_cuenta?: boolean;
  password?: string;
}

export interface PedidoRespuesta {
  pedido_id: number;
  codigo: string; // Ej: CAT-00012 (el mismo que ve el admin y el mensaje de WhatsApp)
  subtotal: number;
  costo_envio: number;
  total: number;
  estado: string;
  mensaje_whatsapp: string;
  url_whatsapp: string;
  cuenta?: { creada: boolean; mensaje: string };
  sesion?: Sesion;
}

/** Línea de un pedido del historial (GET /api/mis-pedidos/). */
export interface DetallePedidoCuenta {
  producto_id: number | null;      // null si el producto ya no existe en el catálogo
  nombre_producto: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  stock_actual: number | null;     // null si el producto ya no existe
  imagen_url: string | null;       // URL absoluta (o null si no tiene imagen)
}

/** Pedido del historial del cliente con sesión. */
export interface PedidoCuenta {
  pedido_id: number;
  codigo: string;                  // Ej: CAT-00012
  fecha_creacion: string;          // ISO 8601
  estado: string;                  // PENDIENTE | ENTREGADO | CANCELADO
  estado_display?: string;
  tipo_entrega: string;            // 'domicilio' | 'recoger'
  metodo_pago?: string;
  subtotal: number;
  costo_envio: number;
  total: number;
  detalles: DetallePedidoCuenta[];
}

@Injectable({ providedIn: 'root' })
export class PedidosService {
  private http = inject(HttpClient);
  private auth = inject(AuthService);

  crear(payload: PedidoPayload): Observable<PedidoRespuesta> {
    return this.http.post<PedidoRespuesta>(`${API_URL}/pedidos/`, payload);
  }

  /** Historial del cliente con sesión (más reciente primero). Envía explícitamente `Authorization: Token <token>`. */
  misPedidos(): Observable<PedidoCuenta[]> {
    const token = this.auth.sesion()?.token;
    if (!token) {
      return throwError(() => new HttpErrorResponse({ status: 401, statusText: 'Sin sesión iniciada' }));
    }
    return this.http.get<PedidoCuenta[]>(`${API_URL}/mis-pedidos/`, {
      headers: new HttpHeaders({ Authorization: `Token ${token}` }),
    });
  }
}
