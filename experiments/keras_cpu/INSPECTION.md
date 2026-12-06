# Keras archive inspection

This experiment is independent of `backend/`. Do not install these requirements into the Django virtual environment. Original files and the Django dependency set were hashed/recorded before work in `preservation-before.json` and `backend-environment-before.txt`.

## Verified directly from the archive

- `models/pcb_yolov8_detector.keras` is a real Keras ZIP archive, 41,886,442 bytes, SHA-256 `71caf40688e0b57f61aa563ad3e83d5a8c7ed03f14fc442cd98c7f75a42c8046`.
- Its metadata records Keras **3.14.0**, saved `2026-04-20@10:33:41`. It does not record TensorFlow or KerasCV package versions.
- Registered model: `keras_cv>YOLOV8Detector`, six output classes, `bounding_box_format="xyxy"`, `fpn_depth=1`.
- Backbone: `YOLOV8Backbone`, `include_rescaling=True`, dynamic spatial input `[None, None, 3]`, channels `[32,64,128,256]`, depths `[1,2,2,1]`.
- Stored prediction decoder: `NonMaxSuppression`, `from_logits=False`, confidence threshold **0.2**, IoU threshold **0.7**, maximum **100** detections. These values are preserved in the diagnostic.
- The label encoder's saved build shape is `[4,8400,6]`. An 80×80 + 40×40 + 20×20 feature pyramid has 8,400 anchors, consistent with 640×640 input and strides 8/16/32. This is evidence of a 640-shaped build, not conclusive proof of the training command or all training resolutions.
- Compilation metadata refers to Adam (learning rate approximately 0.001, global clip norm 10), binary cross-entropy and CIoU. Inference loads with `compile=False`; it does not resume or modify training.

## Verified from the local scripts

`scripts/train.py` reads image bytes with TensorFlow, uses `tf.image.decode_jpeg(..., channels=3)`, and casts to float32. It supplies RGB values on the **0–255** scale, without an external division by 255 or EXIF transpose. Its resize layer is KerasCV `JitteredResize(target_size=(image_size,image_size), scale_factor=(1.0,1.0), bounding_box_format="xyxy")`. Training and validation both use that resize. The CLI default is **416**, while the actual command used for this archive is unknown.

`scripts/convert_deeppcb_to_coco.py` converts raw `x1 y1 x2 y2 class_id` annotations to COCO `[x,y,width,height]` without changing the raw category ID. `train.py` reconstructs absolute `xyxy` boxes and subtracts **one** from `category_id`.

| Raw annotation ID | Keras training ID | Name from `dataset_config.py` |
|---:|---:|---|
| 1 | 0 | open |
| 2 | 1 | short |
| 3 | 2 | mousebite |
| 4 | 3 | spur |
| 5 | 4 | copper |
| 6 | 5 | pin-hole |

The names are not embedded in the archive. Their semantics are established from this source pipeline; no alphabetical ordering or data-driven relabelling is used. The training script's validation callback calls `model.predict`, which invokes KerasCV's detector decoder. Raw `model(...)` head outputs must not be mistaken for decoded boxes.

## Diagnostic decisions

- Use a separate native Windows CPU environment, matching the archived Keras version (3.14.0), with TensorFlow CPU 2.20.0 and KerasCV 0.9.0. These are experiment package choices, not claims about unknown original package versions.
- Use the archive-consistent **640** input size for the primary run. Installed KerasCV source inspection confirmed that `JitteredResize(scale_factor=(1,1))` keeps the original size, then crops/pads to the target; it does **not** simply scale 640 to 416. At a 416 target, a 640 image receives a random crop. Therefore a naive 416 run with boxes multiplied by 640/416 would be incorrect. No such run is used to select a better score.
- Use only the three already-downloaded DeepPCB test/reference samples and their original annotations. No dataset, weights, or backbone is downloaded by the inference code.
- Use the original TensorFlow decode and KerasCV resize. With the original 640×640 samples and a 640×640 target, scale is one and crop offsets are zero; a full-image corner box independently checks the transform. Inputs whose dimensions differ from the target are deliberately rejected rather than assuming an unverified inverse crop/pad transform.
- Save decoded outputs including padded slots, valid native-coordinate detections, and undecoded model-head arrays. Padding marked with class `-1` is excluded from the valid detection list.
- Compare with raw labels after the verified one-based to zero-based conversion. Match one-to-one within class at IoU >= 0.5, and also record the best overlap regardless of class to expose mapping mistakes. No class remapping, threshold tuning, or second NMS is performed.
- Time model loading separately. `model.predict` timings include graph tracing on the first sample; extra raw-head inspection is excluded. Three samples are not a latency benchmark or a dataset accuracy evaluation.

## Unknown before runtime diagnosis

Original TensorFlow/KerasCV versions; actual training command, number of epochs completed, training split membership, or checkpoint selection quality; whether the archive loads under the selected native Windows CPU stack; whether outputs localize/classify defects usefully; and any dataset-level accuracy. The runtime reports and comparison images record observed results separately from these source facts.

External references consulted: [TensorFlow native Windows/CPU installation](https://www.tensorflow.org/install/pip), [KerasCV YOLOv8 example](https://keras.io/examples/vision/yolov8/), [Keras 3.14.0 package metadata](https://pypi.org/pypi/keras/3.14.0/json), and [KerasCV package metadata](https://pypi.org/pypi/keras-cv/json). Local source and archive contents take precedence for this checkpoint.
