// Escenarios: un HDRI de Poly Haven (CC0) proyectado sobre el piso (la máquina queda "dentro" de
// la foto) y que además ilumina y se refleja en los metales. Las máquinas van sobre una tarima.
//   altura: altura de la cámara con que se tomó la foto, en metros de la escena. Más alto = el
//           lugar se ve más grande alrededor de las máquinas.
//   radio:  tamaño de la cúpula donde se proyecta.
//   giro:   grados para orientar la foto (qué parte queda detrás de las máquinas).
//   luz:    intensidad del HDRI como luz ambiente; fondo: brillo de la foto visible.
//   focos:  intensidad de los focos propios del escenario (1 = la del teatro).
//   tarima: 'madera', 'metal' o null.
//   nieve:  escenario de invierno: con la nieve en "Automática", nieva.
// Sin hdri es el teatro oscuro de siempre, con el fondo que se elija en Configuración.
export const ESCENARIOS = [
  { id: 'teatro', nombre: 'Teatro oscuro (fondo configurable)' },
  { id: 'plaza', nombre: 'Plaza nevada de noche', hdri: 'blaubeuren_church_square', altura: 12, radio: 110, giro: 90, luz: 0.4, fondo: 0.3, focos: 0.8, tarima: 'madera', nieve: true },
  { id: 'via_lactea', nombre: 'Noche con la Vía Láctea', hdri: 'rogland_clear_night', altura: 12, radio: 120, giro: 90, luz: 1.5, fondo: 1, focos: 1, tarima: 'madera' },
  { id: 'sala', nombre: 'Sala de música', hdri: 'music_hall_02', altura: 8, radio: 70, giro: 180, luz: 0.4, fondo: 0.35, focos: 0.7, tarima: 'madera' },
  { id: 'taller', nombre: 'Taller de aviones', hdri: 'aircraft_workshop_01', altura: 9, radio: 80, giro: 90, luz: 0.3, fondo: 0.22, focos: 0.6, tarima: 'madera' },
  { id: 'circo', nombre: 'Arena de circo', hdri: 'circus_arena', altura: 8, radio: 80, giro: 180, luz: 0.4, fondo: 0.4, focos: 0.7, tarima: 'madera' },
  { id: 'bosque', nombre: 'Bosque nevado', hdri: 'snowy_forest_path_01', altura: 10, radio: 110, giro: 90, luz: 0.35, fondo: 0.3, focos: 0.5, tarima: 'madera', nieve: true },
  { id: 'palacio', nombre: 'Palacio iluminado de noche', hdri: 'winter_evening', altura: 10, radio: 110, giro: 270, luz: 0.4, fondo: 0.3, focos: 0.8, tarima: 'madera', nieve: true },
];
export const escenario = (id) => ESCENARIOS.find((e) => e.id === id) || ESCENARIOS[0];
