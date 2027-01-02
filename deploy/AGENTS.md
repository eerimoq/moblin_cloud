# Deploy

Setting up and running a copy is in `README.md`.

- Moblin's WebSocket and the pages' server-sent events go through the `caddy` service and `frontend/Caddyfile`, so a routing change has to keep WebSocket upgrades working and must not buffer responses.
- AI apps look for the sign in at `/.well-known/oauth-authorization-server/api` and `/.well-known/oauth-protected-resource/api/mcp`, at the root of the domain and not under `/api`, so `frontend/Caddyfile` sends those two to the backend.
- The database is in WAL mode, so the latest writes may only be in `database.sqlite-wal`. That is why a backup needs the backend stopped.
- `data/storage` holds files the database only names, and the backend removes the ones its database does not know at start, so the two are copied and restored together. The same goes for the bucket when `STORAGE` is an `s3://` one.
- `.env` is a real copy's secrets and is ignored by git. What others should see goes in `.env.example`.
