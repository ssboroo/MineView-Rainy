from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field


class ApiKeyRequest(BaseModel):
    name: str = Field(default="demo", min_length=1, max_length=80)


class QueryRequest(BaseModel):
    cutoff: float | None = None
    gradeField: str | None = None
    cuMin: float | None = None
    auMin: float | None = None
    feMin: float | None = None
    lithology: str | None = None
    polygon: list[list[float]] | None = None


class ShareRequest(BaseModel):
    expires: str | None = "7d"
    expiresAt: str | None = None
    role: Literal["viewer", "commenter", "editor"] = "viewer"
    passcode: str | None = None
    lang: str = "mn"
    viewOnly: bool = True
    payload: dict[str, Any] = Field(default_factory=dict)


class AiQueryRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)
    lang: str = "mn"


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
