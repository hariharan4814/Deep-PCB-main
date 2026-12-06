"""Windows-friendly real HTTP multipart example; prompts for the reviewer's password."""
import argparse
import getpass
import json
from contextlib import ExitStack
from pathlib import Path

import requests


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000")
    parser.add_argument("--username", default="reviewer")
    parser.add_argument("--image", required=True, type=Path)
    parser.add_argument("--reference", type=Path)
    parser.add_argument("--batch", default="")
    parser.add_argument("--detector", choices=["ultralytics", "keras"], default="ultralytics")
    args = parser.parse_args()
    base = args.base_url.rstrip("/")
    with requests.Session() as session:
        session.headers["Referer"] = base + "/"
        bootstrap = session.get(base + "/api/session/", timeout=30)
        bootstrap.raise_for_status()
        csrf = bootstrap.json()["data"]["csrf_token"]
        login = session.post(base + "/api/session/login/", headers={"X-CSRFToken": csrf},
                             json={"username": args.username, "password": getpass.getpass("Reviewer password: ")}, timeout=30)
        if not login.ok:
            print(json.dumps(login.json(), indent=2)); return 1
        csrf = login.json()["data"]["csrf_token"]  # login rotates the CSRF token
        with ExitStack() as stack:
            files = {"image": (args.image.name, stack.enter_context(args.image.open("rb")))}
            if args.reference:
                files["reference_image"] = (args.reference.name, stack.enter_context(args.reference.open("rb")))
            response = session.post(base + "/api/inspections/", data={"batch_id": args.batch, "detector": args.detector}, files=files,
                                    headers={"X-CSRFToken": csrf}, timeout=180)
        print("HTTP", response.status_code)
        print(json.dumps(response.json(), indent=2))
        return 0 if response.status_code == 201 else 2


if __name__ == "__main__":
    raise SystemExit(main())
