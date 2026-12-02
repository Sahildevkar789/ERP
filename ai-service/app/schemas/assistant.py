from typing import Any, Literal
from pydantic import BaseModel, Field


class RagIngestRequest(BaseModel):
    company_id: str = Field(..., min_length=1, max_length=128)
    document_id: str = Field(..., min_length=1, max_length=128)
    title: str = Field(..., min_length=1, max_length=240)
    filename: str = Field(..., min_length=1, max_length=260)
    file_ext: Literal[".pdf", ".docx", ".txt", ".csv"]
    content_base64: str | None = Field(default=None)
    chunk_size: int = Field(default=750, ge=200, le=2000)
    chunk_overlap: int = Field(default=120, ge=0, le=400)


class RagIngestResponse(BaseModel):
    company_id: str
    document_id: str
    chunk_count: int
    char_count: int
    embedding_model: str
    status: Literal["indexed", "failed"] = "indexed"


class RagDeleteResponse(BaseModel):
    company_id: str
    document_id: str
    deleted_chunks: int


class RagQueryRequest(BaseModel):
    company_id: str = Field(..., min_length=1, max_length=128)
    query: str = Field(..., min_length=1, max_length=1200)
    top_k: int = Field(default=4, ge=1, le=10)
    include_builtin_faq: bool = True


class SourceReference(BaseModel):
    source_type: Literal["document", "erp_tool", "faq"]
    title: str
    document_id: str | None = None
    reference: str
    excerpt: str
    score: float | None = None


class RagQueryResponse(BaseModel):
    company_id: str
    chunks: list[SourceReference]
    embedding_model: str
    prompt_injection_detected: bool = False


class ErpToolResult(BaseModel):
    tool_name: str = Field(..., min_length=1, max_length=100)
    summary: str = Field(default="")
    reporting_period: str | None = None
    currency: str = "INR"
    data: dict[str, Any] = Field(default_factory=dict)
    limitations: list[str] = Field(default_factory=list)


class ChatHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., max_length=4000)


class AssistantChatRequest(BaseModel):
    company_id: str = Field(..., min_length=1, max_length=128)
    user_role: str = Field(default="employee", max_length=64)
    question: str = Field(..., min_length=1, max_length=2000)
    currency: str = Field(default="INR", max_length=16)
    history: list[ChatHistoryMessage] = Field(default_factory=list, max_length=12)
    tool_results: list[ErpToolResult] = Field(default_factory=list, max_length=8)
    top_k: int = Field(default=4, ge=1, le=8)
    needs_clarification: bool = False
    clarification_prompt: str | None = None
    blocked_tools: list[str] = Field(default_factory=list)


class AssistantChatResponse(BaseModel):
    answer: str
    sources: list[SourceReference] = Field(default_factory=list)
    tools_used: list[str] = Field(default_factory=list)
    model_provider: str
    reporting_period: str | None = None
    currency: str = "INR"
    data_limitations: list[str] = Field(default_factory=list)
    prompt_injection_detected: bool = False
