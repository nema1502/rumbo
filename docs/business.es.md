# Modelo de negocio

[In English](business.md)

**Paga quien financia el evento. Organizar un evento gratis, y asistir, es siempre gratis.**

Todavía nadie pagó por Rumbo, y ningún evento real corrió con él. Los precios de abajo son los que vamos a probar primero, no precios que alguien haya aceptado.

## Quién paga, y por qué cosa

Nuestro cliente es **un programa que financia muchos eventos chicos que organiza otra gente**, en varias ciudades: un programa de embajadores, una comunidad de desarrollo, una empresa con grupos de usuarios. Paga la comida y el lugar, y tiene que saber quién fue. Un solo sí trae muchos eventos.

| Qué vendemos | A quién | Precio a probar | Hoy |
|---|---|---|---|
| **El plan del programa:** la puerta, la cuenta y el informe de todos sus eventos | Al programa | 149 dólares por mes | El producto anda en la red de prueba. No se le cobró a nadie |
| **Pagar por cada persona que fue** | Al mismo programa, o a alguien que auspicia un solo evento | 5% de lo que se paga, facturado aparte | El contrato [no tiene comisión ni dueño](../contracts/rumbo-pool/README.md), a propósito |
| **Entradas, poleras y talleres** | A quien los vende | 2,5% | El contrato de la entrada lo reparte en la misma operación, con plata de prueba |

Los eventos gratis siguen gratis por grandes que sean, porque por ahí nos conoce la gente.

## Los números

Un ejemplo, con números inventados: un programa financia 4 eventos por mes, con 40 personas en cada uno, y paga 5 dólares por persona. Mueve 800 dólares por mes. A Rumbo le quedan 149 del plan y 40 del 5%: **189 dólares por mes.**

- **Qué nos cuesta.** Las comisiones de la red, que pagamos nosotros, fueron [0,09 XLM por persona en la red de prueba](architecture.md#8-measured-costs-and-times): menos de 4 XLM para un evento de 40. Los servidores, con planes pagos, serían unos 30 dólares por mes. Es una estimación nuestra.
- **Cuándo se paga solo.** Un programa cubre los servidores. Catorce programas son unos 2.000 dólares por mes, solo con el plan.
- **Por qué no vivir de las entradas.** Un evento que vende 150 entradas de 10 dólares deja 37,50. Por eso las entradas van al final.

## Las preguntas difíciles

**¿A alguien le hace falta de verdad?** Hay programas que ya tienen la regla escrita. Stellar cuenta un evento solo si tuvo [veinte asistentes verificados](https://stellar.gitbook.io/ambassador-program/resources/terms-and-conditions/goals-and-reporting). MLH devuelve [hasta un tope por cada entrada verificada](https://hacktoberfest-handbook.mlh.com/reimbursements), y se hizo su propia plataforma para eso. Microsoft paga [15 dólares de comida por persona](https://plainsightevents.com/microsoft), y pide un número y una foto. Ninguno usa Rumbo.

**¿Por qué no usar Luma y listo?** Seguí con Luma para invitar: Rumbo toma tu lista. Lo que Luma le da a quien auspicia es una lista escrita por quien organiza, que es quien cobra.

**¿Para qué una blockchain?** Para la puerta y el informe alcanza con una base de datos, y lo decimos. Sirve cuando de esa cuenta depende la plata: la de quien auspicia se ve antes del evento, nadie cambia la regla después, y Rumbo no hace de juez y de cajero a la vez.

**¿Por qué quien organiza aceptaría que le paguen por persona?** Porque que falte gente es un riesgo que no puede cargar por su cuenta. El contrato paga un anticipo que le queda aunque no vaya nadie, y tiene un máximo. Y la puerta y las mesas le salen gratis.

**¿Lo pueden copiar?** El código es abierto, así que sí. Lo difícil de copiar es que las dos partes, quien paga y quien cobra, ya le crean a la misma cuenta. Eso se gana evento por evento, y todavía no lo ganamos.

**¿Es lo bastante grande?** Solo con comunidades es un buen negocio chico. Se agranda si pagan así las empresas que hacen capacitaciones, lanzamientos y eventos de marca. De eso no tenemos ninguna prueba.

## Cómo crece

1. **Para fines de marzo de 2027:** cinco eventos de tres organizaciones que no sean nuestras, y tres pagos.
2. **Para fines de 2027:** catorce programas, veinte eventos en un mes, y la mitad de los clientes de afuera del mundo cripto.
3. **Después:** empresas con capacitaciones y eventos de marca. Y la pieza de abajo, para que otros construyan encima: *liberá este pago cuando esta persona estuvo acá*.

Son metas, no pronósticos.

## Qué nos haría cambiar de idea

| Qué vamos a preguntar | Si pasa esto, nos equivocamos |
|---|---|
| «¿Cuántos eventos rechazaste o pagaste de menos el año pasado porque fue poca gente, y cómo te enteraste?» | De seis programas, menos de dos tienen un caso de verdad |
| Hacemos a mano y gratis el informe de tres eventos que ya pasaron | Dos de los tres ya lo hacen en menos de dos horas |
| Decimos el precio en voz alta, quince veces, antes de fines de febrero | No paga nadie: cambiamos de cliente, no de eslogan |

[Por qué Rumbo, y quién tiene este problema](why.md), en inglés.
