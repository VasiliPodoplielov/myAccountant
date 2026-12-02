# telegram-notify

Сервіс нагадувань про терміни сплати (етап 9.1 у `ROADMAP.md`). Раз на добу читає дані власника з Firestore,
рахує рік тим самим кодом, що й застосунок (`@jdg/core`), і шле в Telegram нагадування про платежі
(ZUS, zdrowotna, zaliczka PIT — до 20-го; VAT — до 25-го) **за 3 дні до фактичного терміну і в сам день**.
Помилки синхронізації KSeF шле сам `ksef-sync` (`apps/ksef-sync`), через той самий клієнт `@jdg/notify`.

## Як працює

- **Терміни** — `shiftedDueDates` (перенесення з вихідних і свят), суми — `calcYearFromDocuments`, групування — `dueReminders`
  (`packages/core`). Читаються поточний і попередній роки: платежі за грудень мають термін у січні.
- **Що в повідомленні**: дата терміну, перенесення (якщо є), платежі з сумами в злотих, разом. Нульові платежі
  пропускаються, термін без жодної суми — теж. Якщо місяць ще не закрито, додається примітка «попередньо».
- **Без дублів**: надіслані нагадування записуються в `users/{uid}/notifyState/reminders` (ключ
  `YYYY-MM-DD:поріг`, записи старші за 90 днів прибираються). Повторний запуск нічого не шле.
  Нагадування «за 3 дні» не блокує «в сам день».
- **Пропущені запуски**: якщо запуск «за 3 дні» не відбувся чи не вдався, нагадування прийде за 2 або 1 день.
- **Неповні суми**: повідомлення попереджає про документи без курсу валюти (курси NBP кешує застосунок) і про
  незаповнені налаштування року.
- **Помилки**: тимчасовий збій Telegram (мережа, 429, 5xx) → ще дві спроби через 1 і 5 хвилин, хибний токен чи chat id — без повторів; далі код виходу 1, нагадування
  не позначається надісланим. Збій самого запуску (Firestore, права, розрахунок) → повідомлення в Telegram і код 1.
  Немає ставок на поточний рік (`TAX_CONFIG`) → попередження раз на місяць. Токен бота читається з файла з правами
  600 і не потрапляє в логи.

## Налаштування

Файл `/etc/jdg-ledger/telegram-notify.env` (права 600), зразок — `deploy/telegram-notify.env.example`:

| Змінна                           | Що                                        |
| -------------------------------- | ----------------------------------------- |
| `GOOGLE_APPLICATION_CREDENTIALS` | ключ service account Firebase (JSON, 600) |
| `OWNER_UID`                      | uid власника у Firebase Auth              |
| `TELEGRAM_BOT_TOKEN_FILE`        | файл з токеном бота від @BotFather (600)  |
| `TELEGRAM_CHAT_ID`               | числовий id чату з ботом                  |

Щоб дізнатися chat id: напишіть боту `/start`, далі на сервері візьміть `message.chat.id` з відповіді

```bash
sudo sh -c 'curl -s "https://api.telegram.org/bot$(cat /etc/jdg-ledger/telegram-bot.token)/getUpdates"'
```

Токен читається з файла й не потрапляє ні в історію браузера, ні в історію shell. Не вставляйте його в чати й
репозиторій.

## Команди

```bash
npm run build -w @jdg/telegram-notify        # dist/main.mjs (firebase-admin лишається зовнішньою залежністю)
npm run test -w @jdg/telegram-notify         # тести; сховище — на емуляторі Firestore (потрібна JDK 21+)
npm run test:unit -w @jdg/telegram-notify    # без емулятора
```

```bash
node dist/main.mjs          # нагадування на сьогодні (за часом Польщі)
node dist/main.mjs test     # пробне повідомлення: перевірка бота й chat id
```

## Розгортання

`deploy/telegram-notify.service` (oneshot, обмеження прав) і `deploy/telegram-notify.timer` (щодня 08:00
Europe/Warsaw). Скопіюйте в `/etc/systemd/system/`, далі `systemctl enable --now telegram-notify.timer`.
Логи: `journalctl -u telegram-notify`.
