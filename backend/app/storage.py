from __future__ import annotations

import hashlib
import hmac
import time
import tempfile
from fastapi import HTTPException
from pathlib import Path
from typing import Protocol
from urllib.parse import quote

from .config import get_settings


class StorageAdapter(Protocol):
    provider: str

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None: ...
    def get_bytes(self, key: str) -> bytes | None: ...
    def public_url(self, key: str) -> str: ...
    def presign_put(self, key: str, content_type: str, expires: int = 900) -> dict: ...
    def presign_get(self, key: str, expires: int = 900) -> dict: ...


class LocalStorageAdapter:
    provider = "local"

    def __init__(self) -> None:
        settings = get_settings()
        self.root = Path(settings.local_data_dir) / "objects"
        self.root.mkdir(parents=True, exist_ok=True)
        self.secret = settings.local_signing_secret.encode()
        self.base = settings.public_base_url.rstrip("/")

    def _path(self, key: str) -> Path:
        if (not isinstance(key,str) or not key or "\x00" in key or "\\" in key
                or any(part in ("",".","..") for part in key.split("/"))):
            raise HTTPException(400,"Invalid object name")
        path=(self.root/key).resolve()
        if self.root.resolve() not in path.parents:
            raise HTTPException(400,"Invalid object name")
        return path

    @staticmethod
    def _publish(path: Path, data: bytes) -> None:
        with tempfile.NamedTemporaryFile(dir=path.parent,delete=False) as file:
            temp=Path(file.name)
            try:
                file.write(data)
                file.close()
                temp.replace(path)
            finally:
                temp.unlink(missing_ok=True)

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None:
        path=self._path(key)
        path.parent.mkdir(parents=True,exist_ok=True)
        self._publish(path,data)
        self._publish(self._path(key+".ctype"),content_type.encode())

    def get_bytes(self, key: str) -> bytes | None:
        path=self._path(key)
        return path.read_bytes() if path.is_file() else None

    def public_url(self, key: str) -> str:
        return f"{self.base}/api/v1/storage/objects/{quote(key)}"

    def _sign(self, method: str, key: str, expires: int) -> str:
        self._path(key)
        exp = str(int(time.time()) + expires)
        sig = hmac.new(self.secret, f"{method}:{key}:{exp}".encode(), hashlib.sha256).hexdigest()
        return f"{exp}.{sig}"

    def verify(self, method: str, key: str, token: str) -> bool:
        try:
            exp, sig = token.split(".", 1)
        except ValueError:
            return False
        if not token.isascii() or not exp.isdigit() or len(exp)>12 or int(exp) < time.time():
            return False
        expected = hmac.new(self.secret, f"{method}:{key}:{exp}".encode(), hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, sig)

    def presign_put(self, key: str, content_type: str, expires: int = 900) -> dict:
        token = self._sign("PUT", key, expires)
        return {
            "url": f"{self.base}/api/v1/storage/upload?key={quote(key)}&token={token}",
            "method": "PUT",
            "headers": {"Content-Type": content_type},
            "expiresIn": expires,
        }

    def presign_get(self, key: str, expires: int = 900) -> dict:
        token = self._sign("GET", key, expires)
        return {
            "url": f"{self.base}/api/v1/storage/download?key={quote(key)}&token={token}",
            "method": "GET",
            "expiresIn": expires,
        }


class S3StorageAdapter:
    provider = "s3"

    def __init__(self) -> None:
        import boto3

        settings = get_settings()
        if not settings.aws_s3_bucket:
            raise RuntimeError("STORAGE_PROVIDER=s3 requires AWS_S3_BUCKET")
        self.bucket = settings.aws_s3_bucket
        self.region = settings.aws_region
        self.cloudfront = settings.aws_cloudfront_domain
        self.client = boto3.client("s3", region_name=self.region)

    def put_bytes(self, key: str, data: bytes, content_type: str) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data, ContentType=content_type)

    def get_bytes(self, key: str) -> bytes | None:
        try:
            obj = self.client.get_object(Bucket=self.bucket, Key=key)
            return obj["Body"].read()
        except Exception:
            return None

    def public_url(self, key: str) -> str:
        if self.cloudfront:
            host = self.cloudfront.replace("https://", "").replace("http://", "")
            return f"https://{host}/{key}"
        return f"https://{self.bucket}.s3.{self.region}.amazonaws.com/{key}"

    def presign_put(self, key: str, content_type: str, expires: int = 900) -> dict:
        url = self.client.generate_presigned_url(
            "put_object",
            Params={"Bucket": self.bucket, "Key": key, "ContentType": content_type},
            ExpiresIn=expires,
        )
        return {"url": url, "method": "PUT", "headers": {"Content-Type": content_type}, "expiresIn": expires}

    def presign_get(self, key: str, expires: int = 900) -> dict:
        url = self.client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self.bucket, "Key": key},
            ExpiresIn=expires,
        )
        return {"url": url, "method": "GET", "expiresIn": expires}


_storage: StorageAdapter | None = None


def get_storage() -> StorageAdapter:
    global _storage
    if _storage is None:
        settings = get_settings()
        use_s3 = settings.storage_provider == "s3" or bool(settings.aws_s3_bucket)
        _storage = S3StorageAdapter() if use_s3 else LocalStorageAdapter()
    return _storage
