import { Injectable, computed, signal } from '@angular/core';
import { TIENDA } from '../config';

function formatoHora(h: number, m: number): string {
  const sufijo = h >= 12 ? 'p.m.' : 'a.m.';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${sufijo}`;
}

/** Minutos transcurridos del día en la zona horaria de la tienda (America/Bogota). */
export function minutosDelDiaEn(zona: string, fecha: Date): number {
  const partes = new Intl.DateTimeFormat('en-GB', {
    timeZone: zona,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(fecha);
  const h = Number(partes.find((p) => p.type === 'hour')?.value ?? 0);
  const m = Number(partes.find((p) => p.type === 'minute')?.value ?? 0);
  return h * 60 + m;
}

@Injectable({ providedIn: 'root' })
export class HorarioService {
  private ahora = signal<number>(Date.now());

  private apertura = TIENDA.apertura.h * 60 + TIENDA.apertura.m;
  private cierre = TIENDA.cierre.h * 60 + TIENDA.cierre.m;

  constructor() {
    // Se refresca cada 30 s para que el badge cambie solo al abrir / cerrar
    setInterval(() => this.ahora.set(Date.now()), 30_000);
  }

  private minutos = computed(() => minutosDelDiaEn(TIENDA.zonaHoraria, new Date(this.ahora())));

  abierto = computed(() => this.minutos() >= this.apertura && this.minutos() < this.cierre);

  texto = computed(() => {
    const cierra = formatoHora(TIENDA.cierre.h, TIENDA.cierre.m);
    const abre = formatoHora(TIENDA.apertura.h, TIENDA.apertura.m);
    if (this.abierto()) return `Abierto ahora • Cerramos a las ${cierra}`;
    // Antes de abrir (madrugada) abrimos "hoy"; después del cierre, "mañana"
    const cuando = this.minutos() < this.apertura ? 'hoy' : 'mañana';
    return `Cerrado • Abrimos ${cuando} a las ${abre}`;
  });
}
