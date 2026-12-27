// El enlace de Next, para las pruebas que dibujan una pantalla: en la página es un enlace común.
import { createElement } from "react";

export default ({ prefetch, ...props }) => createElement("a", props);
