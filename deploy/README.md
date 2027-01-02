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
`data/database.sqlite` and the uploaded banner images are in `data/storage`; stop
the backend before copying both for a backup, and always keep them together.

A copy set up before `STORAGE` was in `docker-compose.yml` keeps the images in the
database. Fetching `docker-compose.yml` again moves them to `data/storage` at the
next start. They can't be moved back, so copy the database first. Never start the
backend with another database and the same storage: it removes the images its
database does not know.

## S3

The banner images can be kept in an S3 bucket, on AWS or anything compatible with it,
instead of in `data/storage`. Create a private bucket and an access key that may list
the bucket and read, write and delete its objects, and set in `.env`:

```dotenv
STORAGE=s3://my-bucket/moblin-cloud
S3_REGION=eu-north-1
S3_ACCESS_KEY_ID=...
S3_SECRET_ACCESS_KEY=...
```

Also set `S3_ENDPOINT` to the URL of the S3 API when it is not AWS, without the
bucket. `S3_REGION` is then what the provider says, like `auto` for Cloudflare R2.

- The part after the bucket is optional. Two copies of Moblin Cloud sharing a bucket
  need different ones, or each removes the other's images when it starts.
- Images still in the database move to the bucket at the next start. Those in
  `data/storage` don't, so copy them with the backend stopped, for example with
  `aws s3 sync data/storage s3://my-bucket/moblin-cloud`. Until then those banners are
  not shown.
- Back up the bucket together with the database, and never start the backend with
  another database and the same bucket and prefix.
- The backend does not start when S3 refuses it, for example for a wrong key, but it
  does when S3 can't be reached. Banners then can't be shown or uploaded until it can.
- A copy set up before `.env` could change `STORAGE` has to fetch `docker-compose.yml`
  again with the command above.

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

The travels maps show OpenStreetMap's data, fetched as vector tiles from
https://tiles.openfreemap.org. Every viewer's browser fetches them from that
server, which sees their IP address. It is free and has no request limits, but
also no guarantees, see https://openfreemap.org.

The maps need a browser with WebGL 2. The small still maps in the dashboard are image
tiles from https://tile.openstreetmap.org. Those servers are free but only for modest
traffic, see https://operations.osmfoundation.org/policies/tiles/.

Set `MAP_TILES_URL` to use the image tiles of a tile provider or your own tile
server for every map, with `{z}`, `{x}` and `{y}` where the zoom and tile numbers
go:

```dotenv
MAP_TILES_URL=https://tiles.example.com/{z}/{x}/{y}.png
```

Those tiles are credited “© OpenStreetMap contributors” unless
`MAP_TILES_ATTRIBUTION` says what to show instead, as plain text. Run `docker compose up -d frontend` after
changing them.

The search for a place in the dashboard's Map section always asks OpenStreetMap's
search at https://nominatim.openstreetmap.org from the streamer's browser, whatever
the tiles are. Viewers' browsers never do.

## Integrations

Everything is optional, but nobody can sign in without Twitch, Kick or Google.

- Twitch: create an application at https://dev.twitch.tv/console with the
  OAuth redirect URL `https://example.com/api/auth/twitch/callback`, and set
  `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET`.
- Kick: the same at https://kick.com/settings/developer with
  `https://example.com/api/auth/kick/callback`, and `KICK_CLIENT_ID` and
  `KICK_CLIENT_SECRET`.
- Google: create an OAuth client of the type web application at
  https://console.cloud.google.com/auth/clients with the authorized redirect URI
  `https://example.com/api/auth/google/callback`, publish the app under Audience
  so not only its test users can sign in, and set `GOOGLE_CLIENT_ID` and
  `GOOGLE_CLIENT_SECRET`. It is only a way to sign in: a page needs a linked
  Twitch or Kick account for assistants and free tips for subscribers.
- PayPal: a PayPal partner REST app, with `PAYPAL_CLIENT_ID`,
  `PAYPAL_CLIENT_SECRET` and the partner's merchant ID as `PAYPAL_PARTNER_ID`;
  `PAYPAL_ATTRIBUTION_ID` is the partner's BN code. Subscribe a webhook at
  `https://example.com/api/paypal/webhooks` to `MERCHANT.ONBOARDING.COMPLETED`
  and `MERCHANT.PARTNER-CONSENT.REVOKED` and set `PAYPAL_WEBHOOK_ID` to its ID.
  `PAYPAL_SANDBOX=true` uses PayPal's sandbox.
- Stripe: a Stripe Connect platform, with `STRIPE_SECRET_KEY` and
  `STRIPE_PUBLISHABLE_KEY`. A test mode key takes test payments.
- `ADMINS`: comma separated `twitch:<Twitch user ID>`, `kick:<Kick user ID>`
  or `google:<Google user ID>` (a bare ID is a Twitch one) of the accounts that see the admin page. The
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
