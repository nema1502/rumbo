// La isla dibujada: la misma del motor, en un SVG de pocos KB y sin JavaScript. Es lo que se ve al instante mientras el
// motor carga, lo que queda si el equipo no tiene placa de video, la miniatura de cada tipo de evento, la tapa de cada
// evento y el fondo del camino de quien asiste.
//
// Para la imagen que sale al compartir un enlace va flat/island-picture.tsx: ahí no hay hoja de estilos.
import "./world.css";

export { FlatMap, FlatSky, type FlatMapProps } from "./flat/Island.tsx";
