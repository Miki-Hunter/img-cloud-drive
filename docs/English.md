# Cloud Drive 2.0

[中文](../README.md) · [Operations guide in Chinese](Operations.md) · [API](API.md)

Cloud Drive is a self-hosted media library with a Vue 3 interface, a local SQLite server and a Cloudflare Pages deployment option. Both use the same API and permission checks.

![Gallery](images/gallery.png)

## Local setup

Use Node.js 24 and npm. From the repository root run the following commands.

```sh
npm ci --prefix backend
npm ci --prefix frontend
npm run build --prefix frontend
npm start --prefix backend
```

Open [the gallery](http://127.0.0.1:3000/) and sign in as `admin`. The first local start prints a generated password once if `ADMIN_PASSWORD` is unset. Keep it safe. A fixed `JWT_SECRET` preserves sessions across restarts. Production requires both variables. The default listen address is `127.0.0.1`. Use a TLS reverse proxy for remote access.

## Working with files

Drag files or paste images, select a destination and start the queue. You can cancel and retry individual items. Use Ctrl or Command + K to search, arrow keys to move between items and Escape to exit the preview. Public items support direct URLs, Markdown, HTML and BBCode.

All administrators can see private files. Private folders hide their entire subtree. A file moved out of a private folder stays private until an administrator explicitly publishes it. Changing a folder back to public exposes files that were hidden solely by that folder. Deleting a file leaves upload logs and Telegram channel messages intact.

## Cloudflare Pages

Build from the repository root with `npm ci --prefix frontend && npm run build --prefix frontend`. Set the output to `frontend/dist`. Bind D1 as `DB`, apply `cf-worker/schema.sql` to that database and configure `JWT_SECRET` and `ADMIN_PASSWORD` as production secrets. Set the Bot token and channel in settings or supply `TG_BOT_TOKEN` and `TG_CHAT_ID`. Enable Telegram storage in settings. Cloud uploads require Telegram and are limited to 20 MB. Local storage accepts up to 50 MB.

## Upgrading

Stop writes and back up the database and uploads together. Old Windows deployments may have stored both in the repository root. Set `DB_PATH` and `UPLOAD_DIR` to their absolute paths if needed. Never replace your existing data with the contents of a release archive. Existing sessions expire and old D1 password records are upgraded on successful login. Restoring an older application may also require the pre-upgrade database. See [Operations](Operations.md) for details.

Run `npm test --prefix backend` for HTTP integration tests. Install the Worker test dependencies with `npm ci --prefix cf-worker` and run `npm test --prefix cf-worker`. After building the frontend, use `npm run test:browser --prefix backend` with Google Chrome installed.
