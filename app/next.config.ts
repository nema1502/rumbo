import type { NextConfig } from "next";

// Las páginas y las rutas que llevan algo de alguien (una credencial, el panel de un stand, una cuenta para pagar, la pantalla en vivo,
// el informe compartido, el enlace de quien auspicia, el panel, el ingreso, la cuenta, la inscripción y su confirmación, la verificación de un certificado, la API, el escáner) no se indexan, no mandan
// referente (el código o la clave viajan en la dirección) y no se dejan meter en un marco de otro sitio.
// public/robots.txt dice lo mismo.
const PRIVATE_PATHS = ["/v/:path*", "/p/:path*", "/stand/:path*", "/pagar/:path*", "/vivo/:path*", "/informe/:path*", "/auspiciar/:token", "/admin/:path*", "/entrar", "/entrar/:path*", "/confirmar", "/cuenta", "/e/:slug/listo", "/e/:slug/inscripcion", "/api/:path*", "/scan", "/scan/:path*"];
// De esas, las que tienen formularios: mandan el referente a la propia app (el porqué está más abajo, en headers).
const SAME_ORIGIN_PATHS = ["/admin/:path*", "/entrar", "/entrar/:path*", "/confirmar", "/cuenta", "/e/:slug/inscripcion"];
const PRIVATE_HEADERS = [
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

// La base (src/server/base): node:sqlite se carga en tiempo de ejecución con process.getBuiltinModule, así que
// el empaquetador no lo resuelve y con RUMBO_REPO=postgres no se carga. El driver de Postgres va fuera del bundle,
// como el SDK de Stellar, y PGlite (solo para pruebas) se importa con un nombre que el empaquetador no sigue.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // La burbuja de Next en desarrollo tapaba lo que hay abajo a la izquierda, también en pnpm demo.
  devIndicators: false,
  // La cadena para el navegador sale de la del servidor si no se la define aparte: así nunca difieren y la
  // credencial no da error de hidratación (useT pasa los textos por chainText en los dos lados).
  env: { NEXT_PUBLIC_RUMBO_CHAIN: process.env.NEXT_PUBLIC_RUMBO_CHAIN || process.env.RUMBO_CHAIN || "" },
  // El SDK de Stellar trae una versión ESM y otra CommonJS. Si el empaquetador mete las dos en el bundle del
  // servidor, los tipos XDR quedan duplicados y firmar una autorización falla ("expected string, Uint8Array,
  // or XdrString"). Fuera del bundle, Node lo carga una sola vez, como en los scripts.
  // Los de Solana (src/server/solana) también: traen ESM y CommonJS, y bufferutil carga un binario nativo.
  serverExternalPackages: ["@stellar/stellar-sdk", "postgres", "@solana/web3.js", "@solana/spl-token"],
  // Lo público del despliegue del contrato (la copia que arma scripts/copiar-despliegue.mjs en pnpm build) viaja
  // con cada función: en Vercel la app lo lee con RUMBO_DEPLOY_JSON=./deploy/testnet.json para publicar eventos nuevos.
  // El certificado de la autoridad de la base viaja igual: RUMBO_PG_CA puede ser la ruta a ese archivo.
  // Las imágenes de compartir llevan además las letras de la marca (src/lib/og/fonts.ts).
  outputFileTracingIncludes: {
    "/**": ["./deploy/testnet.json", "./deploy/rumbo-vote.json", "./certs/*.crt"],
    "/**/opengraph-image*": ["./informes/fuentes/BricolageGrotesque96pt-ExtraBold.ttf", "./informes/fuentes/Inter-SemiBold.ttf"],
  },
  // Quien escribe la dirección a mano prueba con /en o con /es: es la portada, en ese idioma.
  async redirects() {
    return ["es", "en"].map((lang) => ({ source: `/${lang}`, destination: `/?lang=${lang}`, permanent: false }));
  },
  // La portada y los números son la landing: archivos de public/ que copia scripts/copiar-sitio.mjs desde site/. La
  // edición de Solana (RUMBO_CHAIN=solana) no la lleva: ahí el inicio es la lista de eventos.
  async rewrites() {
    const solana = (process.env.RUMBO_CHAIN ?? "").trim().toLowerCase() === "solana";
    return {
      beforeFiles: solana
        ? [{ source: "/", destination: "/eventos" }]
        : [
            { source: "/", destination: "/index.html" },
            { source: "/numeros", destination: "/numeros.html" },
          ],
      afterFiles: [],
      fallback: [],
    };
  },
  async headers() {
    return [
      // Primero la protección común; las rutas privadas ajustan el referente más abajo.
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=()" },
        ],
      },
      { source: "/scan/:path*", headers: [{ key: "Permissions-Policy", value: "camera=(self)" }] },
      // Los videos y las imágenes de la landing cambian poco: un día en el navegador, como cuando iba aparte.
      { source: "/assets/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=86400" }] },
      // Las letras llevan su versión en el nombre: se bajan una vez.
      { source: "/letras/:path*", headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }] },
      ...PRIVATE_PATHS.map((source) => ({ source, headers: PRIVATE_HEADERS })),
      ...["/metricas", "/api/metricas"].map((source) => ({
        source,
        headers: [...PRIVATE_HEADERS, { key: "Cache-Control", value: "private, no-store" }],
      })),
      // El panel, el ingreso y la cuenta tienen formularios que se pueden mandar antes de que cargue la página. Con
      // no-referrer el navegador los manda con Origin: null, y Next contesta 500. same-origin manda el origen a la
      // propia app y nada a otros sitios.
      ...SAME_ORIGIN_PATHS.map((source) => ({ source, headers: [{ key: "Referrer-Policy", value: "same-origin" }] })),
      // La pantalla en vivo también se abre con la clave del panel, y con el mismo formulario.
      { source: "/vivo/:path*", headers: [{ key: "Referrer-Policy", value: "same-origin" }] },
      // La vista previa de un borrador (/e/<evento>?vista=1) es solo para quien organiza: como las páginas privadas.
      { source: "/e/:slug", has: [{ type: "query" as const, key: "vista" }], headers: PRIVATE_HEADERS },
      // La credencial solo muestra imágenes propias (el QR va dibujado, el logo de un stand es una ruta de la app):
      // ningún servidor ajeno se entera de quién la abre ni cuándo.
      { source: "/p/:path*", headers: [{ key: "Content-Security-Policy", value: "img-src 'self' data:" }] },
    ];
  },
};

export default nextConfig;
