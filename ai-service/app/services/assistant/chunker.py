import re


def normalize_whitespace(text: str) -> str:
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def split_text_into_chunks(
    text: str,
    chunk_size: int = 750,
    chunk_overlap: int = 120,
) -> list[str]:
    """Split extracted document text into overlapping semantic chunks."""
    cleaned = normalize_whitespace(text)
    if not cleaned:
        return []

    if chunk_overlap >= chunk_size:
        chunk_overlap = max(0, chunk_size // 4)

    paragraphs = [p.strip() for p in cleaned.split("\n\n") if p.strip()]
    chunks: list[str] = []
    current = ""

    def flush_chunk(buffer: str) -> None:
        buf = buffer.strip()
        if buf:
            chunks.append(buf)

    for para in paragraphs:
        if len(para) > chunk_size:
            if current:
                flush_chunk(current)
                current = ""
            start = 0
            step = max(1, chunk_size - chunk_overlap)
            while start < len(para):
                end = min(len(para), start + chunk_size)
                # Try breaking on sentence/word boundary near end
                if end < len(para):
                    boundary = max(
                        para.rfind(". ", start + step // 2, end),
                        para.rfind(" ", start + step // 2, end),
                    )
                    if boundary > start + 50:
                        end = boundary + 1
                piece = para[start:end].strip()
                if piece:
                    chunks.append(piece)
                if end >= len(para):
                    break
                start = max(start + 1, end - chunk_overlap)
            continue

        candidate = f"{current}\n\n{para}" if current else para
        if len(candidate) <= chunk_size:
            current = candidate
        else:
            flush_chunk(current)
            if chunk_overlap > 0 and current:
                tail = current[-chunk_overlap:].strip()
                current = f"{tail}\n\n{para}".strip() if tail else para
                if len(current) > chunk_size:
                    current = para
            else:
                current = para

    if current:
        flush_chunk(current)

    return chunks
