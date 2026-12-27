"use client";
// La cámara del celular leyendo QR (qr-camara.ts), de borde a borde y con la mira encima. Dibuja lo de la mira en un
// lienzo escondido y lo decodifica unas ocho veces por segundo. Cuando hay una lectura la avisa y, mientras
// `activa` sea false (el veredicto está en pantalla), sigue filmando pero no decodifica.
import { useEffect, useRef } from "react";
import { mientrasVisible } from "@/lib/escaner-dispositivo.ts";
import { DECODE_SIDE, aimSquare, lookAt, readFrame } from "@/lib/qr-camara.ts";
import { Aim } from "./Aim.tsx";

export type CameraProblem = "permiso" | "sinCamara";

interface Props {
  activa: boolean;
  etiqueta: string;
  onLectura: (texto: string) => void;
  onError: (problema: CameraProblem) => void;
}

/** Cada cuántos milisegundos se intenta leer un QR. */
const SCAN_EVERY_MS = 120;

export function Camara({ activa, etiqueta, onLectura, onError }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const activaRef = useRef(activa);
  const onLecturaRef = useRef(onLectura);
  const onErrorRef = useRef(onError);
  activaRef.current = activa;
  onLecturaRef.current = onLectura;
  onErrorRef.current = onError;

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    return mientrasVisible(async (vigente) => {
      let stream: MediaStream | null = null;
      let frame = 0;
      let ultimo = 0;
      let intento = 0;
      const parar = () => {
        cancelAnimationFrame(frame);
        stream?.getTracks().forEach((track) => track.stop());
        if (video.srcObject === stream) video.srcObject = null;
      };

      function tick(t: number) {
        if (!vigente()) return;
        frame = requestAnimationFrame(tick);
        if (!activaRef.current || t - ultimo < SCAN_EVERY_MS || !video || !canvas || video.readyState < 2) return;
        ultimo = t;
        const width = video.videoWidth;
        const height = video.videoHeight;
        if (!width || !height) return;
        const box = video.getBoundingClientRect();
        const aim = video.parentElement?.querySelector(".esc-mira")?.getBoundingClientRect() ?? box;
        canvas.width = canvas.height = DECODE_SIDE;
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) return;
        ctx.setTransform(...lookAt(aimSquare({ width, height }, box, aim), intento++));
        ctx.drawImage(video, 0, 0, width, height);
        const text = readFrame(ctx.getImageData(0, 0, DECODE_SIDE, DECODE_SIDE));
        if (text) onLecturaRef.current(text);
      }

      if (!navigator.mediaDevices?.getUserMedia) {
        onErrorRef.current("sinCamara");
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
      } catch (error) {
        const name = error instanceof DOMException ? error.name : "";
        if (vigente()) onErrorRef.current(name === "NotAllowedError" || name === "SecurityError" ? "permiso" : "sinCamara");
        return;
      }
      if (!vigente()) return parar;
      video.srcObject = stream;
      // No retiene la limpieza esperando play(): puede quedar pendiente al ocultar la página.
      void video.play().catch(() => {
        parar();
        if (vigente()) onErrorRef.current("sinCamara");
      });
      frame = requestAnimationFrame(tick);
      return parar;
    });
  }, []);

  return (
    <div className="esc-camara">
      <video ref={videoRef} aria-label={etiqueta} playsInline muted autoPlay />
      <canvas ref={canvasRef} hidden />
      <Aim />
    </div>
  );
}
