import Image from "next/image";
import { heroSlide } from "@/content/site";

export function Hero() {
  return (
    <section className="hero" aria-label="Тренировки Slide Studio">
      <div className="hero-media">
        <Image src={heroSlide.image} alt={heroSlide.alt} fill preload fetchPriority="high" sizes="100vw" />
      </div>
      <div className="shell hero-inner">
        <div>
          <div className="hero-copy">
            <p className="hero-title">{heroSlide.title}</p>
            <p className="hero-intro">{heroSlide.intro}</p>
          </div>
          <div className="hero-actions">
            <div className="actions">
              <a className="button button-accent" href={heroSlide.action.href}>
                {heroSlide.action.label} <span aria-hidden="true">{heroSlide.action.icon}</span>
              </a>
              <a className="button button-quiet" href="/schedule">
                Ближайшие занятия
              </a>
            </div>
          </div>
        </div>
        <p className="hero-caption">Дмитровский автополигон</p>
      </div>
    </section>
  );
}
