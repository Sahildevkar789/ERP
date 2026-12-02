import csv
import io
from pathlib import Path
from docx import Document as DocxDocument
from pypdf import PdfReader

SUPPORTED_EXTENSIONS = {".pdf", ".docx", ".txt", ".csv"}


def extract_text_from_bytes(
    raw_bytes: bytes, file_ext: str, filename: str = "document"
) -> str:
    """Extract readable text from PDF, DOCX, TXT, or CSV bytes."""
    ext = (file_ext or Path(filename).suffix).lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise ValueError(f"Unsupported document type: {ext}")

    if not raw_bytes:
        raise ValueError("Uploaded file is empty")

    if ext == ".txt":
        if b"\x00" in raw_bytes[:2048]:
            raise ValueError("Invalid binary payload in TXT document")
        return raw_bytes.decode("utf-8", errors="replace").strip()

    if ext == ".csv":
        if b"\x00" in raw_bytes[:2048]:
            raise ValueError("Invalid binary payload in CSV document")
        text = raw_bytes.decode("utf-8-sig", errors="replace")
        reader = csv.reader(io.StringIO(text))
        rows: list[str] = []
        headers: list[str] | None = None
        for idx, row in enumerate(reader):
            cleaned = [cell.strip() for cell in row]
            if not any(cleaned):
                continue
            if idx == 0:
                headers = cleaned
                rows.append("Columns: " + " | ".join(cleaned))
            elif headers and len(headers) == len(cleaned):
                pairs = [f"{h}: {v}" for h, v in zip(headers, cleaned) if v != ""]
                rows.append(f"Row {idx}: " + "; ".join(pairs))
            else:
                rows.append(f"Row {idx}: " + " | ".join(cleaned))
        return "\n".join(rows).strip()

    if ext == ".pdf":
        pdf = PdfReader(io.BytesIO(raw_bytes))
        pages: list[str] = []
        for idx, page in enumerate(pdf.pages, start=1):
            page_text = (page.extract_text() or "").strip()
            if page_text:
                pages.append(f"[Page {idx}]\n{page_text}")
        return "\n\n".join(pages).strip()

    if ext == ".docx":
        doc = DocxDocument(io.BytesIO(raw_bytes))
        parts: list[str] = []
        for para in doc.paragraphs:
            text = para.text.strip()
            if text:
                parts.append(text)
        for table in doc.tables:
            for row in table.rows:
                cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                if cells:
                    parts.append(" | ".join(cells))
        return "\n".join(parts).strip()

    raise ValueError(f"Unsupported document type: {ext}")
