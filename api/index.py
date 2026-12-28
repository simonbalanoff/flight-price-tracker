"""Single Vercel function for Flask. Vercel serves the built React files."""
from app import app

__all__ = ["app"]
