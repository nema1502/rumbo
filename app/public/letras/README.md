# Las letras de Rumbo

Bricolage Grotesque para los títulos e Inter para el texto ([docs/marca.md](../../../docs/marca.md)). Las sirve Rumbo: abrir una credencial no le avisa a nadie más, y la credencial guardada en el celular las lleva puestas.

| Archivo | Qué trae |
|---|---|
| `bricolage-1.woff2` | Bricolage Grotesque, pesos 700 a 800, con su ajuste al tamaño (`opsz`) |
| `inter-1.woff2` | Inter, pesos 400 a 700 |
| `bricolage-ext-1.woff2`, `inter-ext-1.woff2` | Las letras de nombres como Łukasz, Șerban o Nguyễn. El navegador las baja solo si hacen falta |

Las dos son de sus autores y tienen licencia SIL OFL 1.1, que está al lado. Salen de los originales de [google/fonts](https://github.com/google/fonts/tree/d50d12f162efc7bde4ce60f64b03949c56c9f317/ofl), recortadas con [fontTools](https://github.com/fonttools/fonttools):

```bash
fonttools varLib.instancer "BricolageGrotesque[opsz,wdth,wght].ttf" wdth=100 wght=700:800 -o b.ttf
fonttools varLib.instancer "Inter[opsz,wght].ttf" opsz=14 wght=400:700 -o i.ttf
pyftsubset b.ttf --flavor=woff2 --unicodes=<unicode-range de letras.css> --layout-features=ccmp,locl,mark,mkmk,kern,tnum --name-IDs=0,1,2,5,13,14
pyftsubset i.ttf --flavor=woff2 --unicodes=<unicode-range de letras.css> --layout-features=ccmp,locl,mark,mkmk,kern,tnum,calt --name-IDs=0,1,2,5,13,14
```

El celular las guarda un año. Si cambia una, cambia el número de su nombre.
