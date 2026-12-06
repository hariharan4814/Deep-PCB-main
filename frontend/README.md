# PCB Inspector — Frontend

React + TanStack Start frontend for **AI-Based Visual Inspection and Defect Localization for Printed Circuit Boards**, integrated directly with the Django REST backend (`../backend/`).

## Local Same-Origin Setup

`vite.config.ts` serves the app on `http://127.0.0.1:8080` and proxies `/api`, `/media`, and `/static` to Django at `http://127.0.0.1:8000` (with `changeOrigin: false` so host, CSRF, and media URLs stay same-origin).

`.env` / `.env.example`:

```dotenv
VITE_API_BASE_URL=/api
VITE_BACKEND_ORIGIN=http://127.0.0.1:8000
```

## Run Locally Against Django

From the repository root (`C:\Users\bsanj\Desktop\Deep-PCB-main`):

1. Create a reviewer account once (choose your own password):
   ```powershell
   & .\backend\.venv\Scripts\python.exe backend\manage.py createsuperuser --username reviewer
   ```
2. Start Django in PowerShell Window 1:
   ```powershell
   & .\backend\.venv\Scripts\python.exe backend\manage.py runserver 127.0.0.1:8000 --noreload
   ```
3. Start React in PowerShell Window 2:
   ```powershell
   Set-Location frontend; npm run dev
   ```
4. Open `http://127.0.0.1:8080/` and sign in with your Django reviewer credentials.

## Verification Scripts

From `frontend/`:

- `npm run typecheck` — TypeScript check (`tsc --noEmit`)
- `npm test` — Vitest unit/component suite (mocked API responses live only under `src/test/`)
- `npm run lint` — ESLint + Prettier check
- `npm run build` — Production Vite + Nitro SSR/client build

## Key Architecture

- **Authentication & CSRF (`src/lib/api/`):** Uses Django session cookies (`credentials: "include"`), `/api/session/` bootstrap and refresh restoration, rotated `X-CSRFToken` from `/api/session/login/`, and `/api/session/logout/`.
- **Detector Selection & Upload (`src/features/inspections/UploadForm.tsx`):** Defaults to `keras` (`KerasCV`, 640 × 640 JPEG), displays live availability for both `keras` and `ultralytics`, attaches optional aligned `reference_image` and `batch_id`, and sends exact file bytes via `FormData` without resizing or auto-retrying timeouts.
- **Overlay, Paired Zoom & Review (`src/features/inspections/`):** Renders native-pixel `[x_min, y_min, x_max, y_max]` SVG boxes over `display_image_url`, synchronizes box/table selection, crops tested and aligned-reference regions on `<canvas>`, submits `confirmed`/`rejected`/`corrected` reviews with comments while preserving original predictions, and links to Django's authenticated `/api/inspections/{id}/report/`.
