#!/usr/bin/env python3
"""Build a browsable AI-in-dentistry resource database from readme.md."""

from __future__ import annotations

import csv
import json
import re
from collections import Counter
from pathlib import Path
from typing import Any
from urllib.parse import urlparse


ROOT = Path(__file__).resolve().parents[1]
README = ROOT / "readme.md"
DATA_DIR = ROOT / "data"
JSON_OUT = DATA_DIR / "papers.json"
JS_OUT = DATA_DIR / "papers.js"
CSV_OUT = DATA_DIR / "papers.csv"

SKIP_SECTIONS = {
    "Table of Contents",
    "News",
    "Contributing",
    "License",
    "Acknowledgments",
}

METHOD_PATTERNS = {
    "3D": r"\b3d\b",
    "CNN": r"\bcnns?\b|convolutional",
    "Diffusion": r"\bdiffusion\b",
    "GAN": r"\bgan\b|generative adversarial",
    "Graph": r"\bgraph\b|\bgcn\b|\bgnn\b",
    "Machine Learning": r"\bmachine[- ]learning\b",
    "MLLM": r"\bmllm\b|multimodal large language",
    "SAM": r"\bsam\b|segment anything",
    "Transformer": r"\btransformer\b",
    "U-Net": r"\bu[- ]?net\b|nnU[- ]?Net",
    "VLM": r"\bvlm\b|vision[- ]language",
    "YOLO": r"\byolo\w*",
}

MODALITY_PATTERNS = {
    "CBCT": r"\bcbct\b|cone[- ]beam|computed tomography",
    "CT": r"\bct\b",
    "EHR": r"\behr\b|medical records|clinical data",
    "IOS": r"\bios\b|intra[- ]oral scan|intraoral scan|intra-oral scanner",
    "Multimodal": r"\bmultimodal\b",
    "Panoramic X-ray": r"panoramic|opg|x[- ]ray|radiograph",
    "Photograph": r"photograph|photo\b",
    "Point Cloud": r"point cloud|point[- ]cloud",
    "Text": r"\btext\b|\bqa\b|instruction",
}


def clean_heading(value: str) -> str:
    value = re.sub(r"^#+\s*", "", value).strip()
    value = re.sub(r"<[^>]+>", "", value)
    value = re.sub(r"^[^\w(]+", "", value).strip()
    return value


def clean_cell(value: str) -> str:
    value = re.sub(r"<[^>]+>", "", value)
    value = value.replace("\\|", "|")
    return re.sub(r"\s+", " ", value).strip()


def split_row(line: str) -> list[str]:
    return [clean_cell(cell) for cell in line.strip().strip("|").split("|")]


def is_separator(cells: list[str]) -> bool:
    return bool(cells) and all(re.fullmatch(r":?-{2,}:?", cell.strip()) for cell in cells)


def slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or "item"


def extract_links(value: str) -> list[dict[str, str]]:
    links = []
    seen: set[tuple[str, str]] = set()
    for label, url in re.findall(r"\[([^\]]+)\]\(([^)]+)\)", value):
        parsed = urlparse(url.strip())
        domain = parsed.netloc.removeprefix("www.")
        link = {
            "label": clean_cell(label),
            "url": url.strip(),
            "domain": domain,
            "kind": classify_link(clean_cell(label), url.strip()),
        }
        key = (link["label"], link["url"])
        if key not in seen:
            links.append(link)
            seen.add(key)
    return links


def classify_link(label: str, url: str) -> str:
    text = f"{label} {url}".lower()
    if "github.com" in text or label.lower() == "code":
        return "code"
    if "project" in text:
        return "project"
    if "blog" in text:
        return "blog"
    if "doi.org" in text:
        return "doi"
    if "arxiv.org" in text:
        return "preprint"
    if "pubmed" in text or "pmc.ncbi" in text:
        return "pubmed"
    if "paper" in text or "pdf" in text:
        return "paper"
    return "resource"


def infer_resource_type(section: str, headers: list[str]) -> str:
    header_set = {header.lower() for header in headers}
    if section == "Datasets & Benchmarks" or "scale" in header_set or "modalities" in header_set:
        return "dataset"
    if section == "Standards & Guidelines" or "standard" in header_set:
        return "standard"
    return "paper"


def find_tags(text: str, patterns: dict[str, str]) -> list[str]:
    return sorted(
        label for label, pattern in patterns.items() if re.search(pattern, text, flags=re.IGNORECASE)
    )


def primary_url(links: list[dict[str, str]]) -> str:
    if not links:
        return ""
    for kind in ("paper", "doi", "preprint", "pubmed", "resource"):
        for link in links:
            if link["kind"] == kind:
                return link["url"]
    return links[0]["url"]


