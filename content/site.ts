export type ProgramId = "winter" | "safety";

export type CropPhoto = {
  src: string;
  fullWidth: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type Program = {
  id: ProgramId;
  title: string;
  place: string;
  locationId: "dmitrov" | "dzerzhinsky";
  format: string;
  duration: string;
  short: string;
  intro: string;
  car: string;
  photo: CropPhoto;
  exercises: [string, string][];
};

export const programs: Program[] = [
  {
    id: "winter",
    title: "Зимняя программа",
    place: "Дмитровский автополигон",
    locationId: "dmitrov",
    format: "В группе",
    duration: "1 час брифинга и 3–4 часа практики",
    short: "Слалом, дуги и связки поворотов на скользком покрытии.",
    intro:
      "Занятие на закрытом полигоне для тех, кто хочет лучше чувствовать сцепление и точнее управлять машиной зимой.",
    car: "На своём автомобиле",
    photo: {
      src: "/programs/winter.png",
      fullWidth: 1440,
      x: 743,
      y: 160,
      width: 617,
      height: 412,
    },
    exercises: [
      ["Слалом", "Проезжаем между конусами и работаем над плавностью руления и направлением взгляда."],
      ["Дуги", "Сравниваем поведение машины в поворотах разного радиуса."],
      ["Связки поворотов", "Смотрим, как выход из одного поворота влияет на вход в следующий."],
    ],
  },
  {
    id: "safety",
    title: "Контраварийное вождение",
    place: "Автодром в Дзержинском",
    locationId: "dzerzhinsky",
    format: "Индивидуально",
    duration: "120 минут",
    short: "Экстренное торможение, объезд препятствий и контроль машины в поворотах.",
    intro:
      "Практическое занятие для водителей, которые хотят увереннее действовать в нештатных ситуациях. Сложность упражнений инструктор подбирает под ваш опыт.",
    car: "Доступен автомобиль школы",
    photo: {
      src: "/programs/safety.png",
      fullWidth: 1182,
      x: 611,
      y: 131,
      width: 505,
      height: 310,
    },
    exercises: [
      ["Экстренное торможение", "Знакомимся с работой ABS и смотрим, как скорость и покрытие влияют на тормозной путь."],
      ["Объезд препятствий", "Тренируем точность руления и возврат на исходную траекторию."],
      ["Повороты и баланс", "Разбираем, как автомобиль реагирует на изменение скорости и траектории."],
    ],
  },
];

export const team = [
  { name: "Владимир Мельников", role: "Основатель школы, автожурналист", photo: "/instructors/melnikov.jpeg", width: 540, height: 560 },
  { name: "Вадим Гагарин", role: "Автожурналист и гонщик-любитель", photo: "/instructors/gagarin.jpeg", width: 560, height: 373 },
  { name: "Павел Карин", role: "Автожурналист и инструктор", photo: "/instructors/karin.jpeg", width: 560, height: 560 },
  { name: "Ярослав Цыпленков", role: "Эксперт по испытаниям автомобилей", photo: "/instructors/tsyplenkov.png", width: 560, height: 502 },
];

export const fleet = [
  { id: "toyota-gt86", name: "Toyota GT86", gearbox: "Автомат", image: "/cars/toyota-gt86.webp" },
  { id: "subaru-brz", name: "Subaru BRZ", gearbox: "Механика", image: "/cars/subaru-brz.webp" },
  { id: "mitsubishi-evolution-x", name: "Mitsubishi Lancer Evolution X", gearbox: "Механика", image: "/cars/mitsubishi-evolution-x.webp" },
  { id: "porsche-cayman", name: "Porsche Cayman", gearbox: "Автомат", image: "/cars/porsche-cayman.webp" },
  { id: "vaz-2105", name: "ВАЗ-2105", gearbox: "Механика", image: "/cars/vaz-2105.webp" },
];

export const faq = [
  ["Можно приехать на своей машине?", "Да, на зимнюю программу можно приехать на обычном семейном автомобиле. Для индивидуальных занятий в Дзержинском доступны автомобили школы."],
  ["Как подготовить автомобиль к занятию в Дмитрове?", "Школа просит проверить штатное давление в шинах и приехать с баком, заполненным хотя бы наполовину."],
  ["Сколько длится занятие?", "Зимняя программа включает час брифинга и 3–4 часа практики. Контраварийное занятие в Дзержинском длится 120 минут."],
  ["Как проходят занятия в группе?", "На Дмитровском полигоне участники занимаются группами по три автомобиля. На упражнениях инструктор едет вместе с учеником и даёт обратную связь."],
  ["Где проходят занятия?", "Школа работает на Дмитровском автополигоне и на автодроме в Дзержинском. Место встречи уточняется при записи."],
] as const;

export const reviews = [
  {
    author: "Андрей",
    car: "Porsche 911 4S",
    text: "Андрей приехал в школу в третий раз. Ему понравилось заниматься на своём автомобиле: упражнения ближе к тому, с чем он сталкивается в обычных поездках.",
    url: "https://www.drive2.ru/l/709260592413671989/",
  },
  {
    author: "Иван",
    car: "BMW M4 и BMW X5",
    text: "Иван прошёл курс дважды. Инструктор комментировал действия прямо во время упражнения, а когда нужно было что-то показать, сам садился за руль.",
    url: "https://www.drive2.ru/l/641499340061292628/",
  },
  {
    author: "Михаил",
    car: "Alfa Romeo Stelvio QV",
    text: "Михаил вспоминает, как после упражнений на площадке группа выехала на горную дорогу НАМИ, где он смог применить то, что отработал на тренировке.",
    url: "https://www.drive2.ru/l/664012390395821962/",
  },
];

export const winterDates = ["20 декабря", "27 декабря"];

export const gallery = [
  { src: "/gallery/porsche-corner.webp", alt: "Жёлтый Porsche Cayman в повороте на полигоне" },
  { src: "/gallery/bmw-snow.webp", alt: "Чёрное купе BMW проходит заснеженный поворот" },
  { src: "/gallery/bmw-cones.webp", alt: "BMW на упражнении с конусами" },
  { src: "/gallery/lamborghini-cones.webp", alt: "Жёлтый Lamborghini на тренировочной площадке" },
  { src: "/gallery/white-sedan.webp", alt: "Белый седан проходит упражнение на площадке" },
  { src: "/gallery/zhiguli-snow.webp", alt: "Жигули с жёлтыми фарами на зимней трассе" },
];

export const locations = [
  {
    id: "dmitrov",
    title: "Дмитровский автополигон",
    address: "Центр испытаний НАМИ, Московская область, пос. Автополигон, владение 1, строение 1",
    mapTitle: "Дмитровский автополигон на карте",
    mapSrc: "https://yandex.ru/map-widget/v1/?ll=37.3214820%2C56.3480239&z=15&pt=37.3214820%2C56.3480239%2Cpm2rdm",
    routeHref: "https://yandex.ru/maps/?rtext=~56.3480239%2C37.3214820&rtt=auto",
  },
  {
    id: "dzerzhinsky",
    title: "Автодром в Дзержинском",
    address: "Московская область, Дзержинский, Лесная улица, 32А",
    mapTitle: "Автодром в Дзержинском на карте",
    mapSrc: "https://yandex.ru/map-widget/v1/?ll=37.878263%2C55.624399&z=16&pt=37.878263%2C55.624399%2Cpm2rdm",
    routeHref: "https://yandex.ru/maps/?rtext=~55.624399%2C37.878263&rtt=auto",
  },
] as const;

export const heroSlides = [
  {
    label: "Школа повышения водительского мастерства",
    title: ["Уверенность", "за рулём"],
    intro:
      "Разберитесь, как ведёт себя ваша машина в повороте и на скользкой дороге. Отработайте действия в нештатных ситуациях с инструктором на закрытой площадке.",
    image: "/hero.jpg",
    alt: "Чёрная Toyota проходит поворот на Дмитровском автополигоне",
    action: { label: "Выбрать программу", href: "#programs", icon: "↓" },
  },
  {
    label: "Зимняя программа",
    title: ["Почувствуйте", "сцепление"],
    intro:
      "На зимних занятиях разбираем, как меняется поведение машины на скользком покрытии. Отрабатываем слалом, дуги и связки поворотов на спецдорогах Дмитровского автополигона.",
    image: "/gallery/bmw-snow.webp",
    alt: "Чёрное купе BMW проходит заснеженный поворот на полигоне",
    action: { label: "Зимняя программа", href: "/programs/winter", icon: "↗" },
  },
  {
    label: "Занятия на Дмитровском автополигоне",
    title: ["Инструктор", "рядом"],
    intro:
      "Во время упражнений инструктор едет в машине с вами. Он подскажет, где теряется точность, и при необходимости сам покажет, как выполнить упражнение.",
    image: "/gallery/bmw-cones.webp",
    alt: "BMW выполняет упражнение с конусами на тренировочной площадке",
    action: { label: "Как проходит занятие", href: "#lesson", icon: "↓" },
  },
] as const;

export function getProgram(id: string) {
  return programs.find((program) => program.id === id);
}
