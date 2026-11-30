import Image from "next/image";
import { enderecoDaCapa } from "@/dominio/capas";

export function CapaDoEvento({ evento }: { evento: string }) {
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-superficie">
      <Image src={enderecoDaCapa(evento)} alt="Capa do Evento" fill unoptimized className="object-contain" />
    </div>
  );
}
