import csv
import io
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any

from app.core.errors import AppError
from app.schemas.datasets import (
    ColumnMappingRequest,
    CsvValidationReport,
    PreviewRow,
)

MAX_STORED_WARNINGS = 50
SUPPORTED_DELIMITERS = (",", "\t", ";", "|")
TIMESTAMP_FORMATS = (
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%d %H:%M",
    "%Y-%m-%d",
    "%d/%m/%Y %H:%M:%S",
    "%d/%m/%Y %H:%M",
    "%d/%m/%Y",
    "%m/%d/%Y %H:%M:%S",
    "%m/%d/%Y %H:%M",
)


@dataclass
class ParsedMessageRow:
    source_row_number: int
    text_original: str
    timestamp_utc: datetime | None
    source: str | None
    topic: str | None
    external_message_id: str | None
    author_pseudonym: str | None
    warnings: list[str]


def decode_csv_bytes(raw_bytes: bytes) -> tuple[str, str]:
    """Decode uploaded CSV bytes without altering message text or emojis."""
    if not raw_bytes or len(raw_bytes.strip()) == 0:
        raise AppError("EMPTY_FILE", "The uploaded CSV file is empty.", 400)

    if raw_bytes.startswith((b"\xff\xfe", b"\xfe\xff")):
        try:
            return raw_bytes.decode("utf-16"), "utf-16"
        except UnicodeDecodeError as exc:
            raise AppError(
                "INVALID_ENCODING",
                "Unable to decode UTF-16 CSV file. Please export as UTF-8.",
                400,
            ) from exc

    if b"\x00" in raw_bytes:
        raise AppError(
            "INVALID_ENCODING",
            "Binary or unsupported encoding detected. Please upload a UTF-8 CSV file.",
            400,
        )

    try:
        return raw_bytes.decode("utf-8-sig"), "utf-8"
    except UnicodeDecodeError:
        pass

    try:
        return raw_bytes.decode("cp1252"), "cp1252"
    except UnicodeDecodeError as exc:
        raise AppError(
            "INVALID_ENCODING",
            "Invalid character encoding. Please save the CSV as UTF-8 and retry.",
            400,
        ) from exc


def detect_delimiter(text: str) -> str:
    sample_lines = "\n".join(text.splitlines()[:10])
    if not sample_lines.strip():
        return ","
    try:
        dialect = csv.Sniffer().sniff(sample_lines, delimiters="".join(SUPPORTED_DELIMITERS))
        if dialect.delimiter in SUPPORTED_DELIMITERS:
            return dialect.delimiter
    except csv.Error:
        pass
    return ","


def parse_csv_table(
    text: str, delimiter: str, max_rows: int
) -> tuple[list[str], list[tuple[int, list[str]]]]:
    """Parse CSV into (headers, [(source_row_number, row_cells), ...])."""
    reader = csv.reader(io.StringIO(text, newline=""), delimiter=delimiter)
    try:
        raw_headers = next(reader)
    except StopIteration as exc:
        raise AppError("EMPTY_FILE", "CSV file contains no header row.", 400) from exc

    headers = [h.strip() for h in raw_headers]
    if not headers or all(h == "" for h in headers):
        raise AppError("INVALID_CSV", "CSV header row is empty.", 400)

    if len(set(headers)) != len(headers):
        raise AppError(
            "DUPLICATE_HEADERS",
            "CSV contains duplicate column names. Rename duplicate headers and retry.",
            400,
        )

    rows: list[tuple[int, list[str]]] = []
    for row_number, row in enumerate(reader, start=2):
        if len(rows) >= max_rows:
            raise AppError(
                "ROW_LIMIT_EXCEEDED",
                f"CSV exceeds the maximum allowed row count ({max_rows}).",
                400,
                {"max_rows": max_rows},
            )
        rows.append((row_number, row))

    if not rows:
        raise AppError(
            "EMPTY_FILE",
            "CSV contains a header row but no message rows.",
            400,
        )

    return headers, rows


def suggest_column_mapping(headers: list[str]) -> ColumnMappingRequest:
    lower_map = {h.lower(): h for h in headers}

    def pick(candidates: tuple[str, ...]) -> str | None:
        for cand in candidates:
            if cand in lower_map:
                return lower_map[cand]
        return None

    text_col = (
        pick(("text_original", "text", "message", "body", "comment", "content"))
        or headers[0]
    )
    return ColumnMappingRequest(
        text_column=text_col,
        timestamp_column=pick(("timestamp_utc", "timestamp", "created_at", "date", "time")),
        source_column=pick(("source", "channel", "platform")),
        topic_column=pick(("topic", "category", "tag")),
        external_id_column=pick(("external_message_id", "external_id", "message_id", "id")),
        author_pseudonym_column=pick(("author_pseudonym", "author_id", "author", "user_id")),
    )


