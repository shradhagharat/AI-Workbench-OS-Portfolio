import logging
import re
from io import BytesIO
from pathlib import Path
from sqlite3 import Connection

from pypdf import PdfReader

from database import connect

logger = logging.getLogger(__name__)
MAX_PDF_PAGES = 200
MAX_EXTRACTED_CHARS = 12 * 1024 * 1024
PASSAGE_SIZE = 1200
PASSAGE_OVERLAP = 150
SEARCH_LIMIT = 8
STOP_WORDS = frozenset(
    "a an and are as at be by can did do does for from had has have how i in is it me my of "
    "on or our please say tell than that the their them then there these they this to us "
    "was were what when where which who why will with would you your".split()
)
START_TIME_WORDING = re.compile(r"\b(?:starts?|starting|begins?|beginning|commenc(?:e|es|ing)|kick(?:s|ing)?[ -]+off|kickoff)\b")


class DocumentTextError(ValueError):
    pass


def extract_passages(content: bytes, extension: str) -> list[tuple[int | None, int, str]]:
    if not content:
        raise DocumentTextError("The file is empty.")
    if extension == ".txt":
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise DocumentTextError("Save the text file as UTF-8 and try again.") from None
        if text.startswith("%PDF-") or re.search(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]", text):
            raise DocumentTextError("The file must contain readable plain text.")
        passages = split_text(text, None)
        if not passages:
            raise DocumentTextError("The file must contain readable plain text.")
        return passages

    if not content.startswith(b"%PDF-"):
        raise DocumentTextError("The file is not a valid PDF.")
    passages = []
    extracted_chars = 0
    try:
        reader = PdfReader(BytesIO(content), strict=True)
        if reader.is_encrypted:
            raise DocumentTextError("Remove the PDF password and try again.")
        if len(reader.pages) > MAX_PDF_PAGES:
            raise DocumentTextError(f"Choose a PDF with {MAX_PDF_PAGES} pages or fewer.")
        for page_number, page in enumerate(reader.pages, start=1):
            text = page.extract_text()
            extracted_chars += len(text)
            if extracted_chars > MAX_EXTRACTED_CHARS:
                raise DocumentTextError("This PDF has too much extracted text. Split it into smaller files.")
            passages.extend(split_text(text, page_number))
    except DocumentTextError:
        raise
    except Exception:
        # PDF parsing can raise several errors for an invalid file.
        raise DocumentTextError("The PDF could not be read. Export a fresh copy and try again.") from None
    if not passages:
        raise DocumentTextError("The PDF has no selectable text. Upload a text-based PDF or a TXT file.")
    return passages


def split_text(text: str, page_number: int | None) -> list[tuple[int | None, int, str]]:
    text = " ".join(text.split())
    passages = []
    start = 0
    while start < len(text):
        end = min(start + PASSAGE_SIZE, len(text))
        if end < len(text):
            boundary = text.rfind(" ", end - PASSAGE_OVERLAP, end)
            if boundary != -1:
                end = boundary
        passages.append((page_number, len(passages) + 1, text[start:end].strip()))
        if end == len(text):
            break
        start = end - PASSAGE_OVERLAP
        boundary = text.find(" ", start, end)
        if boundary != -1:
            start = boundary + 1
    return passages


def index_document(connection: Connection, document_id: str, passages: list[tuple[int | None, int, str]]) -> None:
    connection.executemany(
        """
        INSERT INTO document_passages (document_id, ordinal, page_number, section, text)
        VALUES (?, ?, ?, ?, ?)
        """,
        [(document_id, ordinal, *passage) for ordinal, passage in enumerate(passages, start=1)],
    )


def backfill(path: Path) -> None:
    with connect(path) as connection:
        pending = connection.execute("""
            SELECT id FROM documents
            WHERE NOT EXISTS (SELECT 1 FROM document_passages WHERE document_id = documents.id)
        """).fetchall()
    for record in pending:
        document_id = record["id"]
        with connect(path) as connection:
            document = connection.execute("SELECT filename, content FROM documents WHERE id = ?", (document_id,)).fetchone()
        if document is None:
            continue
        try:
            passages = extract_passages(document["content"], Path(document["filename"]).suffix.lower())
        except DocumentTextError:
            logger.warning("Could not index a legacy document (ID %s). It remains in the library.", document_id)
            continue
        with connect(path) as connection:
            connection.execute("BEGIN IMMEDIATE")
            needed = connection.execute("""
                SELECT 1 FROM documents WHERE id = ?
                AND NOT EXISTS (SELECT 1 FROM document_passages WHERE document_id = documents.id)
            """, (document_id,)).fetchone()
            if needed:
                index_document(connection, document_id, passages)


def query_terms(question: str) -> list[str]:
    return list(dict.fromkeys(
        term for term in re.findall(r"[^\W_]+", question)
        if term not in STOP_WORDS and len(term) <= 80
    ))[:24]


def retrieve(path: Path, question: str) -> list[dict]:
    question = question.lower()
    terms = query_terms(question)
    if not terms:
        return []
    with connect(path) as connection:
        rows = search_passages(connection, terms)
        if not rows and START_TIME_WORDING.search(question):
            # Keep the primary keyword ranking. Expand common scheduling wording only on a miss.
            rows = search_passages(connection, ["start", "begin", "commence", "kickoff", "kick off"])
    return [dict(row) for row in rows]


def search_passages(connection: Connection, terms: list[str]):
    match_query = " OR ".join(f'"{term}"' for term in terms)
    return connection.execute("""
        SELECT p.document_id, d.filename, p.page_number, p.section, p.text
        FROM passage_search
        JOIN document_passages p ON p.id = passage_search.rowid
        JOIN documents d ON d.id = p.document_id
        WHERE passage_search MATCH ?
        ORDER BY bm25(passage_search), p.id LIMIT ?
    """, (match_query, SEARCH_LIMIT)).fetchall()