def make_record(
    row: dict[str, str],
    headers: list[str],
    section: str,
    subsection: str | None,
    index: int,
) -> dict[str, Any] | None:
    resource_type = infer_resource_type(section, headers)
    year_text = row.get("Year", "").strip()
    year_match = re.search(r"\d{4}", year_text)
    if not year_match:
        return None

    year = int(year_match.group(0))
    links = extract_links(row.get("Links", ""))
    category = section
    subcategory = subsection or section

    if resource_type == "dataset":
        title = row.get("Name", "")
        publication = "Dataset / Benchmark"
    elif resource_type == "standard":
        standard = row.get("Standard", "")
        title = row.get("Title", "")
        title = f"{standard}: {title}" if standard and title else standard or title
        publication = "Standard / Guideline"
    else:
        title = row.get("Title", "")
        publication = row.get("Publication", "")

    title = clean_cell(title)
    if not title:
        return None

    searchable_text = " ".join(
        [
            title,
            publication,
            category,
            subcategory,
            row.get("Scale", ""),
            row.get("Modalities", ""),
        ]
    )
    method_tags = find_tags(searchable_text, METHOD_PATTERNS)
    modalities = sorted(
        set(find_tags(searchable_text, MODALITY_PATTERNS) + [clean_cell(x) for x in row.get("Modalities", "").split(",") if x.strip()])
    )
    code_links = [link for link in links if link["kind"] == "code"]
    id_base = f"{year}-{category}-{subcategory}-{title}"

    return {
        "id": f"{slugify(id_base)}-{index:03d}",
        "year": year,
        "title": title,
        "publication": publication,
        "category": category,
        "subcategory": subcategory,
        "resource_type": resource_type,
        "scale": clean_cell(row.get("Scale", "")),
        "modalities": modalities,
        "method_tags": method_tags,
        "links": links,
        "primary_url": primary_url(links),
        "has_code": bool(code_links),
        "code_url": code_links[0]["url"] if code_links else "",
        "raw_links": clean_cell(row.get("Links", "")),
    }


def parse_readme(markdown: str) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    section = ""
    subsection: str | None = None
    headers: list[str] | None = None
    record_index = 1

    for raw_line in markdown.splitlines():
        line = raw_line.rstrip()

        h2 = re.match(r"^##\s+(.+)$", line)
        h3 = re.match(r"^###\s+(.+)$", line)
        if h2:
            section = clean_heading(h2.group(1))
            subsection = None
            headers = None
            continue
        if h3:
            subsection = clean_heading(h3.group(1))
            headers = None
            continue

        if not line.strip().startswith("|"):
            if line.strip():
                headers = None
            continue

        cells = split_row(line)
        if is_separator(cells):
            continue

        if headers is None:
            headers = cells
            continue

        if section in SKIP_SECTIONS or not section:
            continue

        if len(cells) < len(headers):
            cells.extend([""] * (len(headers) - len(cells)))
        row = dict(zip(headers, cells))
        record = make_record(row, headers, section, subsection, record_index)
        if record:
            records.append(record)
            record_index += 1

    return records


def build_payload(records: list[dict[str, Any]]) -> dict[str, Any]:
    category_counts = Counter(record["category"] for record in records)
    year_counts = Counter(str(record["year"]) for record in records)
    type_counts = Counter(record["resource_type"] for record in records)
    method_counts = Counter(tag for record in records for tag in record["method_tags"])
    modality_counts = Counter(modality for record in records for modality in record["modalities"])
    publication_counts = Counter(
        record["publication"] for record in records if record["publication"] and record["resource_type"] == "paper"
    )

    return {
        "meta": {
            "source": "readme.md",
            "total_records": len(records),
            "paper_count": type_counts.get("paper", 0),
            "dataset_count": type_counts.get("dataset", 0),
            "standard_count": type_counts.get("standard", 0),
            "year_min": min(record["year"] for record in records),
            "year_max": max(record["year"] for record in records),
        },
        "facets": {
            "categories": dict(sorted(category_counts.items())),
            "years": dict(sorted(year_counts.items())),
            "resource_types": dict(sorted(type_counts.items())),
            "methods": dict(sorted(method_counts.items())),
            "modalities": dict(sorted(modality_counts.items())),
            "publications": dict(publication_counts.most_common()),
        },
        "records": records,
    }


def write_csv(records: list[dict[str, Any]]) -> None:
    fields = [
        "id",
        "year",
        "title",
        "publication",
        "category",
        "subcategory",
        "resource_type",
        "scale",
        "modalities",
        "method_tags",
        "primary_url",
        "has_code",
        "code_url",
    ]
    with CSV_OUT.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fields)
        writer.writeheader()
        for record in records:
            row = {field: record.get(field, "") for field in fields}
            row["modalities"] = "; ".join(record["modalities"])
            row["method_tags"] = "; ".join(record["method_tags"])
            writer.writerow(row)


def main() -> None:
    DATA_DIR.mkdir(exist_ok=True)
    records = parse_readme(README.read_text(encoding="utf-8"))
    payload = build_payload(records)
    JSON_OUT.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    JS_OUT.write_text(
        "window.AID_DENTISTRY_DATABASE = "
        + json.dumps(payload, ensure_ascii=False, indent=2)
        + ";\n",
        encoding="utf-8",
    )
    write_csv(records)
    print(
        f"Wrote {len(records)} records "
        f"({payload['meta']['paper_count']} papers, "
        f"{payload['meta']['dataset_count']} datasets, "
        f"{payload['meta']['standard_count']} standards)."
    )


if __name__ == "__main__":
    main()
