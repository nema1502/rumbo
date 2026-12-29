# Las escenas

Cada pantalla que ve la gente en Rumbo es una escena: el mundo del evento de borde a borde, con su luz, lo que pasa en el medio y un solo botón donde llega el pulgar. Acá están las piezas que comparten; cada parte de la app arma las suyas (`entry` es la entrada a un evento, `pass` la credencial, `cobros` el stand que cobra, `album` los eventos y la cuenta, `login` el ingreso, `lost` lo que no está).

## Las reglas

1. Un gesto por escena, con un botón de una a tres palabras. Lo demás va al deslizar (`SceneMore`) o detrás de un toque.
2. Hasta veinte palabras a la vista en un celular. Los datos (nombres, fechas, lugares, montos) llevan `data-dato` y no se cuentan.
3. Lo que se puede mostrar no se explica. Lo que cuesta creer va en un `Why`, cerrado.
4. Se mueve lo que pasó, y nada más. Los movimientos están en `motion.css`: son seis, y una escena nueva usa esos.
5. Con movimiento reducido se ve entera y quieta; con teclado y con lector de pantalla se hace lo mismo que con el dedo.
6. La página se dibuja mientras llega: lo que depende del alto del botón espera a que el botón esté (`scene.css`), y lo que se toca antes de que despierte no se pierde. Por eso un formulario usa `action`, y no `onSubmit`.
7. Se mira también en 390 por 664, que es lo que queda en un celular con las barras del navegador puestas, y con un nombre largo. Las palabras y el botón no se tapan, y la isla va en el lugar que queda. Si igual pasa por atrás de una línea, esa línea lleva `over-isle`, que le pone alrededor el color del cielo.

## Las piezas

| Pieza | Qué es |
|---|---|
| `Scene` | La pantalla entera: el cielo, la isla al pie y el botón. `tone` es la luz: `night`, `dawn` y `dusk` son siempre la misma, y `day` sigue al tema de la página. Si dibuja su propio cielo (`album`), `sky` es su color, para la barra del celular |
| `SceneBar` | Arriba: la marca, el nombre del evento y el menú (idioma, tema e ingreso). Reemplaza a la cabecera. El dibujo del botón es `MenuIcon`, el mismo en todas |
| `SceneMore` | La hoja que asoma al pie cuando hay algo más para mirar |
| `Dial` | El aro de la brújula. Adentro va el QR, o la aguja que busca. `lights` es el avance: una luz por paso, y con todas el aro se cierra. Con el QR la punta queda quieta arriba, como en la mira de la puerta, y gira el aro. Si el QR espera a que alguien lo lea (`seek`), la punta busca a esa persona |
| `Big` | El número gigante. Cuando cambia, ruedan solo las cifras que cambiaron. `Rolling` es eso mismo para un número que va en otro lado, como un precio |
| `BigName` | Un nombre, tan grande como entre. `big-name.ts` calcula el tamaño con lo que mide cada letra (`lib/em-width.ts`) |
| `Person` | Una persona de cuerpo entero. La semilla es su nombre: la misma da siempre la misma persona, en todas las pantallas. Con `code`, el personaje que armó (`person/character.ts`). En la credencial, en la cuenta y en el perfil va en grande, con otra figura: `person/Hero.tsx`, con su luz atrás (`pass/glow/GlowPerson.tsx`) |
| `Dice` | El dado: da otra persona. Gira cada vez que se lo toca |
| `Why` | El "?" redondo, para lo que hay que explicar |
| `camera.ts` | Pasar de una pantalla a otra: `travel` se acerca o se aleja, `wave` cambia la luz y con `jump`, además, la persona salta a su lugar nuevo. Lo que pasa una sola vez espera con `whenWatched` a que la pantalla esté a la vista |
| `hour.ts` | A qué parte del día corresponde cada hora. Es la única tabla: la usan las escenas, el cielo de cada isla y la credencial del final |

Lo que decide está separado de lo que dibuja, y se prueba sin navegador en `tests/escenas.test.mjs`.
