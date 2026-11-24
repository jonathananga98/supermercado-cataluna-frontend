import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ProductosService } from './productos';

describe('ProductosService', () => {
  it('desempaqueta la lista de "resultados" de la API', () => {
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    const service = TestBed.inject(ProductosService);
    const http = TestBed.inject(HttpTestingController);

    let recibido: any[] = [];
    service.obtenerProductos().subscribe((p) => (recibido = p));
    http.expectOne((r) => r.url.endsWith('/api/productos/')).flush({ total: 1, resultados: [{ id: 1 }] });

    expect(recibido.length).toBe(1);
  });
});
