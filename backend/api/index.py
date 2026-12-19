"""Vercel Python serverless entrypoint."""
import os
import sys

# Ensure backend/ is on sys.path in Vercel's serverless runtime
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.insert(0, ROOT_DIR)

from app.main import app

__all__ = ["app"]
