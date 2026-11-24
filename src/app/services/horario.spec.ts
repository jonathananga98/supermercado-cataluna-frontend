import { minutosDelDiaEn } from './horario';

describe('horario de la tienda (America/Bogota)', () => {
  // Bogotá = UTC-5 todo el año
  it('convierte UTC a hora de Colombia', () => {
    expect(minutosDelDiaEn('America/Bogota', new Date('2026-11-24T12:00:00Z'))).toBe(7 * 60);        // 7:00 a.m.
    expect(minutosDelDiaEn('America/Bogota', new Date('2026-11-25T02:00:00Z'))).toBe(21 * 60);       // 9:00 p.m.
    expect(minutosDelDiaEn('America/Bogota', new Date('2026-11-24T05:00:00Z'))).toBe(0);             // medianoche
  });
});
