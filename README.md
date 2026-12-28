# Slide Studio

Публичный сайт школы контраварийного вождения и запись на занятия. Админка ведёт расписание, заявки, учеников и автопарк.

Старая форма-макет и модальное окно записи удалены. Заявка отправляется на `/booking` и сохраняется в базе.

## Запуск

```bash
npm install
npm run dev
```

Откройте [http://localhost:3000](http://localhost:3000).

Проверки:

```bash
npm test
npm run lint
npm run build
```

`npm test` пишет тестовые занятия, учеников и заявки в базу из `DATABASE_URL` и затем удаляет свои строки. Запускайте тесты только на непродакшен-базе.

## Страницы

- `/` — главная
- `/programs` — программы
- `/programs/winter` — зимняя программа
- `/programs/safety` — контраварийное вождение
- `/schedule` — открытые занятия, сгруппированные по месяцам
- `/booking` — запись на занятие
- `/cars` — автомобили школы
- `/admin` — вход в админку

Контент лежит в `content/`.

## Запись

`/booking` показывает карточку выбранного занятия и кнопку «Изменить». Если занятие не выбрано, сначала открывается список по месяцам.

Обязательные поля: занятие, ФИО, телефон, почта, ник Telegram, своя машина или аренда, согласие на обработку персональных данных. Для своей машины нужны марка, модель и госномер. Для аренды — свободная машина автопарка.

После отправки заявка получает статус «на рассмотрении», место занимается сразу. На публичных страницах число свободных мест не показывается. Если мест нет, занятие остаётся в списке с пометкой «мест нет».

## Админка

Вход закрыт логином и паролем из переменных окружения.

- `/admin/schedule` — недельный список занятий, создание и отмена
- `/admin/bookings` — заявки, подтверждение, отклонение, перенос, смена машины и ручная запись
- `/admin/students` — поиск, карточки и ручное добавление учеников
- `/admin/fleet` — машины, аренда и текущие брони

## Переменные окружения

Скопируйте `.env.example` в `.env` и заполните значения.

- `SITE_URL` — публичный адрес сайта
- `DATABASE_URL` — строка подключения к Postgres
- `ADMIN_USER`, `ADMIN_PASSWORD` — вход в админку
- `AUTH_SECRET` — секрет cookie админки
- `TELEGRAM_STAFF_BOT_TOKEN`, `TELEGRAM_STAFF_CHAT_ID`, `TELEGRAM_STAFF_WEBHOOK_SECRET` — бот сотрудников
- `TELEGRAM_SCHOOL_API_ID`, `TELEGRAM_SCHOOL_API_HASH`, `TELEGRAM_SCHOOL_SESSION` — аккаунт школы для Telegram ученику
- `EMAIL_ENABLED`, `EMAIL_PROVIDER` — включение почты и выбор провайдера
- `POSTBOX_ENDPOINT`, `POSTBOX_REGION`, `POSTBOX_ACCESS_KEY_ID`, `POSTBOX_SECRET_ACCESS_KEY` — Yandex Cloud Postbox
- `EMAIL_FROM`, `EMAIL_FROM_NAME`, `EMAIL_REPLY_TO`, `EMAIL_ADMIN` — отправитель, ответы и адрес администратора

Уведомления ученику уходят на почту и в Telegram. Сотрудникам новая заявка с сайта приходит в Telegram и на `EMAIL_ADMIN`. Если почта или Telegram не настроены, заявка всё равно сохраняется. В карточке заявки видно недоставку, уведомление можно отправить повторно. `EMAIL_ENABLED=false` отключает письма.

## Telegram-бот сотрудников

Одобрение и отклонение заявок из бота работают только если заданы `TELEGRAM_STAFF_BOT_TOKEN`, `TELEGRAM_STAFF_CHAT_ID` и `TELEGRAM_STAFF_WEBHOOK_SECRET`.

Зарегистрируйте webhook бота на `POST /api/telegram/staff`. Telegram должен присылать секрет в заголовке `X-Telegram-Bot-Api-Secret-Token`. Обработчик сверяет его с `TELEGRAM_STAFF_WEBHOOK_SECRET` и отклоняет запрос без совпадения.

Пример регистрации webhook, подставьте публичный адрес сайта, токен бота и секрет:

```bash
curl "https://api.telegram.org/bot${TELEGRAM_STAFF_BOT_TOKEN}/setWebhook" \
  -d "url=${SITE_URL}/api/telegram/staff" \
  -d "secret_token=${TELEGRAM_STAFF_WEBHOOK_SECRET}"
```
