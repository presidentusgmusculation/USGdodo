import json
import re
import subprocess
import sys
from pathlib import Path, PurePosixPath
from urllib.parse import unquote


TRACKED_SPACES = {"benevoles", "coachs", "ca", "administration"}
DOCUMENT_GROUP_SPACES = {
    "reunions": "ca",
    "ca": "ca",
    "coachDocumentsUtiles": "coachs",
    "coachDocumentsCadres": "coachs",
    "coachDocuments": "coachs",
}
PAGE_MARKER = "    const pages = ["
PAGE_END_MARKER = "    ];\n\n    const loginScreen"
PAGE_PATTERN = re.compile(r'^      \{\n        id: "([^"]+)"', re.MULTILINE)
DOCUMENT_REFERENCE_PATTERN = re.compile(r"""documentsUSG/([^"'\s?#`]+)""")
INITIAL_COMMIT = "0" * 40
DOCUMENT_INDEX_PATH = "structureglobale/documents-ca.json"
PORTAL_PATH = "structureglobale/index.html"


def git_output(*arguments):
    return subprocess.check_output(["git", *arguments], text=True).strip()


def read_at_commit(commit, path):
    if not commit or commit == INITIAL_COMMIT:
        return None
    result = subprocess.run(
        ["git", "show", f"{commit}:{path}"],
        check=False,
        capture_output=True,
        text=True,
    )
    return result.stdout if result.returncode == 0 else None


def parse_json_at_commit(commit, path):
    content = read_at_commit(commit, path)
    if content is None:
        return {}
    return json.loads(content)


def extract_page_blocks(content):
    start = content.find(PAGE_MARKER)
    end = content.find(PAGE_END_MARKER, start)
    if start < 0 or end < 0:
        return {}, content

    section = content[start:end]
    matches = list(PAGE_PATTERN.finditer(section))
    blocks = {}
    for index, match in enumerate(matches):
        block_end = matches[index + 1].start() if index + 1 < len(matches) else len(section)
        blocks[match.group(1)] = section[match.start():block_end]
    outside_pages = content[:start] + content[end:]
    return blocks, outside_pages


def referenced_documents(content):
    return {
        PurePosixPath(unquote(reference)).name
        for reference in DOCUMENT_REFERENCE_PATTERN.findall(content)
    }


def spaces_referencing_document(filename, portal_contents, document_data):
    spaces = set()
    for content in portal_contents:
        page_blocks, _ = extract_page_blocks(content)
        for page_id, block in page_blocks.items():
            if page_id in TRACKED_SPACES and filename in referenced_documents(block):
                spaces.add(page_id)

    for group, space_id in DOCUMENT_GROUP_SPACES.items():
        for entry in document_data.get(group, []):
            if entry.get("file") == filename:
                spaces.add(space_id)

    if filename in {"Procédure logique pour achat.pdf", "Procédures Ouverture.docx"}:
        spaces.add("benevoles")
    return spaces


def changed_spaces(before, after, changed_paths):
    spaces = set()
    old_portal = read_at_commit(before, PORTAL_PATH) or ""
    new_portal = read_at_commit(after, PORTAL_PATH) or ""

    if PORTAL_PATH in changed_paths:
        if not old_portal or not new_portal:
            spaces.update(TRACKED_SPACES)
        else:
            old_blocks, old_outside = extract_page_blocks(old_portal)
            new_blocks, new_outside = extract_page_blocks(new_portal)
            if old_outside != new_outside:
                spaces.update(TRACKED_SPACES)
            else:
                for page_id in TRACKED_SPACES:
                    if old_blocks.get(page_id) != new_blocks.get(page_id):
                        spaces.add(page_id)

    old_documents = parse_json_at_commit(before, DOCUMENT_INDEX_PATH)
    new_documents = parse_json_at_commit(after, DOCUMENT_INDEX_PATH)
    if DOCUMENT_INDEX_PATH in changed_paths:
        for group, space_id in DOCUMENT_GROUP_SPACES.items():
            if old_documents.get(group, []) != new_documents.get(group, []):
                spaces.add(space_id)

    if "structureglobale/main-courante.html" in changed_paths:
        spaces.add("coachs")
    if any(path.startswith("structureglobale/main-courante/") for path in changed_paths):
        spaces.add("coachs")
    if any(path.startswith("planning-coach/") for path in changed_paths):
        spaces.add("coachs")
    if any(path.startswith("dimanches/") for path in changed_paths):
        spaces.update({"benevoles", "coachs"})

    document_paths = [
        path for path in changed_paths
        if path.startswith("documentsUSG/") and path != "documentsUSG/"
    ]
    for path in document_paths:
        filename = PurePosixPath(path).name
        spaces.update(
            spaces_referencing_document(
                filename,
                (old_portal, new_portal),
                (old_documents, new_documents),
            )
        )
    return spaces


def main():
    if len(sys.argv) != 3:
        raise SystemExit("Usage: update-space-dates.py BEFORE_SHA AFTER_SHA")

    before, after = sys.argv[1:]
    commit_date = git_output("show", "-s", "--format=%cI", after)
    if before == INITIAL_COMMIT:
        changed_paths = git_output("show", "--format=", "--name-only", after).splitlines()
        spaces = set(TRACKED_SPACES)
    else:
        changed_paths = git_output("diff", "--name-only", before, after).splitlines()
        spaces = changed_spaces(before, after, changed_paths)

    if not spaces:
        print("No tracked space content changed.")
        return

    with Path(DOCUMENT_INDEX_PATH).open(encoding="utf-8") as document_index:
        index = json.load(document_index)
    index.setdefault("lastUpdated", {})
    for space_id in spaces:
        index["lastUpdated"][space_id] = commit_date
    with open(DOCUMENT_INDEX_PATH, "w", encoding="utf-8", newline="\n") as document_index:
        json.dump(index, document_index, ensure_ascii=False, indent=2)
        document_index.write("\n")
    print(f"Updated dates for: {', '.join(sorted(spaces))}")


if __name__ == "__main__":
    main()
