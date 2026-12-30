import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Arrow } from "@/components/arrow";
import { BookButton } from "@/components/booking";
import { JsonLd } from "@/components/json-ld";
import { ProgramPhoto } from "@/components/program-photo";
import { Lesson } from "@/components/lesson";
import { ProgramGrid } from "@/components/program-card";
import { getProgram, programs } from "@/content/site";
import { isPublicBookingVenue } from "@/lib/booking/rules";
import { breadcrumbGraph } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";

type ProgramPageProps = {
  params: Promise<{ id: string }>;
};

export function generateStaticParams() {
  return programs.map((program) => ({ id: program.id }));
}

export async function generateMetadata({ params }: ProgramPageProps): Promise<Metadata> {
  const { id } = await params;
  const program = getProgram(id);
  if (!program) notFound();
  return pageMetadata({
    title: program.title,
    description: program.intro,
    path: `/programs/${program.id}`,
  });
}

export default async function ProgramPage({ params }: ProgramPageProps) {
  const { id } = await params;
  const program = getProgram(id);
  if (!program) notFound();

  const bookable = isPublicBookingVenue(program.locationId);
  const related = programs.filter((item) => item.id !== program.id);

  return (
    <>
      <JsonLd
        data={breadcrumbGraph([
          { name: "Главная", path: "/" },
          { name: "Программы", path: "/programs" },
          { name: program.title, path: `/programs/${program.id}` },
        ])}
      />
      <section className="shell section detail">
        <Link className="back" href="/programs">
          ← Все программы
        </Link>
        <div className="detail-hero">
          <div className="detail-copy">
            <p className="eyebrow">
              <i className="marker" />{" "}
              <a className="location-link" href={`#${program.locationId}`}>
                {program.place} <Arrow />
              </a>
            </p>
            <h1>{program.title}</h1>
            <p>{program.intro}</p>
            {bookable ? (
              <BookButton className="button button-accent">
                Уточнить даты <Arrow />
              </BookButton>
            ) : (
              <a className="button button-accent" href="#contacts">
                Уточнить даты <Arrow />
              </a>
            )}
          </div>
          <div className="detail-media">
            <ProgramPhoto
              photo={program.photo}
              lazy={false}
              fill
              sizes="(max-width: 720px) 100vw, 50vw"
            />
          </div>
        </div>
        <dl className="facts detail-facts">
          <div>
            <dt>Формат</dt>
            <dd>{program.format}</dd>
          </div>
          <div>
            <dt>Продолжительность</dt>
            <dd>{program.duration}</dd>
          </div>
          <div>
            <dt>Автомобиль</dt>
            <dd>
              {program.id === "winter" ? (
                program.car
              ) : (
                <Link className="fleet-link" href="/cars">
                  {program.car} <Arrow />
                </Link>
              )}
            </dd>
          </div>
        </dl>
      </section>
      <section className="shell section exercises">
        <h2>Что отрабатываем</h2>
        <ol>
          {program.exercises.map(([name, copy]) => (
            <li key={name}>
              <h3>{name}</h3>
              <p>{copy}</p>
            </li>
          ))}
        </ol>
      </section>
      <Lesson bookable={bookable} />
      <section className="shell section related">
        <div className="section-head">
          <h2>Другая программа</h2>
          <Link className="text-link" href="/programs">
            Весь список <Arrow />
          </Link>
        </div>
        <ProgramGrid items={related} />
      </section>
    </>
  );
}