def parse_timestamp_to_utc(value: str) -> datetime | None:
    stripped = value.strip()
    if not stripped:
        return None
    normalized_iso = stripped[:-1] + "+00:00" if stripped.endswith("Z") else stripped
    try:
        dt = datetime.fromisoformat(normalized_iso)
        if dt.tzinfo is None:
            return dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except ValueError:
        pass

    for fmt in TIMESTAMP_FORMATS:
        try:
            return datetime.strptime(stripped, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


def validate_and_extract_rows(
    headers: list[str],
    raw_rows: list[tuple[int, list[str]]],
    mapping: ColumnMappingRequest,
    detected_encoding: str,
    detected_delimiter: str,
) -> tuple[list[ParsedMessageRow], CsvValidationReport, list[PreviewRow]]:
    """Validate mapped columns and extract messages while preserving raw text and emojis."""
    header_index = {name: idx for idx, name in enumerate(headers)}

    if mapping.text_column not in header_index:
        raise AppError(
            "INVALID_CSV_MAPPING",
            f"Mapped message column '{mapping.text_column}' was not found in CSV headers.",
            400,
            {"detected_columns": headers},
        )

    optional_fields = (
        ("timestamp_column", mapping.timestamp_column),
        ("source_column", mapping.source_column),
        ("topic_column", mapping.topic_column),
        ("external_id_column", mapping.external_id_column),
        ("author_pseudonym_column", mapping.author_pseudonym_column),
    )
    for field_name, col_name in optional_fields:
        if col_name is not None and col_name not in header_index:
            raise AppError(
                "INVALID_CSV_MAPPING",
                f"Mapped {field_name} '{col_name}' was not found in CSV headers.",
                400,
                {"detected_columns": headers},
            )

    text_idx = header_index[mapping.text_column]
    ts_idx = header_index[mapping.timestamp_column] if mapping.timestamp_column else None
    src_idx = header_index[mapping.source_column] if mapping.source_column else None
    topic_idx = header_index[mapping.topic_column] if mapping.topic_column else None
    ext_idx = header_index[mapping.external_id_column] if mapping.external_id_column else None
    author_idx = (
        header_index[mapping.author_pseudonym_column]
        if mapping.author_pseudonym_column
        else None
    )

    valid_rows: list[ParsedMessageRow] = []
    preview_rows: list[PreviewRow] = []
    warnings: list[str] = []
    invalid_rows = 0
    skipped_rows = 0
    invalid_timestamp_count = 0
    seen_texts: set[str] = set()
    duplicate_text_count = 0
    expected_cols = len(headers)

    def add_warning(msg: str) -> None:
        if len(warnings) < MAX_STORED_WARNINGS:
            warnings.append(msg)

    def get_cell(row: list[str], idx: int | None) -> str | None:
        if idx is None or idx >= len(row):
            return None
        return row[idx]

    def get_optional_clean(row: list[str], idx: int | None) -> str | None:
        val = get_cell(row, idx)
        if val is None:
            return None
        cleaned = val.strip()
        return cleaned if cleaned != "" else None

    for row_number, row in raw_rows:
        row_warnings: list[str] = []
        if len(row) != expected_cols:
            warn = (
                f"Row {row_number}: expected {expected_cols} columns, found {len(row)}."
            )
            row_warnings.append(warn)
            add_warning(warn)

        if text_idx >= len(row):
            invalid_rows += 1
            skipped_rows += 1
            warn = f"Row {row_number}: malformed row missing mapped message text column."
            add_warning(warn)
            continue

        # Preserve original text verbatim (emojis, Hinglish spelling, punctuation, casing)
        raw_text = row[text_idx]
        if raw_text.strip() == "":
            skipped_rows += 1
            invalid_rows += 1
            add_warning(f"Row {row_number}: empty message text skipped.")
            continue

        if raw_text in seen_texts:
            duplicate_text_count += 1
        else:
            seen_texts.add(raw_text)

        timestamp_utc: datetime | None = None
        raw_ts = get_optional_clean(row, ts_idx)
        if raw_ts is not None:
            parsed_ts = parse_timestamp_to_utc(raw_ts)
            if parsed_ts is None:
                invalid_timestamp_count += 1
                warn = f"Row {row_number}: invalid timestamp '{raw_ts}' stored as null."
                row_warnings.append(warn)
                add_warning(warn)
            else:
                timestamp_utc = parsed_ts

        parsed = ParsedMessageRow(
            source_row_number=row_number,
            text_original=raw_text,
            timestamp_utc=timestamp_utc,
            source=get_optional_clean(row, src_idx),
            topic=get_optional_clean(row, topic_idx),
            external_message_id=get_optional_clean(row, ext_idx),
            author_pseudonym=get_optional_clean(row, author_idx),
            warnings=row_warnings,
        )
        valid_rows.append(parsed)

        if len(preview_rows) < 5:
            preview_rows.append(
                PreviewRow(
                    source_row_number=parsed.source_row_number,
                    text_original=parsed.text_original,
                    timestamp_utc=parsed.timestamp_utc,
                    source=parsed.source,
                    topic=parsed.topic,
                    external_message_id=parsed.external_message_id,
                    author_pseudonym=parsed.author_pseudonym,
                    warnings=parsed.warnings,
                )
            )

    if duplicate_text_count > 0:
        add_warning(
            f"{duplicate_text_count} duplicate message text rows detected and preserved."
        )

    report = CsvValidationReport(
        total_rows=len(raw_rows),
        valid_rows=len(valid_rows),
        invalid_rows=invalid_rows,
        skipped_rows=skipped_rows,
        duplicate_text_count=duplicate_text_count,
        invalid_timestamp_count=invalid_timestamp_count,
        detected_encoding=detected_encoding,
        detected_delimiter=detected_delimiter,
        detected_columns=headers,
        selected_mapping=mapping,
        warnings=warnings,
    )
    return valid_rows, report, preview_rows


def build_raw_preview_dicts(
    headers: list[str], raw_rows: list[tuple[int, list[str]]], limit: int = 5
) -> list[dict[str, Any]]:
    preview: list[dict[str, Any]] = []
    for row_number, row in raw_rows[:limit]:
        item: dict[str, Any] = {"_row_number": row_number}
        for idx, col in enumerate(headers):
            item[col] = row[idx] if idx < len(row) else ""
        preview.append(item)
    return preview
