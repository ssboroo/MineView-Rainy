"""Provision the first operator interactively inside the production container."""
from getpass import getpass

from app.auth import register_user
from app.config import get_settings
from app.db import get_store
from app.production import validate_production


def main():
    config = get_settings()
    validate_production(config)
    if not config.mineview_production or get_store().backend != "postgis":
        raise SystemExit("Production PostGIS is required")
    if any(user.get("role") == "admin" for user in get_store().list("user")):
        raise SystemExit("An administrator already exists")
    email = input("Administrator email: ").strip()
    password = getpass("Administrator password: ")
    if "@" not in email or len(password) < 16 or password != getpass("Confirm password: "):
        raise SystemExit("Invalid email or passwords do not match the 16 character minimum")
    register_user(email, password, "admin")
    print("Administrator created")


if __name__ == "__main__":
    main()
