# AI-Based PCB Defect Detection and Quality Inspection System

Django + Django REST Framework + SQLite, with a small HTML verification interface. All new application code is in `backend/`. The original Streamlit application, scripts, model archive, documentation and license remain intact.

**Two explicit detector options:** Ultralytics remains the default and correctly returns **HTTP 503 `model_unavailable`** because this checkout has no PCB-trained `.pt` checkpoint. The existing `models/pcb_yolov8_detector.keras` now works as a separately selected **KerasCV** detector for **640 × 640 JPEG** tested images. Its real standalone/API parity passed on three samples, with zero coordinate/confidence differences. It does not establish Ultralytics equivalence or dataset accuracy. See [Keras results, isolated-environment setup and exact commands](../experiments/keras_cpu/README.md). The [original Ultralytics verification record](verification/REPORT.md) remains intact.

## Windows 11 setup

Run these commands in **PowerShell from the repository root**. Python 3.12 must be on PATH; this laptop's working executable is `C:\Users\bsanj\AppData\Local\Programs\Python\Python312\python.exe`. Its `py` launcher did not list an interpreter, so these instructions use `python` directly. No activation or execution-policy changes are needed.

```powershell
Set-Location 'C:\Users\bsanj\Desktop\Deep-PCB-main'
python --version
python -m venv backend\.venv
$pcbPython = Join-Path (Get-Location) 'backend\.venv\Scripts\python.exe'

# Install CPU wheels first; the Radeon GPU is not required.
& $pcbPython -m pip install torch==2.5.1+cpu torchvision==0.20.1+cpu --index-url https://download.pytorch.org/whl/cpu
& $pcbPython -m pip install -r backend\requirements-lock.txt
& $pcbPython -m pip check
& $pcbPython -c "import torch, torchvision, ultralytics; print(torch.__version__, torchvision.__version__, ultralytics.__version__); print('CUDA:', torch.cuda.is_available())"

& $pcbPython backend\manage.py migrate
& $pcbPython backend\manage.py createsuperuser --username reviewer
& $pcbPython backend\manage.py check
& $pcbPython backend\manage.py test inspections
& $pcbPython backend\manage.py runserver 127.0.0.1:8000 --noreload
```

Choose your own reviewer password when prompted. There is no built-in Django password and the original Streamlit demo credentials do not apply. An admin account can create ordinary users in Django Admin; ordinary authenticated users can inspect and review too. Everyone using this local installation shares inspection history.

Open **<http://127.0.0.1:8000/>** and sign in. Login: `/accounts/login/`; admin: `/admin/`; diagnostics: `/api/health/`. In another PowerShell window you can open the browser with `Start-Process 'http://127.0.0.1:8000/'`. Stop the server with Ctrl+C. Use one server process; the service serializes CPU predictions within that process.

The working environment and migrated SQLite database already exist in this workspace. For daily use, only set `$pcbPython` and run `manage.py runserver`. Create your own reviewer account once. Do not install the repository-root `requirements.txt` into this environment: it includes the separate TensorFlow/KerasCV training stack.

`requirements.txt` lists direct pinned dependencies; `requirements-lock.txt` records the tested dependency set, including CPU wheel versions. Python 3.12.0, PyTorch 2.5.1+cpu, torchvision 0.20.1+cpu and Ultralytics 8.3.40 were checked on this Windows laptop. No system Python packages were changed. The original author did not pin an Ultralytics version. Version 8.3.40 is deliberately pinned here because its PIL loader preserves native orientation; the newer version initially inspected applied EXIF rotation internally. Checkpoint compatibility still requires the missing weights.

## Supply the original PCB checkpoint

The original dashboard chooses:

1. `models/final/pcb_fault_detector_best.pt` if it exists.
2. Otherwise the most recently **modified** `models/yolo_runs/*/weights/best.pt`.

