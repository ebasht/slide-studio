import { BookButton } from "@/components/booking";
import { Arrow } from "@/components/arrow";

export function Lesson({ bookable = true }: { bookable?: boolean }) {
  return (
    <section className="lesson" id="lesson">
      <div className="shell lesson-inner">
        <h2>
          Как проходит
          <br />
          занятие
        </h2>
        <ol className="steps">
          <li>
            <h3>Брифинг</h3>
            <p>Знакомимся с инструктором, обсуждаем задачи и правила площадки.</p>
          </li>
          <li>
            <h3>Практика на площадке</h3>
            <p>Выполняем упражнения и получаем обратную связь по ходу занятия.</p>
          </li>
          <li>
            <h3>Разбор заездов</h3>
            <p>Обсуждаем, что получилось и над чем стоит поработать дальше.</p>
          </li>
        </ol>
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
    </section>
  );
}
