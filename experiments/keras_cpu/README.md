# Verified KerasCV PCB detector on Windows CPU

The existing `models/pcb_yolov8_detector.keras` **loads and produces real PCB detections** on this Windows 11 laptop. It is a KerasCV YOLOV8Detector, not an Ultralytics `.pt` checkpoint. Nothing was trained, converted, exported, quantized, or overwritten. This investigation does not establish equivalence to the missing Ultralytics checkpoint.

## Results (three-image smoke test)

The fixed standalone evidence is in `results-640-v2/summary.json`. Each sample has a JSON record, complete decoded `.npz` arrays (including padding), raw undecoded head `.npz` arrays, and a `*-comparison.png` image. Red boxes are predictions on the left; green boxes are original labels on the right. Annotations are display copies, not detector inputs.

| Sample | Labelled defects | Predictions | Correct-class matches at IoU >= 0.5 | Minimum matched IoU | `model.predict` seconds |
|---|---:|---:|---:|---:|---:|
| 20085291 | 9 | 8 | 8 | 0.828 | 6.270 |
| 20085292 | 7 | 7 | 7 | 0.695 | 0.902 |
| 20085293 | 7 | 7 | 7 | 0.647 | 0.809 |

The first prediction includes graph tracing. Loading the model took 2.167 seconds, excluding library imports. These are single observations, not a performance benchmark. All 22 predicted boxes matched a distinct same-class label. Sample 20085291 missed one `short` at native xyxy `[324,367,350,410]`. None of the outputs had invalid/inverted/out-of-bounds coordinates. All three comparison images were inspected visually; the matches localize the visible defects. The third sample includes two short predictions at only about 0.302 and 0.275 confidence. Thresholds were not tuned.

The images/labels are the existing commit-pinned DeepPCB samples documented in `backend/samples/sources.json`. Whether this checkpoint trained on these images is unknown. **These counts are not dataset-level accuracy, mAP, or held-out evaluation.**

## Verified contract and remaining unknowns

Read [INSPECTION.md](INSPECTION.md) for archive/source evidence and decoding details. The model is 41,886,442 bytes; SHA-256:

```text
71caf40688e0b57f61aa563ad3e83d5a8c7ed03f14fc442cd98c7f75a42c8046
```

The archive records Keras 3.14.0. The working environment uses Python 3.12.0, TensorFlow CPU 2.20.0, Keras 3.14.0, KerasCV 0.9.0, NumPy 1.26.4 and Pillow 12.1.0, on `Windows-11-10.0.26300-SP0`. `requirements-lock.txt` pins the full tested environment. The original TensorFlow/KerasCV versions, training invocation, epochs and training membership remain unknown. The saved optimizer has 2,290 update steps; that does not establish accuracy.

Input: **640 × 640 JPEG**, decoded by `tf.image.decode_jpeg(channels=3)`, float32 RGB 0–255, no EXIF transpose or external normalization. The backbone contains 1/255 rescaling. Original `JitteredResize(scale_factor=(1,1))` is retained at target 640, making crop offsets zero for these native-size images. The source CLI defaults to 416, but its resize can randomly crop larger inputs; it is not a simple scale. The archive has dynamic inputs and a saved 8,400-anchor build consistent with 640. We explicitly selected and verified 640; the actual training command is unknown. The backend rejects other tested-image sizes and PNGs for Keras with HTTP 400 rather than silently changing preprocessing. References may be JPEG/PNG of equal dimensions and are display-only.

Decoder: the archive's built-in NMS, confidence 0.2, IoU 0.7, maximum 100 findings. Decoded boxes are absolute native xyxy, top-left origin. KerasCV 0.9.0 decodes box regression against its stride 8/16/32 anchors; class values are sigmoid scores, class IDs are argmax, and NMS uses the maximum class score. Padded slots with class -1 are excluded. No second NMS, clipping, class remapping or confidence adjustment occurs. Invalid outputs fail processing rather than being modified.

The six class names are **not embedded in this archive**. Local conversion/training scripts establish annotation ID minus one: `0 open`, `1 short`, `2 mousebite`, `3 spur`, `4 copper`, `5 pin-hole`. The smoke comparisons support that interpretation. The adapter verifies the diagnosed archive hash; a different checkpoint requires a new diagnostic, not an assumed mapping.

## Exact Windows PowerShell commands

From the repository root, this experiment environment already exists. To recreate it on a fresh checkout (do not recreate `backend/.venv`):

```powershell
Set-Location 'C:\Users\bsanj\Desktop\Deep-PCB-main'
& 'C:\Users\bsanj\AppData\Local\Programs\Python\Python312\python.exe' -m venv experiments\keras_cpu\.venv
& .\experiments\keras_cpu\.venv\Scripts\python.exe -m pip install -r experiments\keras_cpu\requirements-lock.txt
& .\experiments\keras_cpu\.venv\Scripts\python.exe -m pip check
```

Run **one real standalone inspection**, with a fresh output directory each time:

```powershell
& .\experiments\keras_cpu\.venv\Scripts\python.exe experiments\keras_cpu\diagnose.py --size 640 --output experiments\keras_cpu\my-real-inspection backend\samples\20085291_test.jpg
```

Its annotated comparison will be `experiments\keras_cpu\my-real-inspection\20085291_test-comparison.png`; raw predictions are in the adjacent JSON/NPZ files. The program refuses to overwrite previous evidence. Omit the final image argument to run all three samples. An existing image can be opened with:

