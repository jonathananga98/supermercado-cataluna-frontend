import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_URL } from '../config';
import { Sesion } from './auth';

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

@Injectable({ providedIn: 'root' })
export class PedidosService {
  private http = inject(HttpClient);

  crear(payload: PedidoPayload): Observable<PedidoRespuesta> {
    return this.http.post<PedidoRespuesta>(`${API_URL}/pedidos/`, payload);
  }
}
