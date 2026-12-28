# Run and update your gateway

**Already deployed?** Keep the existing service, database and encryption key. The installation instructions for creating a database or generating a key are for new installations.

## Use your own address

A custom domain is optional. Start with your host's HTTPS address. For a domain you control, such as `gateway.example.com`, check existing DNS records before changing anything.

- **Cloudflare Workers** — Select the existing Worker, then **Settings → Domains & Routes → Add → Custom Domain**. Follow [Cloudflare’s custom domain guide](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). Keep the binding in your deployment configuration if you manage routes there.
- **Docker on a server** — Keep the container bound to localhost and route HTTPS through your [reverse proxy](hosts/vm.md).
- **Other hosts** — Use the existing service's domain settings and follow the [host guide](hosts/).

Verify the certificate and `GET /healthz` before switching clients. Set the public address used for email links in Settings or `PUBLIC_URL`. Check sign-in provider callback URLs if you use [single sign-on](sign-in.md). Keep the old address available until sign-in and one real app call work.

| Where | Example |
| --- | --- |
| Public address | `https://gateway.example.com` |
| Dashboard | `https://gateway.example.com/admin` |
| Direct usage reports | `POST https://gateway.example.com/v1/usage` |
| Optional routed chat client base URL | `https://gateway.example.com/v1` |

## Link from your admin dashboard

Add an **OpenGateway ↗** link in the staff navigation. Read the URL from trusted deployment settings. Restrict the link to authorized staff and keep OpenGateway's own login enabled. A link does not grant access.

```html
<a href="https://gateway.example.com/admin" target="_blank" rel="noopener noreferrer">OpenGateway ↗</a>
```

Never include a token, session or password in the URL. Test both the authorized view and an unauthorized account. Confirm an unauthenticated visit still requires sign-in.

## Upgrade an existing installation

**Using a coding agent?** [Copy the update prompt](../SETUP_PROMPT.md#3-update-opengateway) into your existing OpenGateway deployment project.

OpenGateway does not install new releases itself. Your host may already deploy connected branches automatically. Check its triggers before pushing.

1. **Prepare.** Record the running commit or deployment ID. Read the [changelog](../CHANGELOG.md) and review migrations between versions. Back up the database and confirm you can recover the matching master key or key-store configuration. Keep secrets out of Git. Save a copy of your deployment configuration.
2. **Test.** Check out the intended release or reviewed commit in a separate working tree. Keep local changes. Run `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm typecheck` and `pnpm build` from the repository root. Test migrations against isolated data first.
3. **Update the same service.** Follow the appropriate path below. Preserve storage, secret bindings, scheduled jobs, domains, sender and sign-in configuration.
4. **Verify.** Check `/healthz` returns HTTP 200 and `{"ok":true}`. Sign in at `/admin`. Check existing apps, history and limits. If asked to create a first owner, stop and verify the database binding. Check scheduled jobs and [verify one report](integrating.md#3-verify-a-real-app-request) or [a routed request](routing.md#3-verify-a-real-app-request) with approval for any cost.
5. **If verification fails**, pause rollout. Redeploy the previous build if it supports the current schema. Rolling back code does not restore database contents. If a data restore is necessary, plan for writes since the backup and get approval before restoring.

### Docker Compose

Use the updated source in your existing checkout after review. In its original `deploy/` directory, with the same Compose project name, volume and private `.env`, run:

```sh
docker compose up -d --build gateway
docker compose ps
```

Do not run `docker compose down -v`. It deletes the database volume.

### Cloudflare Workers

If you used the guided installer, back up `.wrangler/opengateway.json` privately and run `pnpm deploy:cloudflare` after updating and installing dependencies. Keep the existing Worker, D1 and sender settings. Check the generated config against any new release requirements. Do not rerun the first-install helper.

For manual deployments, use the same account, Worker name, environment and D1 database ID. The repository’s default configuration has a placeholder ID. Compare the deployed bindings with your deployment config, including any custom domain and email binding. Never create a second database for an upgrade.

For a manual deployment with your existing configuration, build the dashboard first, then check the bundle. Substitute the path to your actual Wrangler configuration.

```sh
pnpm --filter @ai-gateway/dashboard build
pnpm exec wrangler deploy --config ./wrangler.jsonc --keep-vars --dry-run
```

Check the target and bindings. After approval, run the same deploy command without `--dry-run`. `--keep-vars` preserves dashboard variables. It does not replace a missing resource binding. With a managed build pipeline, release the reviewed revision through that pipeline instead.

[Cloudflare installation details](hosts/cloudflare.md) · [Production checklist](first-real-run.md)
