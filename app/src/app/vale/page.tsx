// La página que abre el QR de un vale (src/server/vales.ts). Lo que pasa está en VoucherScene.
import type { Metadata } from "next";
import { VoucherScene } from "@/components/vales/VoucherScene.tsx";
import { getLang } from "@/i18n/server.ts";
import { vales } from "@/i18n/vales.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: vales[await getLang()].title.replaceAll("\n", " "), robots: { index: false, follow: false } };
}

export default function VoucherPage() {
  return <VoucherScene />;
}
