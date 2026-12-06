<!-- LOVABLE:BEGIN -->

> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.

<!-- LOVABLE:END -->

## Project rules

- Frontend only: all data comes from the user's Django REST API via `src/lib/api/`. Never add Lovable Cloud/Supabase, server functions for app data, or mock data outside `src/test/`. Why: the backend already exists and results must be real.
- API base URL comes only from `VITE_API_BASE_URL` through `src/lib/api/config.ts` (`buildApiUrl`); components never hardcode API URLs. Why: one place to repoint the backend.
- Tokens live only in the in-memory `session` module (`src/lib/api/session.ts`); never in storage, cookies, URLs or source. Why: user requirement; reload must sign out.
- All requests go through `apiFetch`/`apiJson`/`apiBlob` (shared single refresh, one retry on 401). Never auto-retry `runInspection` after a network/timeout error: fetch the inspection status instead. Why: the run endpoint is synchronous and may still be running.
- Signed-in pages live under `src/routes/_authenticated/` and load data with `useQuery` in components (not route loaders). Why: the session exists only in browser memory, so SSR always redirects to `/login` and loaders have nothing to fetch.
- Feature components that tests render (`LoginForm`, `RegisterForm`, `UploadForm`, `InspectionDetailView`, `ImageViewer`, `DetectionList`) take navigation as props/slots and must not import router `Link`. Why: they are tested without a router.
- Protected images are loaded only with `useProtectedImage` (Blob + object URL, revoked on change/unmount); never `<img src>` to an API URL. Why: `<img>` cannot send the bearer token.
- Bounding boxes are SVG in a `viewBox` of `inspection.width × inspection.height` inside the same sized stage as the image, and only on the original image. Why: keeps boxes aligned under resize/zoom/pan and avoids double boxes on the annotated image.
- Display labels, status tones and fixed wording (zero-detection, model-unavailable) come from `src/lib/inspections/status.ts`; API requests use canonical values. Why: wording is a requirement and is tested.
- Light-only UI; colours are oklch tokens in `src/styles.css` (status tones, defect colours). Every status/review/defect indicator pairs colour with an icon or text. Why: accessibility requirement.
- Public pages (`/`, `/login`, `/register`) carry the decorative work: photos in `src/assets/` rendered as `<img>` (hero `fetchPriority="high"`, others lazy), SVG artwork in `src/features/landing/`, CSS-only animations defined in `src/styles.css`. Every animated element has `data-anim` so the reduced-motion rule can switch it off. Why: no JS animation library, SSR-safe, accessible.
- Landing copy describes only what the app does; no accuracy figures, counts or testimonials, and illustrations are labelled as illustrations. Why: honesty rules for this project.
- Pointer effects come from the single listener in `src/components/effects/PointerEffects.tsx`, which only sets CSS variables on `[data-spotlight]`, `[data-pointer-glow]` and `[data-tilt]`; hover/pointer styles are the `hover-lift`, `spotlight`, `pointer-glow`, `tilt`, `btn-shine` utilities in `src/styles.css` (transform/opacity only). Never add per-component mousemove handlers or React state for pointer position. Why: keeps effects off the main thread and cheap.
- `RouteProgress` reflects the router's real navigation state with a short linger; never add artificial delays before showing a page. Why: loading feedback must not slow the app.
