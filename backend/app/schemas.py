from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ApiKeyRequest(BaseModel):
    name: str = Field(default="demo", min_length=1, max_length=80)


class QueryRequest(BaseModel):
    stage: Literal["2024 Q1","2024 Q3","2025 Q1","2025 Q4","2026 Q2"] | None = None
    bbox: list[float] | None = Field(default=None, min_length=6, max_length=6)
    zMin: float | None = None
    zMax: float | None = None
    cutoff: float | None = None
    gradeField: str | None = None
    cuMin: float | None = None
    auMin: float | None = None
    feMin: float | None = None
    lithology: str | None = None
    polygon: list[list[float]] | None = None


class ShareRequest(BaseModel):
    recipientEmail: str | None = Field(default=None, max_length=254)
    expires: str | None = "7d"
    expiresAt: str | None = None
    role: str = "viewer"
    passcode: str | None = None
    lang: str = "mn"
    viewOnly: bool = True
    payload: dict[str, Any] = Field(default_factory=dict)
    maxViews: int | None = None
    watermark: str | None = None


class AiQueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    lang: str = "mn"
    sessionId: str | None = None
    datasetId: str | None = None


class LicenseActivateRequest(BaseModel):
    key: str = Field(min_length=8, max_length=4000)


class LicenseResponse(BaseModel):
    tier: str
    org: str
    seats: int
    expires_at: str
    features: list[str]
    source: str
    valid: bool
    error: str | None = None
