# backend/app/main.py
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
import os

from app.src.paths import REPO_ROOT, DATA_DIR
from app.routes.stars import router as stars_router
from app.routes.waves import router as waves_router
from app.routes.worlds import router as worlds_router

app = FastAPI(title="Cosmic Conversations API")

# CORS for local Vite dev; in Render (same-origin) this is harmless
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- API routers (they already have /api/* prefixes inside the files) ---
app.include_router(stars_router)
app.include_router(waves_router)
app.include_router(worlds_router)

@app.get("/api/health")
def health():
    return {"ok": True}

@app.get("/api/debug/paths")
def debug_paths():
    def safe_ls(p):
        try:
            return sorted(os.listdir(p))
        except Exception as e:
            return f"ERR: {e}"
    return {
        "REPO_ROOT": str(REPO_ROOT),
        "DATA_DIR": str(DATA_DIR),
        "data_exists": os.path.exists(DATA_DIR),
        "data_ls": safe_ls(DATA_DIR),
        "gw_events_dir": os.path.join(str(DATA_DIR), "gw_events"),
        "gw_events_dir_exists": os.path.exists(os.path.join(DATA_DIR, "gw_events")),
        "gw_events_ls": safe_ls(os.path.join(DATA_DIR, "gw_events")),
    }

# -------------------- Serve React build if present --------------------
# Try a few common locations for the Vite dist folder
CANDIDATES = [
    os.path.join(REPO_ROOT, "Cosmic-Conversations-frontend", "dist"),
    os.path.join(REPO_ROOT, "frontend", "dist"),
    os.path.join(REPO_ROOT, "dist"),
]
FRONTEND_DIST = next((p for p in CANDIDATES if os.path.exists(p)), None)

if FRONTEND_DIST:
    # Mount at root; /api/* continues to be handled by the routers above
    app.mount("/", StaticFiles(directory=FRONTEND_DIST, html=True), name="frontend")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        # Let API paths fall through to the API (avoid catching /api/*)
        if full_path.startswith("api/"):
            raise HTTPException(status_code=404)
        index_path = os.path.join(FRONTEND_DIST, "index.html")
        return FileResponse(index_path)
else:
    # No build found: keep a simple JSON message at "/"
    @app.get("/")
    def root():
        return JSONResponse(
            {
                "message": "Cosmic Conversations API is running. Build the frontend to serve the UI here.",
                "hint": "cd Cosmic-Conversations-frontend && npm ci && npm run build",
            }
        )
