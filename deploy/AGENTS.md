# Deploy

Setting up and running a copy is in `README.md`.

- Moblin's WebSocket and the pages' server-sent events go through the `caddy` service and `frontend/Caddyfile`, so a routing change has to keep WebSocket upgrades working and must not buffer responses.
- AI apps look for the sign in at `/.well-known/oauth-authorization-server/api` and `/.well-known/oauth-protected-resource/api/mcp`, at the root of the domain and not under `/api`, so `frontend/Caddyfile` sends those two to the backend.
- The database is in WAL mode, so the latest writes may only be in `database.sqlite-wal`. That is why a backup needs the backend stopped.
- `.env` is a real copy's secrets and is ignored by git. What others should see goes in `.env.example`.
- With `STORAGE_DIR` the stored files are next to the database in `data/`, and a place's picture is a link to one of them, so a backup or a move of the database without `data/storage` leaves places with pictures that are gone.
