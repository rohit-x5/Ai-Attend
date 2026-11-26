import os
import re
from typing import Any
from urllib.parse import quote

import requests


def normalize_whatsapp_digits(whatsapp_no: str) -> str:
    """Return digits-only representation for WhatsApp APIs and wa.me links."""
    return re.sub(r"\D", "", whatsapp_no.strip())


def mask_whatsapp_no(whatsapp_no: str) -> str:
    """Mask all but the last 4 digits of a WhatsApp number."""
    digits = normalize_whatsapp_digits(whatsapp_no)
    if len(digits) <= 4:
        return "****"
    return f"{'*' * (len(digits) - 4)}{digits[-4:]}"


def is_whatsapp_api_configured() -> bool:
    """Return True if Meta WhatsApp Cloud API or Twilio WhatsApp is configured."""
    meta_ready = bool(
        os.getenv("WHATSAPP_CLOUD_TOKEN") and os.getenv("WHATSAPP_PHONE_NUMBER_ID")
    )
    twilio_ready = bool(
        os.getenv("TWILIO_ACCOUNT_SID")
        and os.getenv("TWILIO_AUTH_TOKEN")
        and os.getenv("TWILIO_WHATSAPP_FROM")
    )
    return meta_ready or twilio_ready


def send_whatsapp_otp(whatsapp_no: str, user_id: str, otp: str) -> dict[str, Any]:
    """
    Deliver the OTP to the user's WhatsApp number via Meta Cloud API or Twilio
    when configured; otherwise log to server stdout and return test-mode metadata
    plus a wa.me forwarding link.
    """
    digits = normalize_whatsapp_digits(whatsapp_no)
    message_text = (
        f"Your AI Attendance login OTP for User ID {user_id} is: {otp}. "
        f"Valid for 5 minutes."
    )

    meta_token = os.getenv("WHATSAPP_CLOUD_TOKEN", "").strip()
    meta_phone_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
    meta_template = os.getenv("WHATSAPP_TEMPLATE_NAME", "").strip()

    if meta_token and meta_phone_id:
        url = f"https://graph.facebook.com/v21.0/{meta_phone_id}/messages"
        headers = {
            "Authorization": f"Bearer {meta_token}",
            "Content-Type": "application/json",
        }
        if meta_template:
            payload: dict[str, Any] = {
                "messaging_product": "whatsapp",
                "to": digits,
                "type": "template",
                "template": {
                    "name": meta_template,
                    "language": {"code": "en_US"},
                    "components": [
                        {
                            "type": "body",
                            "parameters": [{"type": "text", "text": otp}],
                        }
                    ],
                },
            }
        else:
            payload = {
                "messaging_product": "whatsapp",
                "to": digits,
                "type": "text",
                "text": {"body": message_text},
            }

        resp = requests.post(url, json=payload, headers=headers, timeout=15)
        if not resp.ok:
            raise RuntimeError(
                f"WhatsApp Cloud API delivery failed ({resp.status_code}): {resp.text}"
            )
        return {
            "delivery_mode": "whatsapp_api",
            "provider": "meta_cloud",
            "masked_whatsapp": mask_whatsapp_no(whatsapp_no),
        }

    twilio_sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
    twilio_token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
    twilio_from = os.getenv("TWILIO_WHATSAPP_FROM", "").strip()

    if twilio_sid and twilio_token and twilio_from:
        url = f"https://api.twilio.com/2010-04-01/Accounts/{twilio_sid}/Messages.json"
        to_number = f"whatsapp:+{digits}"
        resp = requests.post(
            url,
            data={"From": twilio_from, "To": to_number, "Body": message_text},
            auth=(twilio_sid, twilio_token),
            timeout=15,
        )
        if not resp.ok:
            raise RuntimeError(
                f"Twilio WhatsApp delivery failed ({resp.status_code}): {resp.text}"
            )
        return {
            "delivery_mode": "whatsapp_api",
            "provider": "twilio",
            "masked_whatsapp": mask_whatsapp_no(whatsapp_no),
        }

    # Test / local fallback when no WhatsApp Business API credentials are configured
    print(f"[WhatsApp OTP - TEST MODE] User={user_id} To=+{digits} OTP={otp}")
    wa_link = f"https://wa.me/{digits}?text={quote(message_text)}"
    return {
        "delivery_mode": "test_mode",
        "provider": "none",
        "masked_whatsapp": mask_whatsapp_no(whatsapp_no),
        "demo_otp": otp,
        "whatsapp_link": wa_link,
    }
