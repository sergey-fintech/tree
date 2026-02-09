from __future__ import annotations

import aiosqlite
from config import DB_PATH


async def add_user(telegram_id: int, full_name: str) -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.execute(
            "INSERT INTO users (telegram_id, full_name) VALUES (?, ?) "
            "ON CONFLICT(telegram_id) DO UPDATE SET full_name = excluded.full_name",
            (telegram_id, full_name),
        )
        await db.commit()


async def get_user(telegram_id: int) -> dict | None:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT * FROM users WHERE telegram_id = ?", (telegram_id,)
        ) as cursor:
            row = await cursor.fetchone()
            return dict(row) if row else None


async def get_all_users() -> list[dict]:
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute("SELECT * FROM users") as cursor:
            return [dict(row) async for row in cursor]


async def find_users_by_names(names: list[str]) -> list[dict]:
    """Find registered users whose full_name matches any of the given names."""
    if not names:
        return []
    placeholders = ",".join("?" for _ in names)
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            f"SELECT * FROM users WHERE full_name IN ({placeholders})",
            names,
        ) as cursor:
            return [dict(row) async for row in cursor]


async def create_upload(admin_id: int, raw_text: str) -> int:
    async with aiosqlite.connect(DB_PATH) as db:
        cursor = await db.execute(
            "INSERT INTO uploads (admin_id, raw_text) VALUES (?, ?)",
            (admin_id, raw_text),
        )
        await db.commit()
        return cursor.lastrowid


async def add_schedule_entries(
    upload_id: int, entries: list[dict]
) -> None:
    async with aiosqlite.connect(DB_PATH) as db:
        await db.executemany(
            "INSERT INTO schedule_entries (upload_id, full_name, time_slot, subject, room) "
            "VALUES (?, ?, ?, ?, ?)",
            [
                (upload_id, e["full_name"], e["time_slot"], e["subject"], e.get("room", ""))
                for e in entries
            ],
        )
        await db.commit()


async def get_schedule_for_user(full_name: str) -> list[dict]:
    """Get the latest schedule entries for a given full_name."""
    async with aiosqlite.connect(DB_PATH) as db:
        db.row_factory = aiosqlite.Row
        async with db.execute(
            "SELECT se.* FROM schedule_entries se "
            "JOIN uploads u ON se.upload_id = u.id "
            "WHERE se.full_name = ? "
            "ORDER BY u.created DESC, se.time_slot ASC",
            (full_name,),
        ) as cursor:
            return [dict(row) async for row in cursor]
