"use client";
// Lo que abre la cámara de quien leyó el QR de un stand. Con qué credencial se paga y cómo terminó, en usePago.ts; cómo se ve, en
// PayScene.tsx.
import type { BillView } from "@/server/cobros/vista.ts";
import { PayScene } from "./PayScene.tsx";
import { usePago } from "./usePago.ts";

export const Pagar = ({ cuenta }: { cuenta: BillView | null }) => <PayScene cuenta={cuenta} {...usePago(cuenta)} />;
