# Deploy

Runs your own copy of Moblin Cloud and its backend on one server with Docker
Compose, from the published images: the backend, the frontend in Caddy,
which serves the site on plain HTTP and proxies `/api` to the backend at
`BACKEND_HOST` (`backend:8080` by default), and
in front of them the stock Caddy image, which gets the certificate from Let's
Encrypt and serves HTTPS.

## Server

Point a domain, for example `example.com`, at the server and open ports 80
and 443. Then, on the server:

```
mkdir moblin-cloud && cd moblin-cloud
curl -O https://raw.githubusercontent.com/eerimoq/moblin_cloud/main/deploy/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/eerimoq/moblin_cloud/main/deploy/.env.example
mkdir data
sudo chown 65532:65532 data
```

Fill in `.env`: the domain, and uncomment `SESSION_SECRET` and set it to the
output of `openssl rand -hex 32`, without which everyone is signed out when
the backend restarts. Uncomment the integrations you set up below. Without
`VERSION` the latest images are used.

## HTTPS

The `caddy` service terminates TLS: on the first start it gets a certificate
for `DOMAIN` from Let's Encrypt, which needs ports 80 and 443 reachable from
the internet, and then renews it, redirects HTTP to HTTPS and forwards
everything to the frontend. The certificates are kept in the `caddy` volume.

To terminate TLS in a reverse proxy already running on the server instead,
remove the `caddy` service, publish the frontend with `ports: ["127.0.0.1:8080:80"]`
and forward the domain to `http://127.0.0.1:8080`. The proxy has to pass
WebSocket upgrades (Moblin connects to `/api/remote-control/streamer/`) and
must not buffer responses, since the dashboard, the tip page and the device
page are server-sent event streams.

## Start

```
docker compose up -d
```

Update with `docker compose pull && docker compose up -d`. The database is
`data/database.sqlite`; stop the backend before copying it for a backup. With
`STORAGE_DIR=/data/storage` the files in `data/storage` belong to the same
backup.

## Landing page

`LANDING_PAGE=compact` in `.env` replaces the default landing page with a compact
sign in page. `INSTANCE_NAME` shows “Moblin Cloud — name” in the header and on
the compact page.

```dotenv
LANDING_PAGE=compact
INSTANCE_NAME=My workspace
```

The frontend writes them to `config.js` when it starts, so run
`docker compose up -d frontend` after editing them in `.env`. A plain
`docker compose up -d` also recreates the backend, since it reads `.env` too,
which disconnects every Moblin. Browsers load `config.js`, so keep secrets out of
it. The name is not escaped, so a `"` or `\` in it blanks every page. Put a name
with `#` or `$` in single quotes. A copy set up before these options existed has
to fetch `docker-compose.yml` again with the command above.

## Map

Each streamer's map shows OpenStreetMap's streets, fetched as map tiles from
https://tile.openstreetmap.org. Every viewer's browser fetches them from that
server, which sees their IP address. Those servers are free but only for modest
traffic, see https://operations.osmfoundation.org/policies/tiles/, so a busy copy
should set `MAP_TILES_URL` to the address of a tile provider or its own tile
server, with `{z}`, `{x}` and `{y}` where the zoom and tile numbers go:

```dotenv
MAP_TILES_URL=https://tiles.example.com/{z}/{x}/{y}.png
```

The map credits “© OpenStreetMap contributors” unless `MAP_TILES_ATTRIBUTION` says
what to show instead, as plain text. Run `docker compose up -d frontend` after
changing them.

The search for a place in the dashboard's Map section always asks OpenStreetMap's
search at https://nominatim.openstreetmap.org from the streamer's browser, whatever
the tiles are. Viewers' browsers never do.

## Integrations

Everything is optional, but nobody can sign in without Twitch or Kick.

- Twitch: create an application at https://dev.twitch.tv/console with the
  OAuth redirect URL `https://example.com/api/auth/twitch/callback`, and set
  `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`.
- Twitch extension: to show streamers' travels in a panel on their channels,
  create a Panel and Mobile extension in the same console, build its files
  with `BACKEND_URL=https://example.com/api FRONTEND_URL=https://example.com just extension`
  and upload `frontend/extension/moblin-travels.zip`, with
  `extension/panel.html` as the panel and mobile viewer paths. Allow
  `https://example.com` under URL fetching domains and the map tiles' host
  (`https://tile.openstreetmap.org` unless `MAP_TILES_URL` is set) under image
  domains, and set `TWITCH_EXTENSION_CLIENT_ID` to the extension's client ID.
- Kick: the same at https://kick.com/settings/developer with
  `https://example.com/api/auth/kick/callback`, and `KICK_CLIENT_ID` and
  `KICK_CLIENT_SECRET`.
- PayPal: a PayPal partner REST app, with `PAYPAL_CLIENT_ID`,
  `PAYPAL_CLIENT_SECRET` and the partner's merchant ID as `PAYPAL_PARTNER_ID`;
  `PAYPAL_ATTRIBUTION_ID` is the partner's BN code. Subscribe a webhook at
  `https://example.com/api/paypal/webhooks` to `MERCHANT.ONBOARDING.COMPLETED`
  and `MERCHANT.PARTNER-CONSENT.REVOKED` and set `PAYPAL_WEBHOOK_ID` to its ID.
  `PAYPAL_SANDBOX=true` uses PayPal's sandbox.
- Stripe: a Stripe Connect platform, with `STRIPE_SECRET_KEY` and
  `STRIPE_PUBLISHABLE_KEY`. A test mode key takes test payments.
- Storage: where the backend keeps files outside its database, which anyone
  can read. Either `STORAGE_DIR=/data/storage`, a directory next to the database
  that the backend serves itself, or a bucket in an S3 compatible storage whose
  objects anyone can read, like Cloudflare R2 with a public domain: set
  `STORAGE_S3_URL` to the storage's S3 address, `STORAGE_S3_BUCKET`,
  `STORAGE_S3_ACCESS_KEY_ID` and `STORAGE_S3_SECRET_ACCESS_KEY` of a key that
  may put and delete objects, and `STORAGE_URL` to the address the bucket's
  objects are read at. `STORAGE_S3_REGION` is `auto` unless the storage needs
  one. Without a storage Moblin can't send a picture for a place.
- `ADMINS`: comma separated `twitch:<Twitch user ID>` or `kick:<Kick user ID>`
  (a bare ID is a Twitch one) of the accounts that see the admin page. The
  admin page makes accounts premium, admins included, verifies and bans accounts and can
  limit sign in to the accounts an admin allows. `PREMIUM_ACCOUNTS` is deprecated and
  ignored.

Every setting is an environment variable in `.env`; the backend lists them
all with their defaults:

```
docker compose run --rm backend --help
```

Moblin connects to `https://cloud-api.moblin.app`, so a Moblin has to be built
with `MOBLIN_CLOUD_API_URL` set to `https://example.com/api` to connect to your
copy.
