"""Creates a task in Mailora with the standard library only.

Permission: tasks:write. Run: python create_task.py "Call the plumber"
"""

import json
import os
import sys
import urllib.error
import urllib.request
import uuid

API = "https://api.mailora.me/v1"


def create_task(title: str) -> dict:
    request = urllib.request.Request(
        f"{API}/tasks",
        method="POST",
        data=json.dumps({"title": title}).encode(),
        headers={
            "Authorization": f"Bearer {os.environ['MAILORA_API_KEY']}",
            "Content-Type": "application/json",
            # Sending the same key again never creates a second task.
            "Idempotency-Key": str(uuid.uuid4()),
        },
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return json.load(response)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    try:
        print(json.dumps(create_task(sys.argv[1]), indent=2, ensure_ascii=False))
    except urllib.error.HTTPError as error:
        sys.exit(f"Mailora answered {error.code}: {error.read().decode()}")
