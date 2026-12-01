import Image from "next/image";
import { enderecoDaCapa } from "@/dominio/capas";

export function CapaDoEvento({ evento, carregarAoAbrir = false }: { evento: string; carregarAoAbrir?: boolean }) {
  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl bg-superficie">
      <Image
        src={enderecoDaCapa(evento)}
        alt="Capa do Evento"
        fill
        unoptimized
        loading={carregarAoAbrir ? "eager" : "lazy"}
        className="object-contain"
      />
    </div>
  );
}
