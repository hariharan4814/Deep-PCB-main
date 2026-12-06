# Checkout inspection and verification record

Final checks: **6 December 2026, Asia/Kolkata**. Execution was on the user's Windows laptop, not Linux, WSL, a remote container, or a GPU machine.

## Original checkout and assets

The workspace is a downloaded source directory, **not a Git checkout** (`git status` reports no repository). No `AGENTS.md` or Git LFS attributes were found. Before implementation, the root README, dependency list, complete Streamlit application, all scripts, model directory, and original license were inspected. `original_files.json` records the 21 original files; their SHA-256 hashes were rechecked on completion and **all 21 are unchanged**. No training, split conversion, label edits, model conversion, export, quantization, replacement or evaluation was run.

The dashboard's real selection logic in `app/streamlit_app.py:find_latest_best_model` prefers `models/final/pcb_fault_detector_best.pt`. Otherwise it sorts `models/yolo_runs/*/weights/best.pt` by modification time descending. Its README's best run is `deeppcb_yolov8n_640-3`. Neither path nor any `.pt` candidate exists in this checkout. The new service makes that condition explicit and does not fall back to a generic model.

| Artifact | Result |
|---|---|
| Selected original Ultralytics PCB checkpoint | **None available**; file size, hash and checkpoint classes cannot be verified |
| Required preferred path | `models/final/pcb_fault_detector_best.pt` |
| Documented source run | `models/yolo_runs/deeppcb_yolov8n_640-3/weights/best.pt` |
| Only existing model artifact | `models/pcb_yolov8_detector.keras` |
| Existing artifact size | **41,886,442 bytes** |
| Existing artifact SHA-256 | `71caf40688e0b57f61aa563ad3e83d5a8c7ed03f14fc442cd98c7f75a42c8046` |
| Existing artifact format | Real ZIP/Keras archive containing `metadata.json`, `config.json`, `model.weights.h5`; **not** a Git LFS pointer |
| Archive metadata | Keras 3.14.0; saved `2026-04-20@10:33:41`; KerasCV `YOLOV8Detector`, six classes |

The `.keras` archive belongs to the earlier KerasCV path (`scripts/train.py`), while the current dashboard calls `ultralytics.YOLO` on `.pt` weights. Its training quality and class-name mapping were not established. It is preserved and never loaded for Django predictions.

