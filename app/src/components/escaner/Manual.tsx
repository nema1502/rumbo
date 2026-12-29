"use client";
// El respaldo manual de la puerta (solo en el puesto Puerta): buscar a una persona por nombre o correo y
// marcarle la entrada a mano, o agregarla en el momento con una inscripción gratis. Buscar usa la red; sin
// red se busca por nombre en la lista que el celular ya bajó. Marcar la entrada no necesita red: entra a la
// misma cola que una lectura y se sincroniza cuando vuelve (lo hace Escaner.tsx con onMarcar).
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Why } from "@/components/scene/Why.tsx";
import { Aviso, Boton, Campo, Chip } from "@/components/ui.tsx";
import { useLang, useT } from "@/i18n/client.tsx";
import { formatDate } from "@/i18n/index.ts";
import { isSearchable, resolverBusquedaDePuerta, searchSnapshotByName, type AvisoBusquedaPuerta } from "@/lib/busqueda.ts";
import type { DoorAddError, DoorAddResponse, DoorMatch, DoorSearchResponse, LocalUsage, ScanSnapshot } from "@/lib/escaner-api.ts";
import { estadoDeSincronizacion } from "@/lib/escaner-sync-estado.ts";
import { errorAlAgregarEnPuerta } from "@/lib/escaner-timeout.ts";
import { OPEN_TIMEOUT_MS, SYNC_TIMEOUT_MS, postJson } from "@/lib/http.ts";

interface Props {
  /** La ficha de sesión del puesto abierto: con ella se busca y se agrega, sin mandar el código. */
  token: string;
  enLinea: boolean;
  snapshot: ScanSnapshot;
  /** Lo que este celular ya registró y todavía no llegó al servidor. */
  local: Map<string, LocalUsage>;
  /** Se abrió sola: la persona mostró el QR que le mandó Luma. */
  conQrDeLuma: boolean;
  onMarcar: (match: DoorMatch) => void;
  onVolver: () => void;
  /** El servidor contestó que a este celular lo sacaron del puesto. */
  onSacado: () => void;
  /** Venció la ficha: hay que pedir otra. Cuando llega, `token` cambia y se busca de nuevo. */
  onVencida: () => void;
}

const estadoDe = (status: number, data: unknown) => estadoDeSincronizacion(status, (data as { error?: string } | null)?.error);

const DEBOUNCE_MS = 300;