The backend follows that order, with an optional `PCB_MODEL_PATH` override. A relative override is resolved against the repository root, not the current shell directory. An explicit invalid override does not fall back silently. The author's README identifies `models/yolo_runs/deeppcb_yolov8n_640-3/weights/best.pt` as the best completed run, but that file is absent. The public repository and releases checked on 5 December 2026 did not provide it or Git LFS retrieval instructions. Obtain that trained checkpoint from the original author or your own copy of that run; no substitute is downloaded.

Once you actually have the file, either set its path:

```powershell
$env:PCB_MODEL_PATH = 'C:\path\to\the-original-PCB-run\weights\best.pt'
& $pcbPython backend\manage.py runserver 127.0.0.1:8000 --noreload
```

Or copy it into the preferred location (the example refuses to overwrite an existing file):

```powershell
New-Item -ItemType Directory -Force models\final | Out-Null
if (Test-Path models\final\pcb_fault_detector_best.pt) { throw 'Preferred model already exists; select it with PCB_MODEL_PATH instead.' }
Copy-Item -LiteralPath 'C:\path\to\the-original-PCB-run\weights\best.pt' -Destination models\final\pcb_fault_detector_best.pt
Remove-Item Env:PCB_MODEL_PATH -ErrorAction SilentlyContinue
```

The path above is a placeholder for the real file; do not rename the `.keras` archive to `.pt`. Health loads the checkpoint on CPU and checks its actual `model.names`. Git LFS pointers, incompatible formats, unreadable files, loader failures and class mappings different from the original dashboard are rejected. API diagnostics do not reveal absolute local paths. Health `available: true` means the checkpoint loaded; it does not certify accuracy or parity.

## Inference contract and storage

The default Ultralytics service reproduces `app/streamlit_app.py:run_detection`:

```python
image = Image.open(uploaded_bytes).convert("RGB")
result = model.predict(source=image, conf=0.25, iou=0.70,
                       imgsz=416, device="cpu", verbose=False)[0]
```

The 416 input-size setting comes from the dashboard's selected default, not the README's 640 CLI example. There is no application-side resize, EXIF transpose, enhancement, re-encoding of the model input, extra NMS, training or threshold adjustment. Ultralytics performs its own ordinary letterbox/preprocessing and NMS. The pinned PIL loader converts RGB to BGR internally; the backend passes the same PIL RGB input as the original app. The reference image never enters prediction.

The local source mapping is `0: open, 1: short, 2: mousebite, 3: spur, 4: copper, 5: pin-hole`. The converter subtracts one from its raw annotation IDs 1–6. **Checkpoint names are still unverified because the `.pt` file is missing.** Predictions and correction choices use the checkpoint names saved for that inspection, after checking compatibility with the dashboard; names are never inferred alphabetically.

Upload flow:

1. Authenticate and validate CSRF. Decode single-frame JPEG/PNG, at most 10 MiB per file, 8 million pixels, and 8192 pixels on either edge. Corrupt and unsupported images fail before an inspection is created. Reference dimensions must equal tested dimensions; alignment must already have been performed by the caller.
2. Preserve the exact uploaded bytes, their SHA-256 hashes, native dimensions and optional batch ID. Save separate PNGs without EXIF **only for display**, preventing browsers from rotating images under the boxes.
3. Create a `processing` inspection, then run lazy, cached CPU inference **outside a database transaction** under a process-local lock.
4. Commit all detections and the `completed` transition in one short SQLite transaction. Failure produces a `failed` inspection with no partially committed detections; the original upload is retained for diagnosis. An interrupted/killed process can leave `processing`, which must not be treated as completed.
5. Append reviews with the authenticated reviewer and timestamp. A corrected class never changes the model's original class, confidence or coordinates. The most recent review is the effective decision; earlier reviews remain visible. Admin records are read-only, and SQLite triggers reject updates to predictions and review content.

`backend/db.sqlite3` stores records. `backend/media/inspections/` stores originals and display images using generated names. `backend/.local-secret` stores an automatically generated development secret; it and the database, media, environment and runtime files are ignored by `backend/.gitignore`. `DJANGO_SECRET_KEY` can supply a secret instead; it is required when `DJANGO_DEBUG=0`. `.env` files are **not automatically loaded**: set environment variables in PowerShell. This is a loopback development app; its media URLs are served directly by Django while DEBUG is on.

