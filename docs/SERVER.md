# Сервер

Для водителей на мобильном интернете: настоящий адрес с HTTPS, сертификат на телефоны ставить не нужно.

## Что нужно

- Сервер с Linux (x86-64 или ARM), отдельный от других проектов. Около 4 ГБ памяти и 20 ГБ диска; на таком маленьком сервере не проверялось, добавьте 4 ГБ swap.
- Docker с Compose, `curl`, `openssl`. Команды ниже — от `root`.
- Домен, A-запись которого указывает на сервер. Открытые порты 80 и 443.

## Первый запуск

С этого компьютера копируется только то, что есть в git (последний коммит):

```sh
git archive HEAD | ssh root@СЕРВЕР 'mkdir -p /opt/routeplanner && tar -xf - -C /opt/routeplanner'
```

На сервере:

```sh
cd /opt/routeplanner && ./scripts/server.sh routes.example.com
```

Первый раз это около 20 минут: скачиваются карта и адреса. Поиск адресов после этого ещё строит свою базу (около 40 минут), до тех пор работают только координаты.

Пароль `admin`: `docker compose exec app cat /state/admin-password.txt`. Дальше в приложении: **Team** — водители и машины, **Team → Accounts** — вход водителям.

## Обновление

```sh
git archive HEAD | ssh root@СЕРВЕР 'cd /opt/routeplanner && rm -rf api deploy docs scripts server web && tar -xf -'
ssh root@СЕРВЕР '/opt/routeplanner/scripts/server.sh'
```

`.env`, `data/` и `backups/` не трогаются. Перед обновлением база копируется сама.

## Копии базы

Каждый день в `backups/`, хранятся 14 дней.

```sh
docker compose run --rm backup once                      # ещё одна сейчас
./scripts/restore.sh backups/routes-2026-12-08.dump      # вернуть (спросит yes)
```

**Копии лежат на том же диске.** Если сервер пропадёт, пропадут и они: забирайте их к себе, например `scp -r root@СЕРВЕР:/opt/routeplanner/backups .`

## Чем отличается от запуска на компьютере

- Демо-маршрутов и демо-водителей нет.
- «Сегодня» считается по `APP_TZ` в `.env` (по умолчанию `America/Chicago`).
- Наружу открыт только веб-сервер (Caddy); он сам получает и продлевает сертификат.
- Карта дорог и адреса — только Хьюстон и окрестности.
- Задайте точку, откуда начинаются маршруты: **Team → Start of new routes**. Пока не задана, это демонстрационная точка в центре Хьюстона.

## Если не работает

`docker compose ps`, `docker compose logs web` (сертификат), `docker compose logs app`, `docker compose logs geocoder`.
