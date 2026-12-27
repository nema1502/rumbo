# La marca de Rumbo

Cómo se ve y cómo habla Rumbo. Vale para la página, la app, las credenciales y todo lo que se imprime.

## La idea en una línea

Rumbo es la dirección: hacia dónde va la gente esta noche, y hacia dónde va la plata del evento. La marca es una brújula con la aguja apuntando a un rumbo, no al norte. Es calma, ordenada y confiable, como tiene que verse algo que cobra entradas y controla una fila.

## El nombre

"Rumbo" tiene dos sílabas, se pronuncia igual en castellano y en inglés y no hace falta traducirlo. Se escribe siempre con mayúscula inicial y nunca en mayúsculas sostenidas. El dominio corto del proyecto es `rum.bo`.

## El logo

Una brújula: un anillo, una aguja con la punta naranja girada 35 grados y un eje hueco en el centro. En el ícono de la aplicación va sobre un cuadrado redondeado de tinta (`site/assets/mark.svg`); junto al nombre va sin fondo, en el color del texto, con la punta siempre naranja (`site/assets/logo.svg`). El nombre, al lado del símbolo, en la tipografía de los títulos con peso 800.

No se estira, no se gira a otro ángulo, no cambia el naranja de la punta y no se le agregan sombras.

La punta usa `--marca-punta` (#E8541E) incluso de noche. El anillo de 4 unidades en 64 y el eje hueco separan las dos mitades a 32 px. `app/src/components/Marca.tsx` dibuja el símbolo y deja el nombre como texto; el ícono reducido de `app/src/app/icon.svg` coincide con `site/assets/mark.svg`.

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

- Escáner: es siempre de noche (`puerta-noche` #0B1422), y el veredicto ocupa la pantalla con un color, una palabra y el nombre tan grande como entre. No se anima nada, ni se atenúan el nombre y las aclaraciones. En ambos temas, **entró** es `puerta-papel` #F7F2E8 sobre `puerta-listo` #065549 (7,83); **ya entró**, `puerta-tinta` #0F1C2E sobre `puerta-repetido` #F5C451 (10,52), y **no corresponde**, papel sobre `puerta-no` #981812 (7,61). El botón lleno invierte el par. Equipo: tinta sobre naranja fijo (4,66).
- Proyección: `.vivo` siempre toma la paleta noche. El premio usa amarillo sobre amarillo suave (7,12). Las cifras son tabulares.
- Barras del panel sobre `linea` (mínimo 3:1, día/noche): `acento-texto` 4,77/4,66, `verde` 5,03/5,45 y `amarillo-barra` (#926400/#F5C451) 3,94/6,17.
- Informe impreso: blanco y escala de grises, aun desde noche; tinta negra (21), secundaria #222222 (15,91) y ayuda #444444 (9,74). El panel conserva el pie del informe y quita navegación y botones. El QR y los logos de aliados siempre se apoyan en blanco, incluso en pantalla.

## Componentes

En `app/src/components/ui.tsx`, `Boton` y `BotonEnlace` comparten alto mínimo de 52 px (60 grande). El secundario usa tarjeta y borde de control. El foco común mide 3 px con 2 px de separación. `Tarjeta` usa radio de 20 px y sombra solo al elevarse. `Campo` usa el mismo alto mínimo, etiqueta visible y ayuda; el error del input se anuncia y se escribe debajo. `Aviso` distingue nota, listo y alerta con punto y texto; el último se anuncia. Campos y avisos usan radio de 14 px.

## Tipografía

- **Títulos:** Bricolage Grotesque, pesos 700 y 800, con el interletrado un poco cerrado (-0,02 em). En la app, interlineado 1,12; título de 2 a 3 rem y sección de 1,5 a 2,1 rem.
- **Texto:** Inter, pesos 400, 500 y 600; 700 para destacar estados en la app. Cuerpo de 17 px en escritorio y 16 px en celular, interlineado 1,55.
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
