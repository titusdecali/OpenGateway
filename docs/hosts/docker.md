# Run the gateway with Docker Compose

Use this on one machine that has Docker: a laptop, a VM, or a server. It starts the gateway, Postgres 16, and (when asked) Mailpit.

## What you need

- Docker with the Compose plugin. Check with `docker compose version`.
- The repository on that machine. Use Node 22+ and pnpm on a trusted device to create the first administrator.

## Steps

1. From the repository root, choose your first admin email and password privately. Make the Compose environment file.

   ```
   pnpm setup:admin
   cd deploy
   test -e .env || cp .env.example .env
   chmod 600 .env
   cat ../.env.opengateway-admin >> .env
   ```

2. Put two secrets in `deploy/.env`. Make each one with the command shown, and paste the output after the `=`.

   ```
   openssl rand -base64 32   # GW_MASTER_KEY
   openssl rand -hex 24      # POSTGRES_PASSWORD
   ```

   Keep `GW_MASTER_KEY` somewhere safe. Without it, the provider keys you store cannot be read again.

3. Set `PUBLIC_URL` in the same file to the address people will type. On your own machine, keep `http://localhost:8787`.

   If port 8787 is busy, change the mapping in `deploy/docker-compose.yml` to `127.0.0.1:18787:8787` and set `PUBLIC_URL=http://localhost:18787` in `deploy/.env`. Use port 18787 in the URLs below. Leave the container port at 8787.

4. Add [email delivery](../email.md) in `deploy/.env` for recovery and alerts. For a private trial, use the Mailpit instructions below instead of this command.

   ```
   docker compose up -d --build
   ```

   The first build takes a few minutes. Expected end of the output: the three lines `Container ... Started` or `Healthy` for `postgres` and `gateway`.

For a local trial, use `docker compose --profile dev up -d` with `EMAIL_FROM=gateway@example.org` and `SMTP_URL=smtp://mailpit:1025` in `deploy/.env`. Open http://localhost:8025 for the inbox. This catches every message locally.

## How jobs run

The gateway runs its own jobs (alerts, catalog sync, cleanup) from a timer inside the container. You need no scheduler. Run only one gateway container per database, or several: each job takes a lock in the database, so two containers never run the same job at once.

## Where secrets go

Only in `deploy/.env`. The compose file holds none. `.env` is ignored by git. Do not commit it.

## Check that it works

```
curl http://localhost:8787/healthz
```

Expected: `{"ok":true}`. If you get `{"ok":false}` with status 503, the gateway cannot reach Postgres. Run `docker compose logs postgres gateway`.

Open http://localhost:8787/admin. Sign in with your admin email and password. [Verify recovery](../email.md#verify-it-works).

Stop and start again. Your data stays in the `pgdata` volume:

```
docker compose down
docker compose up -d
```

`docker compose down -v` deletes the volume and all data.

## Notes

- The gateway answers only on this machine (`127.0.0.1:8787`). To reach it from other machines, put a proxy in front. See [vm.md](vm.md).
- When you stop the container, the gateway finishes open requests for up to 25 seconds. The compose file gives it 30.
- Postgres must be a normal connection. If it sits behind a transaction-mode pooler such as PgBouncer, add `?pgbouncer=true` to `DATABASE_URL`. The gateway then turns off prepared statements and removes that value from the URL.
