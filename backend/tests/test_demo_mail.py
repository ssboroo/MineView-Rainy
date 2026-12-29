from unittest.mock import Mock
import pytest
from fastapi import HTTPException
from app.demo_mail import fields, notify


def test_lead_destination_is_fixed():
    store, sns = Mock(), Mock()
    topic = "arn:aws:sns:ap-southeast-2:000000000000:MineView-Demo"
    lead = dict(fields(dict(email="test@example.org", topic="other", message="Хүсэлт")), id="1", createdAt="now")
    sns.publish.return_value = {"MessageId":"ok"}
    notify(store, lead, topic, sns)
    assert sns.publish.call_args.kwargs["TopicArn"] == topic
    assert "Хүсэлт" in sns.publish.call_args.kwargs["Message"]
    assert store.put.call_args.args[2]["notification"] == "published"
    sns.publish.side_effect = RuntimeError()
    notify(store, lead, topic, sns)
    assert store.put.call_args.args[2] == {**lead,"notification":"failed"}
    with pytest.raises(HTTPException):
        fields({"email":"bad"})
