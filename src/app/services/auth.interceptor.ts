import { HttpInterceptorFn } from '@angular/common/http';
import { API_URL } from '../config';
import { CLAVE_SESION } from './auth';

/**
 * Agrega "Authorization: Token ..." a las llamadas a nuestra API cuando hay sesión.
 * Lee localStorage directamente (en vez de inyectar AuthService) para evitar dependencias circulares.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith(API_URL) || req.headers.has('Authorization')) {
    return next(req);
  }
  try {
    const raw = localStorage.getItem(CLAVE_SESION);
    const token = raw ? JSON.parse(raw)?.token : null;
    if (token) {
      return next(req.clone({ setHeaders: { Authorization: `Token ${token}` } }));
    }
  } catch {
    /* sin token legible: sigue como invitado */
  }
  return next(req);
};
