"""One-file backup and restore of the database, uploads and local audio/video."""

import json
import os
import shutil
import sqlite3
import tempfile
import uuid
import zipfile
from datetime import datetime

from flask import Blueprint, jsonify, request, send_file

from db import BASE_DIR, DB_PATH, UPLOADS_DIR, init_db

BACKUP_DIR = os.path.join(BASE_DIR, "backups")
APP_ID = "my-learning-hub"


def _snapshot(source: str, target: str) -> None:
    """Consistent database copy, safe while the app is running."""
    src, dst = sqlite3.connect(source), sqlite3.connect(target)
    try:
        src.backup(dst)
    finally:
        src.close()
        dst.close()


def _secrets(path: str, saved: dict = None) -> dict:
    """With saved=None, remove API keys and return them; otherwise put them back."""
    conn = sqlite3.connect(path)
    try:
        rows = dict(conn.execute("SELECT key, value FROM settings").fetchall())
        found = {}
        if saved is None:
            conn.execute("DELETE FROM sessions")
        for name in ("providers", "mcp_servers", "mcp_api_key", "fatwa_api_keys"):
            if saved is not None:
                if name in saved:
                    conn.execute(
                        "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                        (name, saved[name]),
                    )
                continue
            if name not in rows:
                continue
            found[name] = rows[name]
            if name == "mcp_api_key":
                clean = ""
            elif name == "fatwa_api_keys":
                clean = json.dumps({})
            else:
                try:
                    data = json.loads(rows[name] or "null")
                except Exception:
                    data = None
                if isinstance(data, dict):
                    for item in data.values():
                        if isinstance(item, dict):
                            item["api_key"] = ""
                    clean = json.dumps(data)
                elif isinstance(data, list):
                    for item in data:
                        if isinstance(item, dict):
                            item["api_key"] = ""
                    clean = json.dumps(data)
                else:
                    clean = json.dumps({})
            conn.execute(
                "INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)",
                (name, clean),
            )
        conn.commit()
        if saved is None:
            conn.execute("VACUUM")  # erase the removed keys from the file
        return found
    finally:
        conn.close()


def create_backup(include_keys: bool, include_media: bool, prefix: str = "backup") -> str:
    os.makedirs(BACKUP_DIR, exist_ok=True)
    stamp = datetime.now().strftime("%Y-%m-%d_%H%M%S")
    target = os.path.join(BACKUP_DIR, f"{prefix}_{stamp}_{uuid.uuid4().hex[:4]}.zip")
    missing = []
    with tempfile.TemporaryDirectory() as tmp:
        copy = os.path.join(tmp, "learning_hub.db")
        _snapshot(DB_PATH, copy)
        if not include_keys:
            _secrets(copy)
        with zipfile.ZipFile(target, "w", zipfile.ZIP_STORED) as z:
            z.write(copy, "learning_hub.db", compress_type=zipfile.ZIP_DEFLATED)
            for folder, _, files in os.walk(UPLOADS_DIR):
                for name in files:
                    if name.startswith("convert_"):
                        continue
                    full = os.path.join(folder, name)
                    z.write(full, "uploads/" + os.path.relpath(full, UPLOADS_DIR).replace(os.sep, "/"))
            if include_media:
                conn = sqlite3.connect(copy)
                try:
                    rows = conn.execute(
                        "SELECT id, local_file_path FROM lectures WHERE COALESCE(local_file_path, '') != ''"
                    ).fetchall()
                finally:
                    conn.close()
                uploads = os.path.abspath(UPLOADS_DIR) + os.sep
                for lecture_id, path in rows:
                    if os.path.abspath(path).startswith(uploads):
                        continue
                    if os.path.isfile(path):
                        z.write(path, f"media/{lecture_id}{os.path.splitext(path)[1].lower()}")
                    else:
                        missing.append(path)
            z.writestr("manifest.json", json.dumps({
                "app": APP_ID, "version": 1, "created": stamp,
                "includes_keys": include_keys, "missing_media": missing,
            }))
    return target


_MAX_ZIP_EXTRACT_BYTES = 500 * 1024 * 1024  # 500 MB per entry zip-bomb guard


