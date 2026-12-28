# The `gw` command line tool

`gw` is a terminal tool for an engineer who calls the gateway, not for an admin running the dashboard. It signs you in, makes a short-lived gateway token, looks up models and tiers, and reports your local coding-agent usage. It needs Node 22 or newer and has no other dependencies. Its own README is `packages/cli/README.md`.

## Install

From a checkout of the repository:

```
pnpm install
pnpm --filter @ai-gateway/cli build
node packages/cli/dist/bin.js --help
```

The package has a `bin` entry named `gw`. Run `pnpm link` in `packages/cli` to get the `gw` command on your path. The examples below use `gw`.

## Commands

| Command | What it does | Example |
|---|---|---|
| `gw login --url <url>` | Sign in with a code you approve in the browser. | `gw login --url https://gateway.example.com` |
| `gw whoami` | Show who you are signed in as, and your grant. | `gw whoami` |
| `gw logout` | Delete the saved session on this machine. | `gw logout` |
| `gw token` | Make a gateway token and print it, for use in `Authorization: Bearer`. | `gw token --namespace billing.* --tier fast-cheap --ttl 8h` |
| `gw models` | List the models your grant can use now. | `gw models --json` |
| `gw tiers` | Show each tier, the model it routes to now, and its fallbacks. | `gw tiers --namespace billing.invoice-summary` |
| `gw usage import` | Send local Claude Code / Codex usage to the gateway. | `gw usage import --since 2026-11-01` |

Add `--help` to any command for its full options, and `--json` to `token`, `models`, `tiers`, or `usage import --dry-run` for machine-readable output.

## Sign in

```
gw login --url https://gateway.example.com
```

Expected output, on standard error:

```
Your code: BYYC7X2V
Open this address, type this code, and approve the sign-in if it matches this terminal:
  https://gateway.example.com/admin/cli
Waiting for approval...
Signed in as dev@example.com.
```

The tool opens the address in your browser. Sign in there if you are not signed in, type the code from your terminal into the page, and click Approve. The address has no code in it on purpose: someone who sends you a link cannot make you approve their sign-in by accident. The page shows how long ago the request was made. Do not approve a code you did not start yourself. You get 10 wrong tries per 10 minutes. There is no local web server, so this works over SSH and in containers. Add `--no-browser` to print the address and not open it. Then open it on any machine.

The tool opens only an address on the gateway's own host, and it starts the browser without a shell. It refuses an `http://` OpenGateway URL unless the host is `localhost`, `127.0.0.1`, or `[::1]`, because the session would cross the network in clear text. `--insecure-http` overrides this. Avoid it.

The request lasts 10 minutes. The CLI session lasts 12 hours and has your role. It is saved in a file only you can read: `$XDG_CONFIG_HOME/ai-gateway/session.json`, or `~/.config/ai-gateway/session.json`, or `%APPDATA%\ai-gateway\session.json` on Windows. The tool never prints it.

```
gw whoami
```

```
Gateway:     https://gateway.example.com
User:        dev@example.com (Dev)
Role:        admin
Session ends: 2026-11-19T04:09:55.235Z
Grant:       namespaces dev.*, billing.*; tiers all; tokens last up to 12 hours
```

```
gw logout
```

deletes the saved session on this machine.

If `gw login` says "The sign-in request ended before it was approved", the 10 minutes ran out. Run it again.

## Get a gateway token

```
export GW_TOKEN=$(gw token --namespace 'billing.*' --tier fast-cheap --ttl 8h)
```

`gw token` prints the token and a newline on standard output, and nothing else. Messages go to standard error, so the line above works in a script. Use `--json` to get `{ "token": "gw_...", "expiresAt": ... }`.

The token's limits come from your **grant**: which namespaces and tiers you may ask for, and the longest lifetime. An admin sets grants. See "Users and roles" in [configuration.md](configuration.md). A request outside your grant fails with a message that names what you may ask for.

Use the token in a call:

```
curl https://gateway.example.com/v1/run -H "Authorization: Bearer $GW_TOKEN" ...
```

See [envelope.md](envelope.md). You can also pass a function that runs `gw token` to the TypeScript or Python helper, so each long job gets a fresh token.

## Models and tiers

```
gw models
```

```
ID                PROVIDER  CONTEXT  INPUT  OUTPUT  FREE
free              -         -        -      -        no
cheapest          -         -        -      -        no
fast-cheap        -         -        -      -        no
fast-smart        -         -        -      -        no
smartest          -         -        -      -        no
fake/echo         fake      8000     1      2        no
fake/fail-always  fake      8000     0.1    0.1      no
```

The rows with no provider are the tiers themselves (`free`, `cheapest`, and so on): the gateway lists them first, so an app that only has a "model" box can offer a tier the same way it offers a model.

```
gw tiers --namespace dev.test
```

```
TIER        MODEL             FALLBACKS
free        none              none
cheapest    fake/echo         fake/fail-always
fast-cheap  fake/fail-always  fake/echo
fast-smart  none              none
smartest    fake/echo         fake/fail-always
```

Prices are USD per million tokens. Add `--json` for JSON. These commands make a short-lived token from your grant for the call, so you do not need `gw token` first.

## Report local agent usage

```
gw usage import --dry-run
gw usage import --since 2026-11-01
gw usage import --from-file ccusage-claude.json --tool claude
```

Expected from the last command:

```
Found 1 days, 1 rows, $0.42 reported cost, 0 skipped (a needed field was missing).
Sent. The gateway stored 1, replaced 0.
```

See [local-usage.md](local-usage.md) for what is sent and how it is shown.

## Three common jobs

**See which models and tiers you may use:**

```
gw login --url https://gateway.example.com
gw models
gw tiers --namespace billing.invoice-summary
```

**Run a prompt:**

```
export GW_TOKEN=$(gw token --namespace billing.invoice-summary --tier fast-cheap)
curl https://gateway.example.com/v1/chat/completions \
  -H "Authorization: Bearer $GW_TOKEN" -H "Content-Type: application/json" \
  -H "X-GW-Tier: fast-cheap" \
  -d '{"model":"ignored","messages":[{"role":"user","content":"Say hi in five words."}]}'
```

**Report and check your own local coding-agent usage:**

```
gw usage import --dry-run
gw usage import
```

## Exit codes

| Code | Meaning |
|---|---|
| 0 | Done. |
| 1 | Failed. The message says why and what to do. |
| 2 | Wrong command line. |

## When it does not work

| What you see | Fix |
|---|---|
| `You are not signed in.` | Run `gw login --url <OpenGateway URL>`. The session lasts 12 hours. |
| The code never gets approved | Open the address in a browser where you are signed in. Compare the codes. |
| `rate_limited` on login | The gateway allows 20 new sign-in requests a minute. Wait a minute. |
| A token request is refused | The namespace, tier, or lifetime is outside your grant. `gw whoami` shows the grant. |

The commands above, including the built `dist/bin.js`, were run against a local gateway with the fake provider and matched the output shown.