The [original author's repository](https://github.com/Yuta-Okkot/Deep-PCB) and [releases](https://github.com/Yuta-Okkot/Deep-PCB/releases) were checked on 5 December 2026. GitHub's releases API returned an empty list; the repository tree contained only the same `.keras` model and no `.gitattributes`. The README provides paths for locally trained `.pt` weights, but no downloadable checkpoint or Git LFS recovery instructions. The missing asset must be obtained from the original author or a copy of that training run. No unrelated checkpoint was downloaded.

## Source-verified inference contract

| Item | Original application behavior / selected CPU baseline |
|---|---|
| Upload decoding | `Image.open(uploaded_file).convert("RGB")` |
| Input object | PIL RGB image, not a file path, OpenCV array or re-encoded JPEG |
| Orientation | No app-level EXIF transpose; pinned Ultralytics 8.3.40 PIL loader also leaves native orientation unchanged |
| Color pipeline | PIL RGB → library BGR array → predictor RGB BCHW tensor; normalization is performed only inside Ultralytics |
| Confidence | Dashboard slider default **0.25** |
| IoU | Dashboard slider default **0.70** |
| Image size | Dashboard selectbox `[416, 512, 640]`, `index=0`, hence **416** |
| Device | Original default UI selects GPU `0`; requested baseline/backend deliberately selects the original **CPU fallback**, `device="cpu"` |
| Prediction call | `model.predict(source=image, conf=0.25, iou=0.70, imgsz=416, device="cpu", verbose=False)[0]` |
| Reference image | Original prediction takes only the tested image; backend reference is display-only |
| Output | `boxes.xyxy`, `boxes.conf`, `boxes.cls`; full float precision, native pixels; no application-side extra NMS |

The original display rounds confidence to three decimals and box coordinates to one decimal. The new API and baseline capture the unrounded values before presentation. The original `result.plot()` produces a BGR display array that the dashboard flips to RGB; that display operation is not part of prediction input.

Library source inspection for 8.3.40 found ordinary predict defaults `batch=1`, non-CLI `save=False`, `max_det=300`, `half=False`, `augment=False`, `agnostic_nms=False`, `classes=None`, `retina_masks=False`, and configuration `rect=False`. `pre_transform` automatically uses a stride-aware letterbox for same-shaped PyTorch inputs. Checkpoint overrides and actual predictor arguments will be recorded by both baseline and service when the real model runs; those effective values cannot yet be confirmed from a checkpoint.

The source mapping below comes from `app/streamlit_app.py`, `scripts/dataset_config.py` and `scripts/convert_deeppcb_to_yolo.py`. The converter subtracts one from raw annotation IDs. **This verifies the source convention, not an absent checkpoint.**

| Local raw annotation ID | Dashboard/converted YOLO ID | Name |
|---:|---:|---|
| 1 | 0 | open |
| 2 | 1 | short |
| 3 | 2 | mousebite |
| 4 | 3 | spur |
| 5 | 4 | copper |
| 6 | 5 | pin-hole |

When weights are supplied, the loader reads `model.names` and refuses a mismatch instead of guessing class order. Reviews use the checkpoint mapping saved with their inspection so changing the current model cannot change historical correction choices.

## Environment and dependency checks

| Component | Tested environment |
|---|---|
| OS | Windows 11 (`Windows-11-10.0.26300-SP0`) |
| Python | 3.12.0, repository-local `backend/.venv` |
| Django / DRF | 5.2.20 / 3.16.1 |
| Ultralytics | **8.3.40** |
| PyTorch / torchvision | **2.5.1+cpu / 0.20.1+cpu** |
| Pillow / NumPy / OpenCV | 12.1.0 / 1.26.4 / 4.11.0.86 |
| Accelerator | CPU; `torch.cuda.is_available()` is False |

The system environment initially had incompatible FastAPI/Starlette/python-multipart/Gradio/Streamlit requirements and OpenCV 4.13's NumPy>=2 requirement against NumPy 1.26.4. It was left unchanged. The new isolated environment passes `pip check` with no broken requirements.

Ultralytics 8.4.227 was initially inspected and found to rotate EXIF-tagged PIL inputs. Before any real baseline could be run, the backend was pinned to 8.3.40 and its native-orientation/BGR behavior was tested with an EXIF-tagged color image. `baseline.json` and `parity.json` retain that earlier **blocked** attempt for audit; the final-environment records are **`baseline-windows-cpu.json`** and **`parity-windows-cpu.json`**, also blocked. Neither contains detections or a passing real-model result. The original author did not pin the Ultralytics version, and compatibility with the missing checkpoint remains untested.

## Sample provenance and baseline status

The local dataset and author's prepared train/val/test splits were absent. Only three original test/reference pairs and their annotations were downloaded from [tangsanli5201/DeepPCB](https://github.com/tangsanli5201/DeepPCB), commit `08e98c4db5922613fb97176eb3d6497d48260cb1`. They occur in upstream `PCBData/test.txt`; they are not claimed to be held out from the author's independently prepared training split. Full source URLs, byte sizes and hashes are in `../samples/sources.json`, along with a copy of the upstream license.

| Tested image | Dimensions | Annotation boxes | Original inference | API real prediction parity |
|---|---|---:|---|---|
| `20085291_test.jpg` | 640×640 | 9 | Blocked: missing `.pt` | Not run |
| `20085292_test.jpg` | 640×640 | 7 | Blocked: missing `.pt` | Not run |
| `20085293_test.jpg` | 640×640 | 7 | Blocked: missing `.pt` | Not run |

These annotation counts are **ground-truth label counts**, not fabricated detections. Input SHA-256 hashes:

```text
20085291_test.jpg  df2796eb4fb667978f28912984f93d2889ab71bf9d9e2953cb8e43ae7a5da6a9
20085292_test.jpg  af1714b88e4b510ddae78bf9edd1e8736322483a20f4d7f7ed0f4dd7a8d88b8a
20085293_test.jpg  058e2a43647cc3dadbc5a8b733a9546c1d35067720af4691ed4b9a45381a4462
```

The parity tool uses exact multipart input bytes, checks environment/checkpoint/settings/dimensions, and matches boxes one-to-one by highest remaining overlap within each class. Fixed absolute tolerances are **0.0001 native pixel** and **0.000001 confidence**. Maximum differences are **not available**, since inference was not run. The tool checks both tested-only and tested-plus-reference uploads; that reference invariance is presently verified only at the service-input/application-test level, not with model outputs.

## Application verification results

| Check | Observed result |
|---|---|
| `manage.py migrate` | All migrations applied; final check has none pending |
| `manage.py makemigrations --check --dry-run` | No changes detected |
| `manage.py check` | No issues |
| `manage.py test inspections --verbosity 2` | **35 tests passed** on Windows |
| `node static/geometry.test.mjs` | **4 checks passed**: overlay scaling and bounded matching crops |
| `node --check static/demo.js` | Passed |
| `pip check` | No broken requirements |
| Original-file hash audit | **21 of 21 unchanged** |

The application suite covers multipart byte preservation and raw float values; real missing weights/HTTP 503; mocked zero findings and inference failure; rollback after a partial insert attempt; file cleanup on persistence failure; no transaction held during inference; JPEG/PNG validation and size limits; EXIF orientation/display copies; reference input invariance; pagination/filtering/reopen; review validation, attribution, audit history and immutable predictions; report escaping; authentication, CSRF and CORS; model selection, lazy cache, LFS/corrupt/class-map rejection and serialized predictions; comparator ordering/count/class/coordinate/confidence/non-finite failures; Windows JavaScript MIME type; and the real pinned Ultralytics PIL loader without weights.

**Mocked tests are application tests only.** Loader mocks and synthetic detections are clearly identified in `inspections/tests/`; the production service has no synthetic fallback.

Live HTTP smoke test (6 December, **no inference mock**, disposable server on port 8001): the documented `tools/upload_example.py` client obtained a session and CSRF token, logged in, and submitted a real DeepPCB test/reference pair. The API returned **503 `model_unavailable`**, persisted a failed inspection with no detections, and returned HTTP 200 for history, detail, original media and the printable failure report. Stored original bytes matched the input exactly. JavaScript was served as `text/javascript`, addressing a Windows registry MIME-type issue. See `http-smoke.json`. Temporary credentials are not part of the deliverable.

Visual browser workflow (5 December, Windows in-app browser): login → multipart tested/reference upload → select bounding box → view matching side-by-side crops → correct class → reopen from history → printable report was verified. This used a prominently labelled **APPLICATION TEST ONLY** synthetic fixture with separate temporary SQLite/media storage on port 8001. The screenshot and report visibly retained original `open` while showing a `mousebite` correction. No browser console errors were observed. This demonstrates the interface and review workflow, **not trained-model inference**. The corrected report template was visually inspected. No actual Print-to-PDF file was generated.

## Remaining limits

The missing PCB `.pt` checkpoint blocks actual checkpoint-class verification, CPU detector execution, baseline raw detections, original-versus-API detection parity, real-model reference invariance, and a complete real-model successful browser upload. No dataset-level accuracy, latency, throughput, or memory benchmark is claimed. The original author's published metrics remain attributed to that author and unchanged in the root README. The Windows setup and exact commands for supplying weights and running the fixed-baseline comparator are in [the backend README](../README.md).
