import base64
import binascii
from fastapi import APIRouter, Depends, HTTPException, status

from app.config import get_settings
from app.schemas.assistant import (
    AssistantChatRequest,
    AssistantChatResponse,
    RagDeleteResponse,
    RagIngestRequest,
    RagIngestResponse,
    RagQueryRequest,
    RagQueryResponse,
)
from app.security import verify_ai_service_secret
from app.services.assistant.answer_generator import generate_assistant_reply
from app.services.assistant.chunker import split_text_into_chunks
from app.services.assistant.extractor import extract_text_from_bytes
from app.services.assistant.vector_store import (
    delete_document_chunks,
    query_company_knowledge_base,
    upsert_document_chunks,
)

router = APIRouter(
    prefix="/api/ai",
    tags=["Assistant & RAG"],
    dependencies=[Depends(verify_ai_service_secret)],
)


@router.post("/rag/ingest", response_model=RagIngestResponse)
def ingest_document(payload: RagIngestRequest) -> RagIngestResponse:
    if not payload.content_base64:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="content_base64 is required for document ingestion",
        )
    try:
        raw_bytes = base64.b64decode(payload.content_base64, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid base64 document payload: {exc}",
        ) from exc

    try:
        extracted_text = extract_text_from_bytes(
            raw_bytes=raw_bytes,
            file_ext=payload.file_ext,
            filename=payload.filename,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc

    if not extracted_text.strip():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="No readable text could be extracted from this document",
        )

    chunks = split_text_into_chunks(
        extracted_text,
        chunk_size=payload.chunk_size,
        chunk_overlap=payload.chunk_overlap,
    )
    if not chunks:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Document contained no indexable chunks",
        )

    settings = get_settings()
    chunk_count = upsert_document_chunks(
        company_id=payload.company_id,
        document_id=payload.document_id,
        title=payload.title,
        filename=payload.filename,
        chunks=chunks,
    )

    return RagIngestResponse(
        company_id=payload.company_id,
        document_id=payload.document_id,
        chunk_count=chunk_count,
        char_count=len(extracted_text),
        embedding_model=settings.embedding_model,
        status="indexed",
    )


@router.delete(
    "/rag/documents/{company_id}/{document_id}",
    response_model=RagDeleteResponse,
)
def delete_document(company_id: str, document_id: str) -> RagDeleteResponse:
    deleted = delete_document_chunks(company_id=company_id, document_id=document_id)
    return RagDeleteResponse(
        company_id=company_id,
        document_id=document_id,
        deleted_chunks=deleted,
    )


@router.post("/rag/query", response_model=RagQueryResponse)
def query_rag(payload: RagQueryRequest) -> RagQueryResponse:
    settings = get_settings()
    chunks, flagged = query_company_knowledge_base(
        company_id=payload.company_id,
        query=payload.query,
        top_k=payload.top_k,
        include_builtin_faq=payload.include_builtin_faq,
    )
    return RagQueryResponse(
        company_id=payload.company_id,
        chunks=chunks,
        embedding_model=settings.embedding_model,
        prompt_injection_detected=flagged,
    )


@router.post("/assistant/chat", response_model=AssistantChatResponse)
def assistant_chat(payload: AssistantChatRequest) -> AssistantChatResponse:
    return generate_assistant_reply(payload)
