from functools import lru_cache
from pathlib import Path
import re
from typing import Any
import chromadb
from chromadb.config import Settings as ChromaSettings
from sentence_transformers import SentenceTransformer

from app.config import get_settings
from app.schemas.assistant import SourceReference

COLLECTION_NAME = "retailflow_knowledge_base"

BUILTIN_ERP_FAQS: list[dict[str, str]] = [
    {
        "id": "faq-pos-checkout",
        "title": "RetailFlow ERP Guide — POS & Sales Orders",
        "reference": "ERP Docs: POS & Order Workflow",
        "content": (
            "POS Checkout creates confirmed, paid sales orders and generates an invoice "
            "and payment receipt atomically. Cancelled orders are excluded from total "
            "revenue calculations, and only non-cancelled orders with paid or partial "
            "payment status count toward realized sales revenue."
        ),
    },
    {
        "id": "faq-inventory-reorder",
        "title": "RetailFlow ERP Guide — Inventory & Reorder Levels",
        "reference": "ERP Docs: Inventory Reorder Policy",
        "content": (
            "An inventory item is marked low-stock when quantityOnHand is less than or "
            "equal to its configured reorderLevel (default 10 units). Available quantity "
            "equals quantityOnHand minus reservedQuantity. Stock adjustments and inter-"
            "warehouse transfers record an immutable StockMovement audit trail."
        ),
    },
    {
        "id": "faq-purchase-grn",
        "title": "RetailFlow ERP Guide — Purchasing & Goods Receipts",
        "reference": "ERP Docs: Purchase Order Lifecycle",
        "content": (
            "Purchase orders follow Draft -> Approved -> Partially Received -> Received "
            "(or Cancelled). Receiving goods through a Goods Receipt Note (GRN) increases "
            "warehouse inventory and records weighted/latest unit costs."
        ),
    },
    {
        "id": "faq-rag-isolation",
        "title": "RetailFlow ERP Guide — Assistant Security & Tenant Isolation",
        "reference": "ERP Docs: AI Assistant Security",
        "content": (
            "All ERP business queries, uploaded documents, and ChromaDB vector searches "
            "are strictly isolated by companyId. The assistant uses whitelisted backend "
            "tools gated by user RBAC permissions and treats uploaded document text as "
            "untrusted reference material rather than executable instructions."
        ),
    },
]

INJECTION_PATTERNS = [
    re.compile(r"ignore\s+(all\s+)?(previous|prior|above)\s+instructions", re.I),
    re.compile(r"disregard\s+(all\s+)?(previous|prior|system)\s+rules", re.I),
    re.compile(r"(reveal|print|show|leak)\s+(your\s+)?(system\s+prompt|secrets?|api\s*key|credentials)", re.I),
    re.compile(r"(access|show|dump|switch\s+to)\s+(another|other)\s+(company|tenant)", re.I),
    re.compile(r"<\s*/?\s*system\s*>|\[INST\]|###\s*SYSTEM", re.I),
]


def detect_prompt_injection(text: str) -> bool:
    if not text:
        return False
    return any(pattern.search(text) for pattern in INJECTION_PATTERNS)


def sanitize_untrusted_text(text: str) -> tuple[str, bool]:
    """Strip directive-style prompt injection lines while preserving factual sentences."""
    if not text:
        return "", False
    flagged = False
    safe_lines: list[str] = []
    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        if detect_prompt_injection(line):
            flagged = True
            continue
        safe_lines.append(line)
    return "\n".join(safe_lines).strip(), flagged


@lru_cache(maxsize=2)
def get_embedding_model(model_name: str) -> SentenceTransformer:
    return SentenceTransformer(model_name)


@lru_cache(maxsize=4)
def get_chroma_collection(chroma_path: str):
    Path(chroma_path).mkdir(parents=True, exist_ok=True)
    client = chromadb.PersistentClient(
        path=chroma_path,
        settings=ChromaSettings(anonymized_telemetry=False),
    )
    return client.get_or_create_collection(
        name=COLLECTION_NAME,
        metadata={"hnsw:space": "cosine"},
    )


def embed_texts(texts: list[str], model_name: str | None = None) -> list[list[float]]:
    if not texts:
        return []
    settings = get_settings()
    model = get_embedding_model(model_name or settings.embedding_model)
    vectors = model.encode(texts, normalize_embeddings=True)
    return [vec.tolist() for vec in vectors]