```powershell
Start-Process '.\experiments\keras_cpu\results-640-v2\20085291_test-comparison.png'
```

## Django integration

The backend still runs in **its original unchanged virtual environment**. A lazy, persistent child process runs `worker.py` using the separate experiment environment and caches the Keras model. It communicates over stdin/stdout, has a 180-second timeout, writes failures to `runtime/worker.log`, and is stopped with its parent. No network service, TensorFlow install in Django, or new infrastructure is needed. A shared backend lock permits one prediction at a time across providers. Run one Django process with `--noreload` on this laptop.

```powershell
& .\backend\.venv\Scripts\python.exe backend\manage.py migrate
# Once, if you do not already have a reviewer account; choose your own password:
& .\backend\.venv\Scripts\python.exe backend\manage.py createsuperuser --username reviewer
& .\backend\.venv\Scripts\python.exe backend\manage.py runserver 127.0.0.1:8000 --noreload
```

Open <http://127.0.0.1:8000/>, sign in, explicitly choose **KerasCV**, and upload `backend/samples/20085291_test.jpg`. An optional aligned reference is `20085291_temp.jpg`. Review, zoom, history and reports use the same APIs as before.

In a second PowerShell window, this performs a real authenticated HTTP inspection and prompts for your reviewer password:

```powershell
& .\backend\.venv\Scripts\python.exe backend\tools\upload_example.py --detector keras --username reviewer --image backend\samples\20085291_test.jpg --reference backend\samples\20085291_temp.jpg --batch 'Keras-real-001'
```

API addition: multipart field **`detector=keras`** selects Keras; `detector=ultralytics` or omission preserves the original path. `GET /api/health/?detector=keras` loads/checks Keras; default health checks Ultralytics, which still correctly reports unavailable without its PCB weights. `Inspection.detector_name` (migration 0003) and `model_info` retain selected provider, model hash, versions, source of class names, preprocessing and decoder settings. Old rows default to `ultralytics`. Original detections remain immutable.

For React, add `form.append('detector', 'keras')` to the authenticated CSRF-protected fetch example in `backend/README.md`; do not set multipart Content-Type manually. All existing authentication and review routes remain the same.

Optional environment overrides, resolved relative to the repository if not absolute:

```powershell
$env:PCB_KERAS_PYTHON = 'experiments\keras_cpu\.venv\Scripts\python.exe'
$env:PCB_KERAS_MODEL_PATH = 'models\pcb_yolov8_detector.keras'
$env:PCB_KERAS_TIMEOUT = '180'
```

Restart Django after changing these. A missing runtime/model returns HTTP 503 for prediction and does not prevent migrations or startup. The Ultralytics `PCB_MODEL_PATH` setting is independent.

## Verification and preserved evidence

`api-parity.json` compares the **fixed standalone baseline** to six real multipart requests: three exact byte-identical uploads, each with/without its reference. Environment, checkpoint, decoder, class mapping and dimensions were checked. Matching is one-to-one by highest remaining overlap within each class. Fixed tolerances: **0.0001 pixel** and **0.000001 confidence**. All six passed with actual maximum differences **0 pixels and 0 confidence**. Real review, reopen and HTML report checks also passed. This is Keras integration parity only.

```powershell
& .\backend\.venv\Scripts\python.exe experiments\keras_cpu\api_parity.py --output experiments\keras_cpu\api-parity-rerun.json
& .\backend\.venv\Scripts\python.exe experiments\keras_cpu\http_smoke.py --output experiments\keras_cpu\http-smoke-rerun
& .\backend\.venv\Scripts\python.exe backend\manage.py test inspections
& .\experiments\keras_cpu\.venv\Scripts\python.exe -m unittest discover -s experiments\keras_cpu -p test_diagnostic.py -v
node backend\static\geometry.test.mjs
```

The HTTP smoke tool uses a temporary database/user and a real loopback WSGI server: session/CSRF bootstrap, login, Keras upload with reference, review, reopen, history and report. Its successful evidence is in `http-smoke-v2/`, including `20085291-api-comparison.png`. The test user/database are removed afterwards. It does not add synthetic records to your normal database.

41 Django regression tests passed (the previous 35 plus six Keras API tests); five diagnostic comparison tests and four coordinate/crop tests passed. Ordinary API tests clearly use mocked inference, separate from all real files under `results-640-v2/`, `api-parity.json` and `http-smoke-v2/`. Migrations, system checks, migration drift check, JS syntax and both environments' `pip check` passed. The new selector is covered by source/syntax and endpoint checks; an additional browser automation pass was not performed during this experiment. All three saved comparison PNGs were visually checked.

Earlier attempts are retained: `results-640/` loaded the model but stopped on a diagnostic ragged-box indexing error, corrected in the diagnostic before the successful `results-640-v2/` run. `http-smoke/` stopped on sandbox localhost socket restrictions; the successful rerun used approved loopback access. Neither is evidence of a model failure. Logs are preserved.

`preservation-after.json` compares original source/model and protected Ultralytics detector/baseline/parity tools against the pre-experiment manifest, and compares the backend package freeze before/after. Existing model/training/Streamlit files and the backend dependency environment remain intact. Backend source changes add the explicitly selected Keras option, provider metadata, migration, selector, tests and instructions. Original licenses/acknowledgements remain unchanged; the trained KerasCV model and data are reused work, while this diagnostic/adapter/verification code is new work.