## API contract

JSON responses use `{"data": ..., "error": null}` on success. Failures use `{"data": null, "error": {"code": "...", "message": "...", "details": ...}}`; processing failures include the saved failed inspection in `data`. `details` is present for validation/request errors. Timestamps are ISO 8601 with timezone offset. Report responses are HTML.

| Method and URL | Behavior |
|---|---|
| `GET /api/health/` | Public. HTTP 200 for a running backend; `data.detector.available`, `state`, `message`, and `model` distinguish checkpoint availability. Optional `?detector=keras` checks the isolated Keras runtime; default is Ultralytics. A missing model is not a server outage. |
| `GET /api/session/` | Public. Returns `authenticated`, `username`, and a CSRF token; establishes the CSRF cookie. |
| `POST /api/session/login/` | JSON `username`, `password`, cookie and `X-CSRFToken`. Returns a new CSRF token after login. |
| `POST /api/session/logout/` | Authenticated, CSRF protected. Logs out the session. |
| `POST /api/inspections/` | Authenticated multipart: required **`image`**, optional **`reference_image`**, optional **`batch_id`** (max 120 characters), optional **`detector`** (`ultralytics` default, or `keras`). Synchronous CPU prediction. Keras requires a 640×640 JPEG tested image. HTTP 201 on success. |
| `GET /api/inspections/` | Authenticated. Newest first, ten per page. `?page=2`; exact `?batch_id=Batch-A` filter. Returns `data` array and `pagination: {count, next, previous}`. |
| `GET /api/inspections/{id}/` | Authenticated. Original/display URLs, dimensions, hashes, timestamps, model/version/settings snapshot, detections and review history. |
| `POST /api/detections/{id}/reviews/` | Authenticated JSON: `decision` (`confirmed`, `rejected`, `corrected`), optional `comment` (max 2000 characters). Only `corrected` requires `corrected_class_id` from that inspection's checkpoint. HTTP 201 returns the detection with updated review state. |
| `GET /api/inspections/{id}/report/` | Authenticated printable HTML with images, boxes, original findings and review audit trail. Use browser Print → Save as PDF. |

Inspection fields include `id`, `batch_id`, `status`, `image_url`, `reference_image_url`, `display_image_url`, `reference_display_image_url`, `width`, `height`, `image_sha256`, `reference_sha256`, `created_at`, `updated_at`, `completed_at`, `model_info`, `error_code`, `error_message`, `detections`.

Each detection has this shape (illustrative values, **not measured output**):

```json
{"id":12,"class_id":0,"class_name":"open","confidence":0.94,
 "bbox_xyxy":[110.2,80.5,146.8,102.1],"review_status":"pending",
 "latest_review":null,"reviews":[]}
```

`bbox_xyxy` is `[x_min, y_min, x_max, y_max]` in **native tested-image pixels**, origin top-left, x rightward and y downward. JSON values retain model precision; only the visible table rounds. For overlays use `display_image_url`, `width`, and `height`. An SVG `viewBox="0 0 WIDTH HEIGHT"` over a proportionally displayed image scales the boxes. For CSS coordinates multiply x by displayedWidth/width and y by displayedHeight/height. Both zoom canvases crop the same native region. Original URLs remain available for downloading exact input bytes.

`review_status` is `pending` until reviewed. Review entries contain `id`, `decision`, `corrected_class_id`, `corrected_class_name`, `comment`, `reviewer_name`, `created_at`. Original detection fields stay unchanged after a correction. No update/delete API is exposed for predictions or historical reviews.

Successful zero findings return HTTP 201, `status: completed`, and `detections: []`. Missing/unloadable PCB weights return **503 `model_unavailable`**. Prediction exceptions return **500 `inference_failed`**; persistence/processing failures return **500 `processing_failed`**. Invalid uploads/reviews return 400; missing authentication or invalid CSRF returns 403; unknown records return 404. Use both HTTP status and `error.code`, not an empty array, to distinguish failures.

