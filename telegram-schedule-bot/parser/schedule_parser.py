"""Parse OCR-recognized text into structured schedule entries.

Expected table formats (common in Russian educational institutions):

Format A — rows per teacher:
    Иванов И.И. | 10:00 | Математика | 302
    Иванов И.И. | 12:00 | Физика     | 105

Format B — teacher appears once, lessons listed below:
    Иванов Иван Иванович
    10:00  Математика  ауд. 302
    12:00  Физика      ауд. 105

The parser tries both heuristics and returns the best result.
"""

from __future__ import annotations

import logging
import re

logger = logging.getLogger(__name__)

# Matches a full Russian name: Фамилия Имя Отчество (each capitalized)
_FIO_PATTERN = re.compile(
    r"([А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+\s+[А-ЯЁ][а-яё]+)"
)

# Matches abbreviated name: Иванов И.И. or Иванов И. И.
_FIO_SHORT_PATTERN = re.compile(
    r"([А-ЯЁ][а-яё]+\s+[А-ЯЁ]\.\s?[А-ЯЁ]\.)"
)

# Matches a time slot like 10:00, 9:30, 08:00
_TIME_PATTERN = re.compile(r"\b(\d{1,2}:\d{2})\b")

# Matches room/auditorium references
_ROOM_PATTERN = re.compile(r"(?:ауд\.?\s*|каб\.?\s*)(\S+)", re.IGNORECASE)


def _normalize_name(name: str) -> str:
    """Normalize whitespace in a name."""
    return " ".join(name.split())


def _extract_names(text: str) -> list[str]:
    """Extract all full names from text."""
    full = _FIO_PATTERN.findall(text)
    short = _FIO_SHORT_PATTERN.findall(text)
    return [_normalize_name(n) for n in full + short]


def parse_schedule(raw_text: str) -> list[dict]:
    """Parse raw OCR text into a list of schedule entry dicts.

    Each entry has keys: full_name, time_slot, subject, room.
    """
    entries: list[dict] = []

    # Try line-by-line parsing
    lines = raw_text.strip().splitlines()
    current_name: str | None = None

    for line in lines:
        line = line.strip()
        if not line:
            continue

        # Check if this line contains a full name
        names = _FIO_PATTERN.findall(line)
        short_names = _FIO_SHORT_PATTERN.findall(line)

        time_match = _TIME_PATTERN.search(line)

        if names and time_match:
            # Format A: name and time on the same line
            entry = _parse_inline_entry(line, _normalize_name(names[0]))
            if entry:
                entries.append(entry)
        elif short_names and time_match:
            entry = _parse_inline_entry(line, _normalize_name(short_names[0]))
            if entry:
                entries.append(entry)
        elif names and not time_match:
            # Format B: name on its own line — set context
            current_name = _normalize_name(names[0])
        elif short_names and not time_match:
            current_name = _normalize_name(short_names[0])
        elif time_match and current_name:
            # Continuation line under a name header
            entry = _parse_detail_line(line, current_name)
            if entry:
                entries.append(entry)

    logger.info("Parsed %d schedule entries", len(entries))
    return entries


def _parse_inline_entry(line: str, name: str) -> dict | None:
    """Parse a line that contains both a name and schedule info."""
    time_match = _TIME_PATTERN.search(line)
    if not time_match:
        return None

    time_slot = time_match.group(1)

    # Remove the name and time from line to extract subject/room
    remainder = line
    remainder = remainder.replace(name, "").strip()
    remainder = remainder.replace(time_slot, "").strip()
    remainder = re.sub(r"^[\s|—\-]+", "", remainder)

    room = ""
    room_match = _ROOM_PATTERN.search(remainder)
    if room_match:
        room = room_match.group(1)
        remainder = remainder[: room_match.start()].strip()

    # Clean up separators
    parts = [p.strip() for p in re.split(r"[|]", remainder) if p.strip()]
    subject = parts[0] if parts else remainder.strip()

    # If room wasn't found via pattern, check last part
    if not room and len(parts) > 1:
        room = parts[-1]
        subject = " ".join(parts[:-1])

    subject = re.sub(r"[\s|—\-]+$", "", subject).strip()

    if not subject:
        subject = "(не распознано)"

    return {
        "full_name": name,
        "time_slot": time_slot,
        "subject": subject,
        "room": room,
    }


def _parse_detail_line(line: str, name: str) -> dict | None:
    """Parse a detail line (time + subject + room) under a name header."""
    time_match = _TIME_PATTERN.search(line)
    if not time_match:
        return None

    time_slot = time_match.group(1)
    remainder = line[time_match.end():].strip()
    remainder = re.sub(r"^[\s—\-|]+", "", remainder)

    room = ""
    room_match = _ROOM_PATTERN.search(remainder)
    if room_match:
        room = room_match.group(1)
        remainder = remainder[: room_match.start()].strip()

    subject = remainder.strip() or "(не распознано)"
    subject = re.sub(r"[\s|—\-]+$", "", subject).strip()

    return {
        "full_name": name,
        "time_slot": time_slot,
        "subject": subject,
        "room": room,
    }


def match_names_to_users(
    parsed_names: list[str], registered_users: list[dict]
) -> dict[str, int]:
    """Match parsed names from OCR to registered users.

    Returns a mapping of full_name -> telegram_id for matched users.
    Supports fuzzy matching: abbreviated names (Иванов И.И.) match
    full names (Иванов Иван Иванович).
    """
    matched: dict[str, int] = {}

    for user in registered_users:
        user_name: str = user["full_name"]
        user_parts = user_name.split()
        if len(user_parts) < 2:
            continue

        surname = user_parts[0]
        initials = ""
        if len(user_parts) >= 3:
            initials = f"{user_parts[1][0]}.{user_parts[2][0]}."

        for parsed_name in parsed_names:
            # Exact match
            if parsed_name == user_name:
                matched[parsed_name] = user["telegram_id"]
                break
            # Abbreviated match: "Иванов И.И." matches "Иванов Иван Иванович"
            if initials:
                normalized_parsed = parsed_name.replace(" ", "")
                abbreviated = f"{surname}{initials}".replace(" ", "")
                if normalized_parsed == abbreviated:
                    matched[parsed_name] = user["telegram_id"]
                    break

    return matched
