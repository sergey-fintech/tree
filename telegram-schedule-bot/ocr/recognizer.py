from __future__ import annotations

import io
import logging
from pathlib import Path

import pytesseract
from PIL import Image

from config import TESSERACT_LANG

logger = logging.getLogger(__name__)


def image_to_text(image_bytes: bytes) -> str:
    """Run Tesseract OCR on an in-memory image and return recognized text."""
    image = Image.open(io.BytesIO(image_bytes))
    text: str = pytesseract.image_to_string(image, lang=TESSERACT_LANG)
    logger.info("OCR recognized %d characters", len(text))
    return text


def pdf_to_text(pdf_bytes: bytes) -> str:
    """Convert PDF pages to images and run OCR on each page."""
    try:
        from pdf2image import convert_from_bytes
    except ImportError:
        logger.error("pdf2image is not installed — cannot process PDFs")
        return ""

    images = convert_from_bytes(pdf_bytes)
    parts: list[str] = []
    for i, img in enumerate(images):
        logger.info("Processing PDF page %d/%d", i + 1, len(images))
        page_text: str = pytesseract.image_to_string(img, lang=TESSERACT_LANG)
        parts.append(page_text)
    return "\n".join(parts)


def recognize(file_bytes: bytes, filename: str) -> str:
    """Dispatch recognition based on file extension."""
    ext = Path(filename).suffix.lower()
    if ext == ".pdf":
        return pdf_to_text(file_bytes)
    return image_to_text(file_bytes)
