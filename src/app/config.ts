/** Configuración central de la tienda. */
const host = typeof window !== 'undefined' ? window.location.hostname : '';
const esLocal = host === 'localhost' || host === '127.0.0.1' || host.startsWith('192.168.');

/** En local apunta a Django :8000; en producción usa la URL HTTPS real del backend */
export const BACKEND_URL = esLocal
  ? `http://${host || '127.0.0.1'}:8000`
  : 'https://api.supermercadocataluna.com'; // <-- Cambia esto por la URL real de tu backend cuando lo subas

export const API_URL = `${BACKEND_URL}/api`;

export const TIENDA = {
  nombre: 'Supermercado Cataluña',
  ciudad: 'Yopal, Casanare',
  whatsapp: '573202656464',            // formato internacional, sin "+"
  whatsappVisible: '+57 320 265 6464',
  zonaHoraria: 'America/Bogota',
  apertura: { h: 7, m: 0 },            // 7:00 a.m.
  cierre: { h: 21, m: 0 },             // 9:00 p.m.
  horarioTexto: 'Lunes a domingo: 7:00 a.m. – 9:00 p.m.',
  // Meta de domicilio: al llegar a este subtotal se descuenta del envío
  metaDescuento: 100000,
  valorDescuento: 1500,
};

export function urlWhatsapp(texto: string): string {
  return `https://wa.me/${TIENDA.whatsapp}?text=${encodeURIComponent(texto)}`;
}