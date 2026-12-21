"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { heroSlides } from "@/content/site";

export function HeroCarousel() {
  const [slideIndex, setSlideIndex] = useState(0);
  const [announce, setAnnounce] = useState(false);
  const slide = heroSlides[slideIndex];
  const isHashAction = slide.action.href.startsWith("#");

  function showSlide(direction: number) {
    setSlideIndex((current) => (current + direction + heroSlides.length) % heroSlides.length);
    setAnnounce(true);
  }

  return (
    <section className="hero" aria-roledescription="карусель" aria-label="Тренировки Slide Studio">
      <div className="hero-media">
        <Image src={slide.image} alt={slide.alt} fill priority={slideIndex === 0} sizes="100vw" />
      </div>
      <div className="shell hero-inner">
        <div>
          <div className="hero-copy">
            <p className="eyebrow">
              <i className="marker" /> {slide.label}
            </p>
            <h1>
              {slide.title[0]}
              <br />
              {slide.title[1]}
              <span>.</span>
            </h1>
            <p className="hero-intro">{slide.intro}</p>
          </div>
          <div className="hero-actions">
            <div className="actions">
              {isHashAction ? (
                <a className="button button-accent" href={slide.action.href}>
                  {slide.action.label} <span aria-hidden="true">{slide.action.icon}</span>
                </a>
              ) : (
                <Link className="button button-accent" href={slide.action.href}>
                  {slide.action.label} <span aria-hidden="true">{slide.action.icon}</span>
                </Link>
              )}
              <Link className="button button-quiet" href="/schedule">
                Ближайшие занятия
              </Link>
            </div>
            <div className="hero-controls" role="group" aria-label="Переключение слайдов">
              <span className="hero-count" aria-hidden="true">
                {slideIndex + 1} / {heroSlides.length}
              </span>
              <button type="button" className="hero-prev" aria-label="Предыдущий слайд" onClick={() => showSlide(-1)} />
              <button type="button" className="hero-next" aria-label="Следующий слайд" onClick={() => showSlide(1)} />
            </div>
          </div>
        </div>
        <p className="hero-caption">Дмитровский автополигон</p>
        <p className="visually-hidden hero-status" role="status">
          {announce ? `Слайд ${slideIndex + 1} из ${heroSlides.length}. ${slide.title.join(" ")}.` : ""}
        </p>
      </div>
    </section>
  );
}