def _extract(z: zipfile.ZipFile, name: str, folder: str, relative: str) -> str:
    dest = os.path.abspath(os.path.join(folder, relative))
    if not dest.startswith(os.path.abspath(folder) + os.sep):
        raise ValueError("The backup contains an unsafe file path.")
    info = z.getinfo(name)
    if info.file_size > _MAX_ZIP_EXTRACT_BYTES:
        raise ValueError(f"Backup entry too large: {relative}")
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    written = 0
    with z.open(name) as src, open(dest, "wb") as out:
        while True:
            chunk = src.read(65536)
            if not chunk:
                break
            written += len(chunk)
            if written > _MAX_ZIP_EXTRACT_BYTES:
                raise ValueError(f"Backup entry exceeded size limit: {relative}")
            out.write(chunk)
    return dest


def restore_backup(archive) -> dict:
    with zipfile.ZipFile(archive) as z, tempfile.TemporaryDirectory() as tmp:
        names = z.namelist()
        if "manifest.json" not in names or "learning_hub.db" not in names:
            raise ValueError("This is not a My Learning Hub backup.")
        manifest = json.loads(z.read("manifest.json"))
        if manifest.get("app") != APP_ID:
            raise ValueError("This is not a My Learning Hub backup.")
        if z.testzip():
            raise ValueError("The backup file is damaged.")
        incoming = _extract(z, "learning_hub.db", tmp, "learning_hub.db")
        check = sqlite3.connect(incoming)
        try:
            tables = {r[0] for r in check.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            ok = check.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        finally:
            check.close()
        if not ok or not {"lectures", "settings", "notes"} <= tables:
            raise ValueError("The database in this backup is damaged.")

        safety = create_backup(True, False, "before_restore")
        if not manifest.get("includes_keys"):
            current = os.path.join(tmp, "current.db")
            _snapshot(DB_PATH, current)
            _secrets(incoming, _secrets(current))

        # Stage uploads first, swap DB safely, then copy uploads into live dir
        staged_uploads = os.path.join(tmp, "uploads")
        for name in names:
            if name.startswith("uploads/") and not name.endswith("/"):
                _extract(z, name, staged_uploads, name[len("uploads/"):])
        _snapshot(incoming, DB_PATH)
        if os.path.isdir(staged_uploads):
            for root_dir, _, files in os.walk(staged_uploads):
                for fname in files:
                    src_f = os.path.join(root_dir, fname)
                    rel = os.path.relpath(src_f, staged_uploads)
                    dst_f = os.path.abspath(os.path.join(UPLOADS_DIR, rel))
                    if dst_f.startswith(os.path.abspath(UPLOADS_DIR) + os.sep):
                        os.makedirs(os.path.dirname(dst_f), exist_ok=True)
                        shutil.copy2(src_f, dst_f)
        init_db()

        conn = sqlite3.connect(DB_PATH)
        try:
            for name in names:
                if not name.startswith("media/"):
                    continue
                file_name = os.path.basename(name)
                lecture_id = os.path.splitext(file_name)[0]
                row = conn.execute("SELECT local_file_path FROM lectures WHERE id = ?", (lecture_id,)).fetchone()
                if row and not os.path.isfile(row[0] or ""):
                    dest = _extract(z, name, UPLOADS_DIR, os.path.join("restored_media", file_name))
                    conn.execute("UPDATE lectures SET local_file_path = ? WHERE id = ?", (dest, lecture_id))
            conn.commit()
        finally:
            conn.close()
        return {"safety_copy": safety, "missing_media": manifest.get("missing_media", [])}


bp = Blueprint("backup", __name__)


@bp.route("/api/backup", methods=["GET"])
def download():
    try:
        path = create_backup(request.args.get("keys") == "1", request.args.get("media") != "0")
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500
    # Keep only the three newest downloadable copies and five safety copies.
    for pfx, keep in (("backup_", 3), ("before_restore_", 5)):
        old = sorted(f for f in os.listdir(BACKUP_DIR) if f.startswith(pfx))[:-keep]
        for name in old:
            try:
                os.remove(os.path.join(BACKUP_DIR, name))
            except OSError:
                pass
    return send_file(path, as_attachment=True, download_name=os.path.basename(path))


@bp.route("/api/restore", methods=["POST"])
def restore():
    upload = request.files.get("file")
    if not upload:
        return jsonify({"error": "Choose a backup file."}), 400
    try:
        return jsonify(restore_backup(upload.stream))
    except Exception as exc:
        return jsonify({"error": str(exc)}), 400
