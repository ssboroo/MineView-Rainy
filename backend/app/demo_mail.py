"""Send saved demo requests only to the deployment's fixed SNS topic."""
import logging
import re
from threading import Lock
from time import monotonic
from collections import deque

import boto3
from botocore.config import Config
from fastapi import HTTPException

logger = logging.getLogger(__name__)
_lock = Lock()
_recent = deque()


def fields(body):
    clean = {}
    for key, length in (("name", 120), ("email", 254), ("company", 160), ("message", 3000)):
        value = body.get(key, "")
        if not isinstance(value, str) or len(value) > length or "\x00" in value:
            raise HTTPException(400, "Invalid " + key)
        clean[key] = value.strip()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", clean["email"]):
        raise HTTPException(400, "Invalid email")
    return clean


def notify(store, lead, topic, client=None):
    if not topic:
        return
    try:
        with _lock:
            now = monotonic()
            while _recent and _recent[0] < now - 60:
                _recent.popleft()
            if len(_recent) >= 10:
                store.put("lead", lead["id"], {**lead, "notification": "rate_limited"})
                return
            _recent.append(now)
        sns = client or boto3.client("sns", region_name=topic.split(":")[3],
            config=Config(connect_timeout=3, read_timeout=5, retries={"max_attempts": 2}))
        message = ("MineView · Демо хүсэлт\n\n"
                   f"Нэр: {lead['name']}\nИмэйл: {lead['email']}\n"
                   f"Байгууллага: {lead['company']}\n\n{lead['message']}\n\n"
                   f"{lead['createdAt']} · {lead['id']}")
        result = sns.publish(TopicArn=topic, Subject="MineView | Demo request", Message=message)
        state = {"notification": "published", "notificationId": result["MessageId"]}
    except Exception as exc:
        logger.warning("Demo notification %s failed (%s)", lead["id"], type(exc).__name__)
        state = {"notification": "failed"}
    store.put("lead", lead["id"], {**lead, **state})
