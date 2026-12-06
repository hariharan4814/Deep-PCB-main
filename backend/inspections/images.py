import hashlib
import warnings
from io import BytesIO

from django.conf import settings
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError


def decode_upload(upload):
    """Validate bytes, then reproduce the dashboard's Image.open(...).convert('RGB')."""
    if upload.size > settings.PCB_MAX_UPLOAD_BYTES:
        raise ValidationError("Image exceeds the 10 MiB upload limit.")
    raw = upload.read(settings.PCB_MAX_UPLOAD_BYTES + 1)
    upload.seek(0)
    if len(raw) > settings.PCB_MAX_UPLOAD_BYTES:
        raise ValidationError("Image exceeds the 10 MiB upload limit.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw)) as probe:
                fmt = probe.format
                if fmt not in {"JPEG", "PNG"} or getattr(probe, "n_frames", 1) != 1:
                    raise ValidationError("Use a single-frame JPEG or PNG image.")
                width, height = probe.size
                if width * height > settings.PCB_MAX_IMAGE_PIXELS or max(width, height) > settings.PCB_MAX_IMAGE_EDGE:
                    raise ValidationError("Image exceeds 8 million pixels or an 8192-pixel edge.")
                probe.verify()
            with Image.open(BytesIO(raw)) as original:
                # Deliberately no ImageOps.exif_transpose: original dashboard does not use it.
                image = original.convert("RGB")
                image.load()
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise ValidationError("Image is corrupt or cannot be decoded as JPEG/PNG.")
    return {"raw": raw, "image": image, "extension": ".jpg" if fmt == "JPEG" else ".png",
            "sha256": hashlib.sha256(raw).hexdigest()}


def display_png(image):
    """Display-only copy without EXIF, so browser rotation cannot misalign boxes."""
    buffer = BytesIO()
    clean = Image.new("RGB", image.size)
    clean.paste(image)
    clean.save(buffer, format="PNG")
    return buffer.getvalue()
