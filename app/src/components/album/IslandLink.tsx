"use client";
// El enlace a la página de un evento que se lleva la isla consigo: la que se tocó es la que se agranda. Es un enlace común, con
// su dirección: sin esto, o con otra tecla apretada, abre como cualquiera.
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ComponentPropsWithoutRef, MouseEvent } from "react";
import { travelToPage } from "./travel.ts";

interface IslandLinkProps extends Omit<ComponentPropsWithoutRef<typeof Link>, "href" | "onClick"> {
  href: string;
}

const opensElsewhere = ({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean => button !== 0 || metaKey || ctrlKey || shiftKey || altKey;

export function IslandLink({ href, children, ...rest }: IslandLinkProps) {
  const router = useRouter();
  const go = (event: MouseEvent<HTMLAnchorElement>) => {
    if (opensElsewhere(event)) return;
    // La isla está al lado del enlace: en la misma figurita, o en la misma tapa.
    const card = event.currentTarget.closest(".island-tile, .island-cover");
    if (card && travelToPage(card, () => router.push(href))) event.preventDefault();
  };
  return (
    <Link href={href} onClick={go} {...rest}>
      {children}
    </Link>
  );
}
