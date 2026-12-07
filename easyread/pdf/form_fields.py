"""Detect AcroForm fields without loading the PDF into a reader renderer."""
from functools import lru_cache
from pathlib import Path

from pypdf import PdfReader
from pypdf.errors import PyPdfError


@lru_cache(maxsize=128)
def _contains_fields(path: Path, size: int, modified: int) -> bool:
    with path.open("rb") as stream:
        catalog = PdfReader(stream, strict=False).root_object
        form = catalog.get("/AcroForm")
        return bool(form and form.get_object().get("/Fields"))


def contains_fields(path: Path) -> bool:
    try:
        stat = path.stat()
        return _contains_fields(path, stat.st_size, stat.st_mtime_ns)
    except (OSError, PyPdfError, ValueError, TypeError, KeyError, AttributeError):
        return False
