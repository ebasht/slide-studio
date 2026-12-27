import type { Metadata } from "next";
import { Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import { Arrow } from "@/components/arrow";
import { Hero } from "@/components/hero";
import { JsonLd } from "@/components/json-ld";
import { Lesson } from "@/components/lesson";
import { ProgramGrid } from "@/components/program-card";
import { ScheduleFromDb } from "@/components/schedule-from-db";
import { ScheduleVenueTabs } from "@/components/schedule-venue-tabs";
import { resolveScheduleVenue } from "@/lib/booking/week";
import { faq, gallery, reviews, team } from "@/content/site";
import { faqGraph } from "@/lib/json-ld";
import { DEFAULT_DESCRIPTION, pageMetadata } from "@/lib/seo";

export const metadata: Metadata = pageMetadata({
  description: DEFAULT_DESCRIPTION,
  path: "/",
});

async function HomeSchedule({
  searchParams,
}: {
  searchParams: Promise<{ venue?: string }>;
}) {
  const params = await searchParams;
  const venue = resolveScheduleVenue(params.venue);
  return (
    <>
      <ScheduleVenueTabs path="/" venue={venue} />
      <ScheduleFromDb compact venue={venue} />
    </>
  );
}

export default function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ venue?: string }>;
}) {
  return (
    <>
      <JsonLd data={faqGraph()} />
      <section className="hero-heading">
        <h1 className="visually-hidden">Школа повышения водительского мастерства Slide Studio</h1>
        <Hero />
      </section>
      <div className="shell facts">
        <div>
          <strong>Две площадки</strong>
          <span>Дмитровский автополигон и автодром в Дзержинском</span>
        </div>
        <div>
          <strong>В группе или один на один</strong>
          <span>Формат зависит от программы</span>
        </div>
        <div>
          <strong>На своём авто или авто школы</strong>
          <span>
            <Link className="fleet-link" href="/cars">
              Наши автомобили <Arrow />
            </Link>
          </span>
        </div>
      </div>
      <section className="shell section about" aria-labelledby="about-title">
        <div className="about-story">
          <h2 id="about-title">О школе</h2>
          <p>
            Slide Studio основали журналисты и эксперты «Авторевю». Мы разработали упражнения, которые помогают понять,
            почему машина по-разному реагирует на газ, тормоз и руль в зависимости от покрытия и скорости.
          </p>
          <p>
            На Дмитровском полигоне тренируемся на площадках и спецдорогах НАМИ. Инструктор сидит рядом и помогает
            разобраться с ошибками по ходу упражнения.
          </p>
        </div>
        <div className="about-levels">
          <div>
            <h3>Если вы недавно за рулём</h3>
            <p>Начнём с базовых действий: экстренного торможения, объезда препятствий и выбора траектории в повороте.</p>
          </div>
          <div>
            <h3>Если у вас большой стаж</h3>
            <p>Разберём привычки за рулём и поработаем над тем, как вы выбираете траекторию и действуете рулём и педалями.</p>
          </div>
        </div>
      </section>
      <section className="shell section" id="programs">
        <div className="section-head">
          <h2>Программы</h2>
          <Link className="text-link" href="/programs">
            Все программы <Arrow />
          </Link>
        </div>
        <ProgramGrid />
        <p className="other-training">
          Школа также проводит подготовку к трек-дням и занятия по бездорожью.{" "}
          <a className="text-link" href="#contacts">
            Уточнить условия <Arrow />
          </a>
        </p>
      </section>
      <section className="shell section schedule-summary" aria-labelledby="schedule-summary-title">
        <div className="section-head">
          <h2 id="schedule-summary-title">Ближайшие занятия</h2>
          <Link className="text-link" href="/schedule">
            Расписание <Arrow />
          </Link>
        </div>
        <Suspense fallback={<p>Загружаем расписание…</p>}>
          <HomeSchedule searchParams={searchParams} />
        </Suspense>
      </section>
      <Lesson />
      <section className="shell section" id="team">
        <div className="section-head">
          <h2>Инструкторы</h2>
        </div>
        <div className="team-grid">
          {team.map((person) => (
            <article key={person.name}>
              <div className="portrait">
                <Image src={person.photo} alt={person.name} fill sizes="(max-width: 720px) 50vw, 25vw" />
              </div>
              <h3>{person.name}</h3>
              <p>{person.role}</p>
            </article>
          ))}
        </div>
      </section>
      <section className="shell section reviews" aria-labelledby="reviews-title">
        <div className="section-head">
          <h2 id="reviews-title">Отзывы учеников</h2>
        </div>
        <div className="review-grid">
          {reviews.map((review) => (
            <article className="review" key={review.author}>
              <h3>
                {review.author} <span>{review.car}</span>
              </h3>
              <p>{review.text}</p>
              <a
                className="text-link"
                href={review.url}
                aria-label={`Читать полный отзыв ученика (${review.author}, ${review.car}) на Drive2`}
              >
                Отзыв на Drive2 <Arrow />
              </a>
            </article>
          ))}
        </div>
      </section>
      <section className="shell section gallery" id="gallery" aria-labelledby="gallery-title">
        <div className="section-head">
          <h2 id="gallery-title">Фото с занятий</h2>
        </div>
        <div className="gallery-grid">
          {gallery.map((photo) => (
            <div className="gallery-photo" key={photo.src}>
              <Image src={photo.src} alt={photo.alt} fill sizes="(max-width: 720px) 50vw, 33vw" />
            </div>
          ))}
        </div>
      </section>
      <section className="shell section questions" id="faq">
        <h2>Частые вопросы</h2>
        <div>
          {faq.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </section>
    </>
  );
}
