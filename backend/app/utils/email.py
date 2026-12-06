import html
import logging
import os
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from typing import Any, Dict, Optional
from app.config import settings

logger = logging.getLogger(__name__)

_ROLE_LABELS = {
    "admin": "Administrator",
    "manager": "Sales Manager",
    "executive": "Sales Executive",
}

def _get_smtp_config() -> dict:
    host = (os.getenv("SMTP_HOST") or settings.SMTP_HOST or "").strip()
    port_raw = os.getenv("SMTP_PORT") or settings.SMTP_PORT or 587
    try:
        port = int(port_raw)
    except (TypeError, ValueError):
        port = 587
    user = (os.getenv("SMTP_USER") or settings.SMTP_USER or "").strip()
    password = (os.getenv("SMTP_PASSWORD") or settings.SMTP_PASSWORD or "").strip()
    from_email = (
        os.getenv("SMTP_FROM")
        or settings.SMTP_FROM
        or os.getenv("SMTP_FROM_EMAIL")
        or settings.SMTP_FROM_EMAIL
        or user
    ).strip()
    login_url = (
        os.getenv("APP_LOGIN_URL")
        or settings.APP_LOGIN_URL
        or "https://nyafaz-fieldforce.vercel.app"
    ).strip()

    return {
        "host": host,
        "port": port,
        "user": user,
        "password": password,
        "from_email": from_email,
        "login_url": login_url,
    }

def _build_onboarding_email(
    full_name: str,
    role: str,
    email: str,
    temp_password: str,
    login_url: str,
    is_reset: bool = False,
) -> tuple[str, str, str]:
    role_label = _ROLE_LABELS.get(role, role.title() if role in ("admin", "manager", "executive") else role)
    subject = (
        "Nyafaz FieldForce — Your Password Has Been Reset"
        if is_reset
        else "Welcome to Nyafaz FieldForce — Your Login Credentials"
    )
    heading = (
        "Password Reset Notification"
        if is_reset
        else "Welcome to Nyafaz FieldForce"
    )
    intro_text = (
        "Your administrator has reset your Nyafaz FieldForce account password. Use the temporary password below to log in and set your own password."
        if is_reset
        else "Your Nyafaz FieldForce account is ready. Please sign in using the temporary credentials below and set your own password immediately."
    )

    plain_text = (
        f"Hello {full_name},\n\n"
        f"{intro_text}\n\n"
        f"Full Name: {full_name}\n"
        f"Assigned Role: {role_label}\n"
        f"Login Email: {email}\n"
        f"Temporary Password: {temp_password}\n"
        f"Login & Set Password: {login_url}\n\n"
        "You will be required to set a new personal password on your first login.\n\n"
        "— Nyafaz FieldForce"
    )

    safe_name = html.escape(full_name)
    safe_role = html.escape(role_label)
    safe_email = html.escape(email)
    safe_pwd = html.escape(temp_password)
    safe_url = html.escape(login_url, quote=True)

    html_body = f"""<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>{html.escape(subject)}</title>
</head>
<body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
    <tr>
      <td style="background:#4f46e5;padding:24px 28px;color:#ffffff;">
        <h1 style="margin:0;font-size:20px;font-weight:700;">{heading}</h1>
        <p style="margin:6px 0 0;font-size:13px;color:#e0e7ff;">Nyafaz FieldForce</p>
      </td>
    </tr>
    <tr>
      <td style="padding:28px;">
        <p style="margin:0 0 14px;font-size:15px;">Hello <strong>{safe_name}</strong>,</p>
        <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#334155;">{intro_text}</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#f1f5f9;border-radius:8px;font-size:14px;margin-bottom:24px;">
          <tr>
            <td style="color:#64748b;width:155px;">Full Name</td>
            <td style="font-weight:600;color:#0f172a;">{safe_name}</td>
          </tr>
          <tr>
            <td style="color:#64748b;">Assigned Role</td>
            <td style="font-weight:600;color:#0f172a;">{safe_role}</td>
          </tr>
          <tr>
            <td style="color:#64748b;">Login Email</td>
            <td style="font-weight:600;color:#0f172a;">{safe_email}</td>
          </tr>
          <tr>
            <td style="color:#64748b;">Temporary Password</td>
            <td style="font-family:monospace;font-weight:700;font-size:15px;color:#4f46e5;">{safe_pwd}</td>
          </tr>
        </table>
        <p style="margin:0 0 22px;text-align:center;">
          <a href="{safe_url}" style="display:inline-block;padding:12px 24px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;border-radius:8px;">
            Login &amp; Set Password
          </a>
        </p>
        <p style="margin:0;font-size:12px;color:#64748b;">
          Or open directly: <a href="{safe_url}" style="color:#4f46e5;">{safe_url}</a>
        </p>
      </td>
    </tr>
  </table>
</body>
</html>"""

    return subject, plain_text, html_body

def send_onboarding_email(
    full_name: str,
    email: str,
    role: str,
    temp_password: str,
    login_url: Optional[str] = None,
    is_reset: bool = False,
) -> Dict[str, Any]:
    """
    Sends a live HTML + plain-text onboarding or password-reset email via SMTP.
    Supports port 587 (STARTTLS) and port 465 (SMTP_SSL).
    Catches SMTP/configuration errors cleanly and returns {"email_sent": False, "error": ...}.
    """
    cfg = _get_smtp_config()
    effective_login_url = (login_url or cfg["login_url"]).strip()

    if not (cfg["host"] and cfg["user"] and cfg["password"]):
        err_msg = "SMTP configuration is incomplete (SMTP_HOST, SMTP_USER, and SMTP_PASSWORD are required)."
        logger.warning("%s Target email: %s", err_msg, email)
        return {"email_sent": False, "error": err_msg}

    subject, plain_text, html_body = _build_onboarding_email(
        full_name=full_name,
        role=role,
        email=email,
        temp_password=temp_password,
        login_url=effective_login_url,
        is_reset=is_reset,
    )

    msg = MIMEMultipart("alternative")
    msg["Subject"] = subject
    msg["From"] = cfg["from_email"] or cfg["user"]
    msg["To"] = email
    msg.attach(MIMEText(plain_text, "plain", "utf-8"))
    msg.attach(MIMEText(html_body, "html", "utf-8"))

    try:
        if cfg["port"] == 465:
            with smtplib.SMTP_SSL(cfg["host"], cfg["port"], timeout=15) as server:
                server.login(cfg["user"], cfg["password"])
                server.send_message(msg)
        else:
            with smtplib.SMTP(cfg["host"], cfg["port"], timeout=15) as server:
                server.ehlo()
                server.starttls()
                server.ehlo()
                server.login(cfg["user"], cfg["password"])
                server.send_message(msg)
        logger.info("Sent %s email via SMTP to %s", "password reset" if is_reset else "onboarding", email)
        return {"email_sent": True}
    except Exception as exc:
        err_str = str(exc)
        logger.warning("Failed to dispatch SMTP email to %s: %s", email, err_str)
        return {"email_sent": False, "error": err_str}

def send_welcome_email(
    full_name: str,
    email: str,
    role: str,
    temp_password: str,
    is_reset: bool = False,
) -> Dict[str, Any]:
    """Backward-compatible wrapper around send_onboarding_email."""
    return send_onboarding_email(
        full_name=full_name,
        email=email,
        role=role,
        temp_password=temp_password,
        is_reset=is_reset,
    )
