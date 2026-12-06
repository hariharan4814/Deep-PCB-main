# PCB Inspector — frontend

Frontend for the PCB Fault Detection Dashboard. It talks directly to the existing Django REST
backend: there is no second backend, no stand-in database and no mock data in the application.

## 1. Configure the API address

The frontend reads one setting, `VITE_API_BASE_URL`, from `.env`:

```
VITE_API_BASE_URL=http://127.0.0.1:8000/api/v1
```

- `.env.example` holds the default. Copy it to `.env` (or `.env.local`) and edit the value.
- A trailing slash is optional; URLs are normalised in `src/lib/api/config.ts`.
- Restart the dev server after changing it. A production build bakes the value in at build time.
- Never put passwords or tokens in this file. Tokens live only in browser memory.

## 2. Run the frontend locally against Django

1. Start the backend: `python manage.py runserver 127.0.0.1:8000`
2. In this folder: `npm install` (or `bun install`), then `npm run dev`
3. Open the address the dev server prints, for example `http://localhost:8080`
4. Register an account, sign in, and upload a board photograph

Tests: `npm test`. Mocked API responses exist only under `src/test/`.

## 3. Allow the frontend origin in CORS

The browser blocks API calls unless the backend lists the **exact** origin of the page
(scheme + host + port, no trailing slash, no path). In the Django settings:

```python
CORS_ALLOWED_ORIGINS = [
    "http://localhost:8080",     # local dev server, if you open it as localhost
    "http://127.0.0.1:8080",     # a different origin from localhost: list it too if you use it
    # "https://your-preview-or-published-address",  # hosted frontend, if used
]
```

The API uses the `Authorization` header (no cookies), so `Authorization` and `Content-Type`
must be allowed request headers. `django-cors-headers` allows both by default.

If a request fails, the app shows the API address it tried and the origin that must be allowed.

## 4. Why a hosted HTTPS frontend may need an HTTPS backend

A frontend opened from a hosted `https://` address runs in the visitor's browser, and browsers
restrict what such a page may call:

- **Mixed content** — an HTTPS page is generally not allowed to call a plain `http://` API.
- **Local network access** — a public website calling `127.0.0.1` or a LAN address may be
  blocked or need explicit permission, and it only ever reaches the machine the browser runs on.
- **Other devices** — `127.0.0.1` means "this device", so it never reaches your laptop from a
  phone or another computer.

So for the hosted preview or a published site, give the backend a reachable `https://` address
(a deployed server or an HTTPS tunnel to your laptop), set `VITE_API_BASE_URL` to it, and add the
hosted frontend's origin to `CORS_ALLOWED_ORIGINS`. For a demonstration on one laptop, running
both frontend and backend locally (section 2) is the simplest route.

## How the code is organised

| Area                                                   | Location                                                |
| ------------------------------------------------------ | ------------------------------------------------------- |
| API configuration, client, token refresh, errors       | `src/lib/api/`                                          |
| Inspection types, status and label utilities, geometry | `src/lib/inspections/`                                  |
| Authentication provider, guards, forms                 | `src/features/auth/`                                    |
| Upload, image viewer, detections, history table        | `src/features/inspections/`                             |
| Layout and shared components                           | `src/components/layout/`, `src/components/common/`      |
| Pages                                                  | `src/routes/` (signed-in pages under `_authenticated/`) |

## Behaviour worth knowing

- Access and refresh tokens are kept in memory only. Reloading the page or signing out ends the
  session; sign-out is client-side because the backend has no logout endpoint.
- An expired access token is refreshed once (concurrent requests share one refresh) and the
  original request is retried once. If the refresh is rejected, the session ends.
- Upload and analysis are separate requests. After a timeout or dropped connection during
  analysis the app reads the inspection's saved status; it never re-runs automatically.
- Protected images are fetched with the `Authorization` header and shown from Blob URLs, which
  are revoked when replaced. Tokens are never placed in URLs.
- The health indicator reflects `/health/` (API and database), not whether a model is loaded.
