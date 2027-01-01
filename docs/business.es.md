# Modelo de negocio

[In English](business.md)

**Quien vende paga 2,5% de cada venta hecha con Rumbo. Si no hay venta, no hay comisión. Organizar un evento e ir a uno es gratis.**

Nadie pagó todavía por Rumbo, ningún evento real corrió en él, y su plata es de prueba. El 2,5% es un precio a probar.

## La regla

En un collar de 5 dólares, quien compra paga 5,00, a la tienda le llegan 4,875 y a Rumbo 0,125. La división va en la misma transacción que el pago, y la tienda la tiene que ver antes de cobrar. Sin paquetes y sin cuota por mes.

| Quien vende paga 2,5% | Gratis |
|---|---|
| Lo que un stand o una tiendita vende en USDC con Rumbo | Crear el evento, inscribirse, la puerta, los canjes, la votación y la insignia |
| Una entrada paga, un taller o una polera. Si vende quien organiza, en esa venta es quien vende | La plata de quien auspicia: Rumbo no se queda con nada |
| | Lo que la tienda cobra con el QR de su propio banco |

## El mundo de Rumbo, y el descuento

Hoy cada evento es una isla en 3D, con sus stands. Queremos que esa isla siga abierta unos días después del evento, con sus tienditas: una vende collares, otra peluches. Tocás una tienda y sale una página simple, con foto, precio y un botón para comprar. La misma página se abre desde un enlace, así nadie tiene que recorrer un mundo para comprar. Cuando varias islas tengan ventas reales, se juntan en un mapa.

**Estuviste, pagás menos.** Quien entró por la puerta tiene, por ejemplo, 10% de descuento, una vez por tienda, por 14 días, si paga con Rumbo. El descuento lo pone y lo paga la tienda, o quien auspicia. Nuestro 2,5% no alcanza para pagarlo. En ese collar, quien compra paga 4,50, a Rumbo le llegan 0,1125 y a la tienda 4,3875. A la tienda le conviene solo si gana una clienta nueva, o una que vuelve.

Nada de esto está hecho todavía, salvo la isla y sus stands.

## Qué aprendimos de otras empresas

| Quién | Qué pasó | Qué tomamos |
|---|---|---|
| pretix y Luma | Cobran [2,5%](https://pretix.eu/about/en/pricing) y, en el plan gratis, [5%](https://luma.com/pricing) de las entradas pagas | Una comisión chica por venta es normal |
| Gumroad | [10% más 50 centavos, o 30% si trajo a quien compra](https://gumroad.com/pricing) | Traer a quien compra vale más que cobrar |
| Eventbrite | Le cobró a quien organiza en 2023. Un año después, sus [entradas pagas habían bajado 14%](https://www.sec.gov/Archives/edgar/data/1475115/000147511524000196/shareholderletterq32024f.htm), y la empresa dijo que esos cobros eran parte del motivo | No cobrar por organizar |
| Vket, en Tokio | En diciembre de 2026, la pulsera de su evento daba [descuentos o una bebida gratis en locales cercanos](https://virtual-market.prezly.com/vketreal-2026-winter-brings-the-virtual-world-to-shinjuku-on-december-19-20-xr-booths-a-humanoid-robot-fashion-show-and-a-town-wide-collab-with-18-venues) | El descuento no es una idea nueva |
| Ferias de artesanía por internet | En una encuesta de 2021, [el 54% de quienes venden cosas hechas a mano dijo que sus ventas fueron malas](https://sunshineartist.com/articles/2021/3/survey-says-virtual-shows-don-t-replace-live-events) | Primero se vende en persona. La página es para la segunda compra |

## Bolivia primero, y después cualquier lugar

En Bolivia, pagar con el QR del banco es [gratis hasta Bs 69.600](https://www.bcb.gob.bo/webdocs/01_resoluciones/RD%20019%202025.pdf). Para un vecino con bolivianos, esa es la mejor forma de pagar, y no la tocamos. Rumbo es para la otra venta: alguien que no tiene banco boliviano, o alguien que ganó USDC en el evento y lo gasta ahí mismo.

El mismo hueco existe en otros lados: en Latinoamérica, Stripe abre cuentas [solo en Brasil y México](https://stripe.com/global). Billeteras como Meru y Wallbit guardan y mueven los dólares de la gente. Rumbo no quiere hacer ese trabajo, y no tiene ningún acuerdo con ellas.

## La cuenta

Son ejemplos, no pronósticos:

| Rumbo gana en un mes | Ventas que hacen falta |
|---|---|
| 45 dólares, lo que estimamos para servidores pagos | 1.800 dólares: 360 ventas de 5 |
| 2.000 dólares | 80.000 dólares: 16.000 ventas de 5, o 27 ferias con 30 stands que vendan 100 cada uno |

Dos tiendas son una prueba, no un negocio.

## Qué existe hoy

| Pieza | Hoy |
|---|---|
| 2,5% en la entrada paga | El contrato lo separa, con plata de prueba. La app todavía no lo muestra |
| Stands con su propio QR | Cobran USDC de prueba, al 0%. Nuestro servidor guarda sus cuentas, y todavía no pueden retirar |
| Un canje por persona, y quién entró | Funciona en la red de prueba |
| La comisión en los stands, el descuento y las tiendas abiertas después del evento | No está hecho |
| Plata de verdad | Todavía no. Faltan la red principal, una auditoría y que cada tienda sea dueña de su cuenta |

## Las preguntas difíciles

**¿Por qué una tienda no usaría el QR de su banco?** Que lo use, cuando le sirve. Rumbo es para las ventas que ese QR no le traería. Si no traemos a nadie, la tienda nos va a saltear.

**¿Quién tiene USDC para comprar un collar?** No lo sabemos. Mandarlo desde Meru cuesta [1% más 1 dólar](https://getmeru.com/fees), demasiado para una compra de 5 dólares. Por eso arrancamos donde el USDC ya puede estar: los premios que se pagan en eventos de Stellar.

**¿Por qué Stellar?** El pago y la comisión pueden entrar juntos, o no entra ninguno. Una venta en un stand costó [0,00001 XLM en la red de prueba](architecture.md#8-measured-costs-and-times), así que una venta chica tiene sentido. Para las fotos y la lista de tiendas alcanza con una base de datos.

**¿Es lo bastante grande?** Con ferias solas, no. Crece solo si las tiendas siguen vendiendo entre un evento y otro, y no tenemos pruebas de eso.

## Qué nos haría cambiar de idea

La primera prueba es un evento, dos tiendas y 14 días. Las tiendas cobran como siempre. Anotamos la comisión y no la cobramos.

| Si pasa esto | Nos equivocamos en |
|---|---|
| Menos de 5 compras después del evento | El mundo como lugar para vender. Queda como la vista del evento |
| Menos de la mitad es gente nueva para la tienda | La comisión: sería un impuesto sobre sus propios clientes |
| Las tiendas no pagarían 2,5% por repetirlo | El precio, o a quién le vendemos |

[Por qué Rumbo, y quién tiene este problema](why.md) (en inglés).