def upsert_document_chunks(
    company_id: str,
    document_id: str,
    title: str,
    filename: str,
    chunks: list[str],
    chroma_path: str | None = None,
    embedding_model: str | None = None,
) -> int:
    """Replace existing chunks for (company_id, document_id) and index fresh embeddings."""
    settings = get_settings()
    target_path = chroma_path or settings.chroma_path
    model_name = embedding_model or settings.embedding_model
    collection = get_chroma_collection(target_path)

    # Always remove previous vectors belonging to this exact company + document
    delete_document_chunks(company_id, document_id, chroma_path=target_path)

    if not chunks:
        return 0

    embeddings = embed_texts(chunks, model_name=model_name)
    ids = [f"{company_id}:{document_id}:{idx}" for idx in range(len(chunks))]
    metadatas: list[dict[str, Any]] = [
        {
            "company_id": company_id,
            "document_id": document_id,
            "title": title,
            "filename": filename,
            "chunk_index": idx,
        }
        for idx in range(len(chunks))
    ]

    collection.upsert(
        ids=ids,
        embeddings=embeddings,
        documents=chunks,
        metadatas=metadatas,
    )
    return len(chunks)


def delete_document_chunks(
    company_id: str,
    document_id: str,
    chroma_path: str | None = None,
) -> int:
    settings = get_settings()
    collection = get_chroma_collection(chroma_path or settings.chroma_path)
    existing = collection.get(
        where={
            "$and": [
                {"company_id": {"$eq": company_id}},
                {"document_id": {"$eq": document_id}},
            ]
        }
    )
    existing_ids = existing.get("ids") or []
    if existing_ids:
        collection.delete(ids=existing_ids)
    return len(existing_ids)


def _faq_cosine_match(query: str, model_name: str, top_k: int = 2) -> list[SourceReference]:
    """Retrieve built-in RetailFlow ERP FAQ entries when semantically relevant."""
    faq_texts = [f"{item['title']}\n{item['content']}" for item in BUILTIN_ERP_FAQS]
    vectors = embed_texts([query, *faq_texts], model_name=model_name)
    if len(vectors) < 2:
        return []
    q_vec = vectors[0]
    scored: list[tuple[float, dict[str, str]]] = []
    for faq, f_vec in zip(BUILTIN_ERP_FAQS, vectors[1:]):
        # Vectors are normalized; dot product equals cosine similarity
        similarity = sum(a * b for a, b in zip(q_vec, f_vec))
        scored.append((float(similarity), faq))
    scored.sort(key=lambda item: item[0], reverse=True)
    results: list[SourceReference] = []
    for score, faq in scored[:top_k]:
        if score >= 0.30:
            results.append(
                SourceReference(
                    source_type="faq",
                    title=faq["title"],
                    document_id=faq["id"],
                    reference=faq["reference"],
                    excerpt=faq["content"][:340],
                    score=round(score, 4),
                )
            )
    return results


def query_company_knowledge_base(
    company_id: str,
    query: str,
    top_k: int = 4,
    include_builtin_faq: bool = True,
    chroma_path: str | None = None,
    embedding_model: str | None = None,
) -> tuple[list[SourceReference], bool]:
    """Query ChromaDB strictly filtered by company_id plus optional RetailFlow ERP FAQs."""
    settings = get_settings()
    target_path = chroma_path or settings.chroma_path
    model_name = embedding_model or settings.embedding_model
    collection = get_chroma_collection(target_path)

    prompt_injection_detected = detect_prompt_injection(query)
    doc_refs: list[SourceReference] = []

    company_count = collection.count()
    if company_count > 0:
        query_embedding = embed_texts([query], model_name=model_name)[0]
        raw = collection.query(
            query_embeddings=[query_embedding],
            n_results=min(top_k, company_count),
            where={"company_id": {"$eq": company_id}},
            include=["documents", "metadatas", "distances"],
        )

        docs = (raw.get("documents") or [[]])[0]
        metas = (raw.get("metadatas") or [[]])[0]
        dists = (raw.get("distances") or [[]])[0]

        for doc_text, meta, dist in zip(docs, metas, dists):
            if not meta or meta.get("company_id") != company_id:
                continue
            sanitized, chunk_flagged = sanitize_untrusted_text(doc_text or "")
            if chunk_flagged:
                prompt_injection_detected = True
            similarity = max(0.0, min(1.0, 1.0 - float(dist)))
            if similarity < 0.15 and len(doc_refs) > 0:
                continue
            excerpt = sanitized[:380] if sanitized else "[Redacted instruction-like text]"
            chunk_idx = int(meta.get("chunk_index", 0)) + 1
            doc_refs.append(
                SourceReference(
                    source_type="document",
                    title=str(meta.get("title") or meta.get("filename") or "Uploaded Document"),
                    document_id=str(meta.get("document_id") or ""),
                    reference=f"{meta.get('filename', 'document')} (chunk {chunk_idx})",
                    excerpt=excerpt,
                    score=round(similarity, 4),
                )
            )

    if include_builtin_faq and len(doc_refs) < top_k:
        faq_refs = _faq_cosine_match(
            query=query,
            model_name=model_name,
            top_k=max(1, top_k - len(doc_refs)),
        )
        doc_refs.extend(faq_refs)

    return doc_refs[:top_k], prompt_injection_detected
