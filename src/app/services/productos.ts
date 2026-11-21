import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, map } from 'rxjs';

export interface Producto {
  id: number;
  codigo?: string;
  nombre: string;
  precio_venta: number;
  precio_mayoreo?: number;
  tipo_venta?: string;
  stock: number;
  categoria: number | null;
  categoria_nombre: string;
  imagen_url: string | null;
}

@Injectable({
  providedIn: 'root'
})
export class ProductosService {
  private http = inject(HttpClient);
  private apiUrl = 'http://127.0.0.1:8000/api';

  obtenerProductos(busqueda: string = '', categoriaId: number | null = null): Observable<Producto[]> {
    const params: string[] = [];
    if (busqueda.trim()) {
      params.push(`q=${encodeURIComponent(busqueda.trim())}`);
    }
    if (categoriaId !== null) {
      params.push(`categoria=${categoriaId}`);
    }

    const queryString = params.length > 0 ? `?${params.join('&')}` : '';
    const url = `${this.apiUrl}/productos/${queryString}`;

    return this.http.get<any>(url, { withCredentials: true }).pipe(
      map((res) => {
        if (Array.isArray(res)) return res;
        if (res && Array.isArray(res.resultados)) return res.resultados;
        if (res && Array.isArray(res.results)) return res.results;
        return [];
      })
    );
  }
}