export function Manual({ token, enLinea, snapshot, local, conQrDeLuma, onMarcar, onVolver, onSacado, onVencida }: Props) {
  const t = useT();
  const lang = useLang();
  const [consulta, setConsulta] = useState("");
  const [resultados, setResultados] = useState<DoorMatch[] | null>(null);
  const [buscando, setBuscando] = useState(false);
  const [avisoBusqueda, setAvisoBusqueda] = useState<AvisoBusquedaPuerta | null>(null);
  const secuencia = useRef(0);
  // La foto del evento cambia cada vez que sincroniza, sin tener que repetir la búsqueda.
  const snapshotRef = useRef(snapshot);
  const localRef = useRef(local);
  snapshotRef.current = snapshot;
  localRef.current = local;
  const onSacadoRef = useRef(onSacado);
  onSacadoRef.current = onSacado;
  const onVencidaRef = useRef(onVencida);
  onVencidaRef.current = onVencida;

  const [agregando, setAgregando] = useState(false);
  const [nombre, setNombre] = useState("");
  const [correo, setCorreo] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorAgregar, setErrorAgregar] = useState<string | null>(null);

  const entroEn = (passId: string, hasta: string | null): string | null => hasta ?? local.get(passId)?.checkedInAt ?? null;

  // La búsqueda se pide un momento después de que se deja de escribir; las respuestas viejas se descartan.
  useEffect(() => {
    if (!isSearchable(consulta)) {
      setResultados(null);
      setAvisoBusqueda(null);
      setBuscando(false);
      return;
    }
    const mia = ++secuencia.current;
    const buscarAca = () => searchSnapshotByName(snapshotRef.current.passes, consulta, (passId) => localRef.current.get(passId)?.checkedInAt ?? null);
    const id = setTimeout(async () => {
      if (!enLinea) {
        setResultados(buscarAca());
        setAvisoBusqueda(null);
        return;
      }
      setBuscando(true);
      try {
        const { status, data } = await postJson<DoorSearchResponse>("/api/scan/buscar", { token, query: consulta }, OPEN_TIMEOUT_MS);
        if (mia !== secuencia.current) return;
        const estado = estadoDe(status, data);
        if (estado === "sacado") return onSacadoRef.current();
        if (estado === "vencida") {
          // Mientras este celular consigue otra ficha, se busca en la lista que ya tiene.
          onVencidaRef.current();
          setResultados(buscarAca());
          setAvisoBusqueda(null);
          return;
        }
        const { matches, aviso } = resolverBusquedaDePuerta(status, data, buscarAca);
        if (matches !== null) setResultados(matches);
        setAvisoBusqueda(aviso);
      } catch {
        // Si la red no contestó, se busca por nombre con lo que ya hay: la puerta no se queda sin respaldo.
        if (mia !== secuencia.current) return;
        setResultados(buscarAca());
        setAvisoBusqueda(null);
      } finally {
        if (mia === secuencia.current) setBuscando(false);
      }
    }, DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [consulta, enLinea, token]);

  async function agregar(event: FormEvent) {
    event.preventDefault();
    if (enviando || !enLinea) return;
    setEnviando(true);
    setErrorAgregar(null);
    try {
      const { status, data } = await postJson<DoorAddResponse>("/api/scan/agregar", { token, name: nombre, email: correo, lang }, SYNC_TIMEOUT_MS);
      const estado = estadoDe(status, data);
      if (estado === "sacado") return onSacado();
      if (estado === "vencida") onVencida();
      if (data && data.kind !== "error" && data.match) {
        // Quien ya estaba inscripta vuelve igual, para marcarle la entrada.
        onMarcar(data.match);
        return;
      }
      // Un 401, 403, 429 o 400 llega sin "kind" (o sin cuerpo): es un error, nunca un éxito sin persona.
      const error: DoorAddError = data && data.kind === "error" ? data.error : status === 429 ? "too_many" : "failed";
      setErrorAgregar(t(`escaner.agregar.error.${error}`));
    } catch (error) {
      setErrorAgregar(t(errorAlAgregarEnPuerta(error)));
    } finally {
      setEnviando(false);
    }
  }

  const hora = (iso: string) => formatDate(lang, iso, snapshot.event.timezone, { hour: "2-digit", minute: "2-digit" });

  return (
    <div className="esc-manual">
      <div className="esc-manual-buscar">
        <h2 className="oculto-visual">{t("escaner.buscar.titulo")}</h2>
        {conQrDeLuma && <Aviso>{t("escaner.buscar.luma")}</Aviso>}
        <Campo
          id="esc-buscar"
          etiqueta={t("escaner.buscar.campo")}
          ayuda={consulta.trim() && !isSearchable(consulta) ? t("escaner.buscar.ayuda") : undefined}
          value={consulta}
          onChange={(e) => setConsulta(e.target.value)}
          autoFocus
          autoComplete="off"
          spellCheck={false}
          maxLength={80}
        />
        {!enLinea && <Aviso>{t("escaner.buscar.sinConexion")}</Aviso>}
        {avisoBusqueda === "escaner.buscar.demasiadas" && <Aviso>{t(avisoBusqueda)}</Aviso>}
        {avisoBusqueda === "escaner.buscar.error" && <Aviso tono="alerta">{t(avisoBusqueda)}</Aviso>}
        {buscando && <p className="oculto-visual" role="status">{t("escaner.buscar.buscando")}</p>}
        {resultados && resultados.length === 0 && !buscando && <p className="apagado">{t("escaner.buscar.ninguno")}</p>}
        {resultados && resultados.length > 0 && (
          <ul className="esc-manual-lista">
            {resultados.map((match) => {
              const entro = entroEn(match.passId, match.checkedInAt);
              return (
                <li key={match.passId} className="esc-manual-fila">
                  <div className="esc-manual-quien">
                    <strong>{match.name}</strong>
                    <span className="apagado chico">{[match.emailHint, match.ticket].filter(Boolean).join(", ")}</span>
                  </div>
                  {entro ? (
                    <Chip estado="ganado">{t("escaner.buscar.entroA", { hora: hora(entro) })}</Chip>
                  ) : (
                    <Boton onClick={() => onMarcar(match)}>{t("escaner.buscar.marcar")}</Boton>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="esc-manual-agregar">
        {agregando ? (
          <form onSubmit={agregar} className="esc-manual-form">
            <h2 className="esc-manual-titulo">{t("escaner.agregar.titulo")}</h2>
            {!enLinea && <Aviso tono="alerta">{t("escaner.agregar.sinConexion")}</Aviso>}
            <Campo
              id="esc-agregar-nombre"
              etiqueta={t("escaner.agregar.nombre")}
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              autoComplete="off"
              maxLength={80}
              required
            />
            <Campo
              id="esc-agregar-correo"
              etiqueta={t("escaner.agregar.correo")}
              type="email"
              inputMode="email"
              value={correo}
              onChange={(e) => setCorreo(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={120}
              required
            />
            {errorAgregar && <Aviso tono="alerta">{errorAgregar}</Aviso>}
            <Boton type="submit" grande disabled={!enLinea || !nombre.trim() || !correo.trim()} aria-busy={enviando}>
              {enviando ? t("escaner.agregar.agregando") : t("escaner.agregar.boton")}
            </Boton>
            <Why title={t("escaner.agregar.titulo")}>{t("escaner.agregar.ayuda")}</Why>
          </form>
        ) : (
          <Boton variante="secundario" onClick={() => setAgregando(true)}>
            {t("escaner.agregar.titulo")}
          </Boton>
        )}
      </div>

      <Boton variante="secundario" onClick={onVolver}>
        {t("escaner.puerta.volver")}
      </Boton>
    </div>
  );
}
