import Link from "next/link";
import { ProgramPhoto } from "@/components/program-photo";
import { programs, type Program } from "@/content/site";

export function ProgramCard({ program, lazy = true }: { program: Program; lazy?: boolean }) {
  return (
    <article className="program-card">
      <div className="card-image">
        <ProgramPhoto
          photo={program.photo}
          lazy={lazy}
          fill
          sizes="(max-width: 720px) 100vw, 50vw"
        />
      </div>
      <div className="card-copy">
        <p className="eyebrow">
          {program.place} · {program.format}
        </p>
        <h3>
          <Link href={`/programs/${program.id}`}>
            {program.title} <span aria-hidden="true">↗</span>
          </Link>
        </h3>
        <p>{program.short}</p>
      </div>
    </article>
  );
}

export function ProgramGrid({
  items = programs,
  lazy = true,
}: {
  items?: Program[];
  lazy?: boolean;
}) {
  return (
    <div className="program-grid">
      {items.map((program) => (
        <ProgramCard key={program.id} program={program} lazy={lazy} />
      ))}
    </div>
  );
}
