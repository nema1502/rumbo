# La marca de Rumbo

Cómo se ve y cómo habla Rumbo. Vale para la página, la app, las credenciales y todo lo que se imprime.

## La idea en una línea

La aguja sos vos y el aro es el evento: cada uno al que fuiste te deja el suyo. Rumbo es la dirección, hacia dónde va la gente esta noche y hacia dónde va la plata del evento, y por eso la aguja apunta a un rumbo y no al norte. Es calma, ordenada y confiable, como tiene que verse algo que cobra entradas y controla una fila.

## El nombre

"Rumbo" tiene dos sílabas, se pronuncia igual en castellano y en inglés y no hace falta traducirlo. Se escribe siempre con mayúscula inicial y nunca en mayúsculas sostenidas. El dominio corto del proyecto es `rum.bo`.

## El logo

Se llama Aro: el aro del evento, acostado, y la aguja que lo atraviesa. El aro y la cola de la aguja llevan la tinta del texto de al lado. La punta es siempre del mismo naranja (`--marca-punta`, #E8541E), también de noche, y apunta 35 grados a la derecha. Entre la aguja y el aro hay un hueco de verdad, que deja ver lo que haya detrás.

![El logo con el nombre, de día y de noche. Abajo, con una sola tinta sobre blanco, negro y amarillo, y a 48, 32, 24 y 16 píxeles: en los dos más chicos el aro se ve de frente](marca/versiones.svg)

| Dónde | Cuál va | Para bajar |
|---|---|---|
| Junto al nombre | Aro, y "Rumbo" en la tipografía de los títulos con peso 800. El dibujo mide poco más de dos R de alto y va casi pegado, porque ya trae su aire | [día](marca/aro-con-nombre.svg), [noche](marca/aro-con-nombre-noche.svg) |
| Solo | Aro | [día](marca/aro.svg), [noche](marca/aro-noche.svg) |
| En pantalla, a 24 píxeles o menos, como en una lista | Firme, que es el mismo aro visto de frente. Acostado, a ese tamaño, se empasta | [día](marca/firme.svg), [noche](marca/firme-noche.svg) |
| En la pestaña del navegador | Firme claro sobre el cuadro de tinta, al 95 %. Suelto se perdería: la barra puede ser oscura aunque el tema sea claro | [Ícono](../app/src/app/icon.svg) |
| Con un solo color: un sello, un grabado, o sobre el color de un evento | El de una tinta, con la aguja en una sola pieza | [Aro](marca/aro-una-tinta.svg), [Firme](marca/firme-una-tinta.svg) |
| En el celular, con la app instalada | Aro claro sobre un cuadro de tinta. Android recorta el ícono con la forma que quiere, así que hay uno más chico, que entra en el círculo que promete no tocar | [Ícono](../app/public/scan/icono.svg), [el que recorta Android](../app/public/instalar/icono-lleno-512.png) |

- La palabra va centrada con el aro y no con la aguja, que asoma más por arriba: su línea de base está a 47,7 de 64 contando desde el borde de arriba del dibujo, y del aro a la R hay 11,7 de 64.
- La punta naranja va solo sobre papel, blanco, tinta o noche. Sobre el color de un evento, cualquiera sea, el logo lleva una sola tinta: la misma del texto que va ahí.
- En papel va Aro desde 6 milímetros de alto, porque una impresora tiene muchos más puntos que una pantalla. Más chico, Firme.

### El aire

Alrededor del logo queda libre, por los cuatro lados, el ancho de la aguja.

![El logo con el nombre, y alrededor un margen que mide lo mismo que el ancho de la aguja](marca/aire.svg)

### Lo que no se hace

No se estira. No se gira: la aguja va siempre a 35 grados. No cambia el naranja de la punta. No lleva sombra. No se cierra el aire entre la aguja y el aro. Y el aro acostado no baja de 24 píxeles.

![Seis usos equivocados, en ese orden](marca/asi-no.svg)

### En movimiento

Mientras algo se está anotando, la aguja se mueve; cuando quedó, se planta. Es lo que se ve en los segundos que tarda la red. En una escena va en grande: la aguja busca adentro del aro (`Dial`, en `app/src/components/scene/`). Donde no hay una escena, baila el logo.

![La marca gira inclinada, como un trompo, y se detiene en la posición del logo](marca/baila.svg)

- Se mueve solo si se está esperando algo de verdad. Si ya quedó, está quieta.
- Al lado siempre dice qué se espera y por qué: quien usa un lector de pantalla no la ve bailar. `Waiting`, en `app/src/components/marca/`, no se puede usar sin ese texto.
- Quien pidió menos movimiento en su teléfono la ve quieta y entera.
- En la puerta no baila: el verde tiene que estar entero en el primer instante. La aguja busca solo mientras el puesto se abre, y en el evento de muestra frena arriba y es la punta de la mira.

### Un aro por evento

Con un solo aro, es el logo. La aguja puede llevar más: uno por cada evento al que fuiste, con el color que le puso quien lo organiza, y el más nuevo arriba, cerca de la punta. Un aro se consigue de una sola manera, que es yendo. Es la idea de la que sale la marca, y la app todavía no los junta.

![La misma aguja con un aro, con tres, con cinco y con ocho, cada uno de un color](marca/un-aro-por-evento.svg)

### De dónde sale cada archivo

El dibujo está en un solo lugar, `app/src/components/marca/aro.ts`, y no son trazos copiados: se calculan. Por eso el logo quieto y el que baila son el mismo. La app lo usa con `LogoRumbo`, que elige Aro o Firme según el tamaño y toma los colores del tema. Donde no está nuestra letra, como en la imagen que sale al compartir un evento o en la credencial que alguien imprime, va el logo con el nombre ya dibujado, que está al lado, en `wordmark.ts`.

Lo que no lo puede importar (la pestaña, los íconos de la app instalada, el HTML de la landing, los documentos en LaTeX y las imágenes de esta guía) lo escribe un guion. Desde `app`:

```bash
node scripts/iconos.mjs            # escribe lo que no está al día
node scripts/iconos.mjs --check    # solo lo lista
```

El mismo guion les pone `?v=aro` a las direcciones de esos archivos en la landing, porque el navegador los guarda un día: si cambia el logo, se cambia esa palabra. Lo único que no dibuja es `site/assets/og.png`, que es una foto de `site/og.html` de 1200 por 630.

`tests/logo.test.mjs` falla si alguno quedó viejo o si la marca anterior vuelve a aparecer en cualquier lado.

## La paleta de la app

La fuente es `app/src/app/globals.css`. Usá `var(--nombre)` en cada pantalla. El tema sigue al sistema salvo elección manual. Los fondos son sólidos: el contraste de una etiqueta no depende de dónde se apoye. Se reservan transparencias para sombras y velos.

Contraste WCAG en sRGB: (luminancia más alta + 0,05) / (más baja + 0,05), redondeado acá a dos decimales. Desde `app`, `node --test tests/marca.test.mjs` comprueba sin redondear los mínimos de 4,5:1 para texto y 3:1 para bordes de control y foco. La línea de separación es decorativa, no identifica campos.

| Superficie | Día | Noche |
|---|---|---|
| `papel` | #F7F2E8 | #0B1626 |
| `tarjeta` | #FFFFFF | #13223A |
| `linea` | #DCE1E6 | #33435A |

| Uso | Día | Sobre papel / tarjeta | Noche | Sobre papel / tarjeta |
|---|---|---|---|---|
| `tinta` | #0F1C2E | 15,35 / 17,13 | #F4EFE6 | 15,85 / 13,92 |
| `tinta-2` | #35455A | 8,75 / 9,77 | #C9C2B5 | 10,26 / 9,01 |
| `apagado` | #505E71 | 5,92 / 6,60 | #ACB8C9 | 9,04 / 7,93 |
| `acento-texto` | #AC390B | 5,63 / 6,28 | #FF9567 | 8,42 / 7,40 |
| `verde` | #086958 | 5,93 / 6,62 | #48D4B9 | 9,85 / 8,65 |
| `alerta` | #A51D17 | 6,75 / 7,53 | #FF9A8C | 8,86 / 7,78 |
| `control` | #69788B | 4,04 / 4,51 | #8496AF | 6,02 / 5,28 |
| `foco` | #A23609 | 6,13 / 6,85 | #FFAB83 | 9,86 / 8,66 |

### Texto sobre color

`--sobre-color` es tinta fija #0F1C2E, no el texto claro nocturno. El verde de la interfaz es texto o punto, no fondo para texto corriente. Los estados siempre llevan palabra y color.

| Texto / fondo | Día (y su contraste) | Noche (y su contraste) |
|---|---|---|
| `sobre-color` / `acento` | #E8541E de fondo (4,66) | #FF7A45 de fondo (6,63) |
| `sobre-color` / `acento-hover` | #F36B34 de fondo (5,68) | #FF9265 de fondo (7,79) |
| `sobre-color` / `amarillo` | #F5C451 de fondo (10,52) | Igual |
| Pendiente: `acento-chip` / `acento-suave` | #923009 / #FFE5D7 (6,58) | #FFAB83 / #492C29 (6,81) |
| Listo o canjeado: `verde-chip` / `verde-suave` | #075C50 / #D8F2E9 (6,70) | #68E3C8 / #103B3C (7,83) |
| Ganado: `tinta` / `amarillo-suave` | #FFEDBD de fondo (14,77) | #44371F de fondo (10,12) |
| Error: `alerta` / `alerta-suave` | #FFE5E1 de fondo (6,29) | #48232E de fondo (6,59) |
| Neutro o deshabilitado: `tinta-2` / `linea` | 7,42 | 5,67 |

### El color de cada evento

Cada evento es una isla adentro de la brújula, y quien organiza le elige el color: techos, toldos y bandera. Son seis, y en `app/src/world/flat/palette.ts` están con su sombra, su luz y el fondo de la tapa. La punta de la aguja sigue siempre naranja. Ese color es adorno: qué es cada lugar lo dicen su dibujo y su nombre.

| Color | Día | Noche |
|---|---|---|
| Naranja | #E8541E | #D6521F |
| Verde | #12806C | #11786A |
| Azul | #2D6CD2 | #2F69C4 |
| Violeta | #7750D0 | #7450C4 |
| Rosado | #D9467F | #CB4479 |
| Amarillo | #F5C451 | #EAB63F |

### Puerta, proyección y papel

- Escáner: es siempre de noche (`puerta-noche` #0B1422), y el veredicto ocupa la pantalla con un color, una palabra y el nombre tan grande como entre. No se anima nada, ni se atenúan el nombre y las aclaraciones. En ambos temas, **entró** es `puerta-tinta` #0F1C2E sobre `puerta-listo` #45E8B4 (10,98); **ya entró**, tinta sobre `puerta-repetido` #F5C451 (10,52), y **no corresponde**, `puerta-papel` #F7F2E8 sobre `puerta-no` #981812 (7,61). El botón lleno invierte el par. Equipo: tinta sobre naranja fijo (4,66). Quien espera en el fondo de la fila tiene que ver sobre todo el verde: contra la noche del escáner contrasta 11,83, el amarillo 11,34 y el rojo 2,18. Tira a turquesa para que quien no distingue el verde del rojo lo separe del amarillo, y aun así lo dicen siempre la palabra y el dibujo.
- Proyección: `.vivo` siempre toma la paleta noche. El premio usa amarillo sobre amarillo suave (7,12). Las cifras son tabulares.
- Barras del panel sobre `linea` (mínimo 3:1, día/noche): `acento-texto` 4,77/4,66, `verde` 5,03/5,45 y `amarillo-barra` (#926400/#F5C451) 3,94/6,17.
- Informe impreso: blanco y escala de grises, aun desde noche; tinta negra (21), secundaria #222222 (15,91) y ayuda #444444 (9,74). El panel conserva el pie del informe y quita navegación y botones. El QR y los logos de aliados siempre se apoyan en blanco, incluso en pantalla.

## Componentes

En `app/src/components/ui.tsx`, `Boton` y `BotonEnlace` comparten alto mínimo de 52 px (60 grande). El secundario usa tarjeta y borde de control. El foco común mide 3 px con 2 px de separación. `Tarjeta` usa radio de 20 px y sombra solo al elevarse. `Campo` usa el mismo alto mínimo, etiqueta visible y ayuda; el error del input se anuncia y se escribe debajo. `Aviso` distingue nota, listo y alerta con punto y texto; el último se anuncia. Campos y avisos usan radio de 14 px.

## Tipografía

- **Títulos:** Bricolage Grotesque, pesos 700 y 800, con el interletrado un poco cerrado (-0,02 em). En la app, interlineado 1,12; título de 2 a 3 rem y sección de 1,5 a 2,1 rem.
- **Texto:** Inter, pesos 400, 500 y 600; 700 para destacar estados en la app. Cuerpo de 17 px en escritorio y 16 px en celular, interlineado 1,55.
- Las dos las sirve Rumbo, con su licencia al lado (`app/public/letras/`): ninguna pantalla le pide nada a otro servidor para dibujarse.
- Si las fuentes no cargan, el sistema las reemplaza por su sans serif y la página se sigue leyendo igual.
- En las credenciales impresas, el nombre de la persona se lee a dos metros, y el QR tiene margen blanco de al menos dos módulos alrededor.

## El estilo

- Bordes redondeados grandes (20 a 28 px), sombras suaves y una sola línea de separación fina.
- Una acción principal por bloque, a la vista sin hacer scroll, en escritorio y en celular.
- Los íconos son de línea, simples, en el color del acento sobre su versión suave.
- Nada de tecnicismos a la vista: ni hashes, ni firmas, ni direcciones, ni nombres de redes. Lo técnico va plegado o en "cómo funciona".

## Cómo se escribe

- En castellano con voseo, como se habla: "cobrá", "escaneá", "tu evento".
- Frases cortas y humanas. Sin punto medio. Sin mayúsculas para gritar.
- Las palabras del producto: credencial, canje, vale, pase, quien organiza, quien asiste, quien auspicia, voluntario. En inglés: pass, redeem, voucher, organizer, attendee, sponsor, volunteer.
- Nunca "NFT", "token" ni "wallet" en lo que ve la gente. Se dice "cuenta".
- Todo texto visible existe en castellano y en inglés en el mismo cambio.
- Rumbo no es el único ni el primero en nada: se cuenta lo que hace, no lo que los demás no hacen.
