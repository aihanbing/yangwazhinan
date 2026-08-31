from __future__ import annotations

import argparse
import re
from pathlib import Path
from typing import Iterable

from docx import Document
from docx.document import Document as DocumentType
from docx.oxml.ns import qn
from docx.table import Table, _Cell
from docx.text.paragraph import Paragraph


def normalize_space(text: str) -> str:
    text = text.replace("\u00a0", " ")
    text = re.sub(r"[ \t\r\f\v]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    return text.strip()


def escape_markdown_cell(text: str) -> str:
    text = normalize_space(text)
    text = text.replace("\\", "\\\\")
    text = text.replace("|", "\\|")
    text = text.replace("\n", "<br>")
    return text


def escape_link_label(text: str) -> str:
    return text.replace("[", "\\[").replace("]", "\\]")


def iter_block_items(parent: DocumentType | _Cell) -> Iterable[Paragraph | Table]:
    if isinstance(parent, DocumentType):
        parent_elm = parent.element.body
        parent_obj = parent
    else:
        parent_elm = parent._tc
        parent_obj = parent

    for child in parent_elm.iterchildren():
        if child.tag == qn("w:p"):
            yield Paragraph(child, parent_obj)
        elif child.tag == qn("w:tbl"):
            yield Table(child, parent_obj)


def run_text(run_elm) -> str:
    parts: list[str] = []
    for node in run_elm.iter():
        if node.tag in {qn("w:t"), qn("w:delText")}:
            parts.append(node.text or "")
        elif node.tag == qn("w:tab"):
            parts.append("\t")
        elif node.tag in {qn("w:br"), qn("w:cr")}:
            parts.append("\n")
    return "".join(parts)


def paragraph_text(paragraph: Paragraph) -> str:
    parts: list[str] = []
    for child in paragraph._p.iterchildren():
        if child.tag == qn("w:hyperlink"):
            label = normalize_space("".join(run_text(run) for run in child.iter(qn("w:r"))))
            rel_id = child.get(qn("r:id"))
            target = ""
            if rel_id and rel_id in paragraph.part.rels:
                target = paragraph.part.rels[rel_id].target_ref
            if label and target:
                parts.append(f"[{escape_link_label(label)}]({target})")
            else:
                parts.append(label)
        elif child.tag == qn("w:r"):
            parts.append(run_text(child))
    return normalize_space("".join(parts))


def paragraph_list_level(paragraph: Paragraph) -> int:
    p_pr = paragraph._p.pPr
    if p_pr is None or p_pr.numPr is None or p_pr.numPr.ilvl is None:
        return 0
    try:
        return int(p_pr.numPr.ilvl.val)
    except (TypeError, ValueError):
        return 0


def table_cell_markdown(cell: _Cell) -> str:
    chunks: list[str] = []
    for block in iter_block_items(cell):
        if isinstance(block, Paragraph):
            text = paragraph_text(block)
            if text:
                chunks.append(text)
        elif isinstance(block, Table):
            rows = [" / ".join(paragraph_text(p) for p in nested_cell.paragraphs).strip() for row in block.rows for nested_cell in row.cells]
            text = " | ".join(value for value in rows if value)
            if text:
                chunks.append(text)
    return escape_markdown_cell("\n".join(chunks))


def table_to_markdown(table: Table) -> list[str]:
    matrix: list[list[str]] = []
    for row in table.rows:
        matrix.append([table_cell_markdown(cell) for cell in row.cells])

    if not matrix:
        return []

    max_cols = max(len(row) for row in matrix)
    normalized = [row + [""] * (max_cols - len(row)) for row in matrix]
    header = normalized[0]
    body = normalized[1:]

    lines = [
        "| " + " | ".join(header) + " |",
        "| " + " | ".join(["---"] * max_cols) + " |",
    ]
    for row in body:
        lines.append("| " + " | ".join(row) + " |")
    return lines


def heading_level(style_name: str, has_promoted_title: bool) -> int | None:
    match = re.match(r"Heading\s+([1-6])$", style_name)
    if not match:
        return None
    level = int(match.group(1))
    return min(level + 1, 6) if has_promoted_title else level


def convert(input_path: Path, output_path: Path) -> None:
    document = Document(input_path)
    markdown: list[str] = []
    list_counters: dict[int, int] = {}
    promoted_title = False
    seen_structural_heading = False

    for block in iter_block_items(document):
        if isinstance(block, Table):
            list_counters.clear()
            table_lines = table_to_markdown(block)
            if table_lines:
                markdown.extend(["", *table_lines, ""])
            continue

        text = paragraph_text(block)
        if not text:
            continue

        style_name = block.style.name if block.style is not None else ""
        level = heading_level(style_name, promoted_title)

        if level is not None:
            seen_structural_heading = True
            list_counters.clear()
            markdown.extend(["", f"{'#' * level} {text}", ""])
            continue

        if not promoted_title and not seen_structural_heading:
            promoted_title = True
            list_counters.clear()
            markdown.extend([f"# {text}", ""])
            continue

        lower_style = style_name.lower()
        indent = "  " * paragraph_list_level(block)
        if "list bullet" in lower_style:
            markdown.append(f"{indent}- {text}")
            continue
        if "list number" in lower_style:
            level_no = paragraph_list_level(block)
            list_counters[level_no] = list_counters.get(level_no, 0) + 1
            for key in list(list_counters):
                if key > level_no:
                    del list_counters[key]
            markdown.append(f"{indent}{list_counters[level_no]}. {text}")
            continue

        list_counters.clear()
        markdown.extend([text, ""])

    body = "\n".join(markdown)
    body = re.sub(r"\n{3,}", "\n\n", body).strip() + "\n"
    output_path.write_text(body, encoding="utf-8", newline="\n")


def main() -> None:
    parser = argparse.ArgumentParser(description="Convert a DOCX report to GitHub-flavored Markdown.")
    parser.add_argument("input", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    convert(args.input, args.output)


if __name__ == "__main__":
    main()
