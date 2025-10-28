from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.src.paths import REPO_ROOT, DATA_DIR
from app.routes.stars import router as stars_router
from app.routes.waves import router as waves_router
from app.routes.worlds import router as worlds_router
import os

app = FastAPI(title="Cosmic Conversations API")

# CORS for Vite
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ⬇️ Include routers exactly once.
# If your routers already define prefixes (e.g., APIRouter(prefix="/api/stars")),
# this is all you need:
app.include_router(stars_router)
app.include_router(waves_router)
app.include_router(worlds_router)

# If your routers do NOT have prefixes defined inside the files,
# comment out the 3 lines above and use:
# app.include_router(stars_router,  prefix="/api/stars",  tags=["stars"])
# app.include_router(waves_router,  prefix="/api/waves",  tags=["waves"])
# app.include_router(worlds_router, prefix="/api/worlds", tags=["worlds"])

@app.get("/api/health")
def health():
    return {"ok": True}

@app.get("/")
def root():
    return {"message": "Cosmic Conversations API is running. See /docs for endpoints."}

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