## Windows multipart upload example

With Django running, open another PowerShell window in the repository root:

```powershell
$pcbPython = Join-Path (Get-Location) 'backend\.venv\Scripts\python.exe'
& $pcbPython backend\tools\upload_example.py --username reviewer --image backend\samples\20085291_test.jpg --reference backend\samples\20085291_temp.jpg --batch 'Batch-A'
```

This real HTTP client prompts for your password, obtains a CSRF cookie/token, logs in, uses the rotated token, uploads exact file bytes as multipart, and prints the JSON response. Until correct weights are supplied, the expected response is HTTP 503 and the saved inspection is failed. Omit `--reference` for a tested-image-only upload. `--base-url` can change the server URL.

## Lovable / React integration

For React running at `http://localhost:5173`, set these before starting Django:

```powershell
$env:PCB_CORS_ORIGINS = 'http://localhost:5173'
$env:PCB_CSRF_TRUSTED_ORIGINS = 'http://localhost:5173'
& $pcbPython backend\manage.py runserver 127.0.0.1:8000 --noreload
```

Use `http://localhost:8000` consistently in React, with `credentials: 'include'`. Do not mix `localhost` and `127.0.0.1` for a session. CORS controls origins allowed to read responses; CSRF trusted origins and the cookie/token protect writes. Fetch `/api/session/` first, send its token on login, then use the **new** token returned by login for every write. A 403 after login often means an old token or mismatched hostname. The Django login form also works, followed by a fresh `/api/session/` request from React.

Minimal fetch helper usable inside a React submit handler:

```javascript
async function inspectBoard({ username, password, image, reference, batchId }) {
  const base = 'http://localhost:8000';
  const call = async (path, options = {}) => {
    const response = await fetch(base + path, { credentials: 'include', ...options });
    const body = await response.json();
    if (!response.ok) throw new Error(body.error?.message || `HTTP ${response.status}`);
    return body.data;
  };
  let session = await call('/api/session/');
  if (!session.authenticated) {
    session = await call('/api/session/login/', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRFToken': session.csrf_token },
      body: JSON.stringify({ username, password }),
    });
  }
  const form = new FormData();
  form.append('image', image); // File from an <input type="file">
  if (reference) form.append('reference_image', reference);
  form.append('batch_id', batchId || '');
  form.append('detector', 'keras'); // Explicit Keras choice; requires 640x640 JPEG.
  return call('/api/inspections/', {
    method: 'POST', headers: { 'X-CSRFToken': session.csrf_token }, body: form,
  }); // Do not set Content-Type: the browser adds the multipart boundary.
}
```

For hosted Lovable previews, an HTTPS page cannot directly use this HTTP-only loopback API reliably. Deploy behind an HTTPS origin or use a same-origin development proxy. Cross-site cookies need deliberate `PCB_COOKIE_SAMESITE=None` and `PCB_COOKIE_SECURE=1` with HTTPS, and browsers may still block third-party cookies. No public hosting or authentication bypass is configured here.

Other settings: `PCB_DB_PATH`, `PCB_MEDIA_ROOT`, `DJANGO_ALLOWED_HOSTS` (comma-separated), `DJANGO_DEBUG`, `DJANGO_SECRET_KEY`. CORS/trusted-origin lists are comma-separated and empty by default. Environment changes require a server restart.

## Verification and rerunning parity

```powershell
& $pcbPython backend\manage.py migrate
& $pcbPython backend\manage.py makemigrations --check --dry-run
& $pcbPython backend\manage.py check
& $pcbPython backend\manage.py test inspections --verbosity 2
node backend\static\geometry.test.mjs  # optional Node.js: four overlay/crop checks
```

Application tests mock inference when testing ordinary persistence/review behavior. Separate tests exercise the real missing-model branch and the installed Ultralytics PIL loader without weights. Neither proves detection parity. Browser upload → paired zoom → correction → reopen → report was exercised using an explicitly labelled synthetic fixture in a disposable database.

After obtaining the real checkpoint, run the **baseline first**, then the real multipart API comparator in the **same environment**:

```powershell
& $pcbPython backend\tools\baseline.py --output backend\verification\baseline-with-weights.json
& $pcbPython backend\tools\parity.py --baseline backend\verification\baseline-with-weights.json --output backend\verification\parity-with-weights.json
```

Both commands refuse to overwrite an existing output. Keep the baseline fixed while investigating a mismatch. Use a new filename for a new intentional experiment. They exit with code 2 when blocked/failed and 0 only when captured/passed, respectively.

`baseline.py` extracts and executes only the original dashboard's `find_latest_best_model` and `run_detection` functions using Python's AST; it does not import the dashboard or start Streamlit. It records image/reference hashes, dimensions, checkpoint path/size/hash/names, source hash, versions, settings and raw detections. `parity.py` uses a temporary database and the real DRF multipart endpoint with CSRF checks, without mocked inference. It runs each exact sample once alone and once with its reference, verifies environment/model/settings/dimensions, and matches boxes one-to-one by highest remaining overlap within each class. Tolerances were fixed in advance: **0.0001 pixel absolute coordinate error and 0.000001 absolute confidence error**. It records actual maxima and matches. Do not increase tolerances to obtain a pass.

Three small original test pairs (640×640; 9, 7 and 7 annotated boxes) are included in `samples/`, with labels, the upstream license, commit-pinned URLs and SHA-256 hashes in `samples/sources.json`. `tools/download_samples.py` can restore missing samples; it never downloads the full dataset. The old author-specific training split is not available, so these smoke samples cannot establish held-out accuracy for that checkpoint.

To manually exercise UI behavior while the model is absent, the **test-only** server is available:

```powershell
& $pcbPython backend\tools\ui_test_server.py --mock-predictions
```

It uses `http://127.0.0.1:8001/`, a temporary database/media directory, a temporary `ui-test` password printed at startup, and an explicit synthetic-data banner. It is separate from the normal server and cannot establish model accuracy or parity. Stop it when finished. Without `--mock-predictions` it uses the real selected service. Do not present its fixtures as detector output.

## Files and attribution

| Location | Purpose |
|---|---|
| `config/` | Django settings, URL routing, WSGI |
| `inspections/detector.py` | Lazy CPU model service reproducing the original call |
| `inspections/images.py`, `services.py` | Image validation, exact-byte storage, inference/persistence boundary |
| `inspections/models.py`, `migrations/` | Inspection, immutable Detection, append-only Review and SQLite constraints |
| `inspections/api.py`, `serializers.py`, `urls.py` | API, session/CSRF flow, response contract |
| `templates/`, `static/` | Verification interface, overlay/zoom and printable report |
| `tools/`, `inspections/tests/` | Baseline, real parity, HTTP example and application checks |
| `verification/`, `samples/` | Audit records and small, sourced input samples |

Reused work: Yuta-Okkot's original application, training/data-conversion source and KerasCV checkpoint, the intended Ultralytics checkpoint when supplied, and tangsanli5201/DeepPCB's original images/annotations. New work: Django APIs, SQLite/media persistence, immutable prediction/review records, authenticated review workflow, paired comparison, reports, isolated Keras adapter and verification tools. No detector training or dataset-level evaluation was performed.

The original repository's [MIT license](../LICENSE) and [acknowledgements](../README.md) are unchanged. DeepPCB's license is retained as [samples/DeepPCB-LICENSE](samples/DeepPCB-LICENSE). Sources: [Yuta-Okkot/Deep-PCB](https://github.com/Yuta-Okkot/Deep-PCB), [DeepPCB](https://github.com/tangsanli5201/DeepPCB). Ultralytics retains its own package license. Any accuracy metrics in the original README are the original author's reported results, not results measured for this Django application.
