#!/usr/bin/env bash
#
# export-source.sh — macOS/Linux version of export-source.ps1
#
# Exports the project source into a single "source pack" text file:
#
#   ===== FILE: src/file.ts =====
#   content
#   ===== END FILE =====
#
# Usage:
#   ./export-source.sh [output-file]     (default: ./operator-source.txt)
#
set -euo pipefail
cd "$(dirname "$0")/.."

OUTPUT_FILE="${1:-./operator-source.txt}"
# Relative form used to exclude the output file from the pack itself.
OUTPUT_REL="${OUTPUT_FILE#./}"

LIST_FILE="$(mktemp)"
trap 'rm -f "$LIST_FILE"' EXIT

# ------------------------------------------------------------ collect files

ROOT_FILES="package.json tsconfig.json .gitignore README.md ARCHITECTURE.md"

for f in $ROOT_FILES; do
    if [[ -f "$f" ]]; then
        printf '%s\n' "$f" >> "$LIST_FILE"
    fi
done

if [[ -d "src" ]]; then
    find src -type f >> "$LIST_FILE"
fi

if [[ -d "scripts" ]]; then
    find scripts -type f >> "$LIST_FILE"
fi

sort -u -o "$LIST_FILE" "$LIST_FILE"

FILES_COUNT=$(wc -l < "$LIST_FILE" | tr -d ' ')

# ------------------------------------------------------------ write pack

: > "$OUTPUT_FILE"

last_byte_hex() {
    tail -c 1 "$1" | od -An -tx1 | tr -d ' \n'
}

while IFS= read -r relative_path; do
    if [[ "$relative_path" == "$OUTPUT_REL" ]]; then
        continue
    fi

    printf '===== FILE: %s =====\n' "$relative_path" >> "$OUTPUT_FILE"
    cat "$relative_path" >> "$OUTPUT_FILE"

    # Ensure the file content ends with a newline before the END marker.
    if [[ ! -s "$relative_path" ]] || [[ "$(last_byte_hex "$relative_path")" != "0a" ]]; then
        printf '\n' >> "$OUTPUT_FILE"
    fi

    printf '===== END FILE =====\n' >> "$OUTPUT_FILE"
done < "$LIST_FILE"

# ------------------------------------------------------------ summary

OUTPUT_PATH="$(pwd)/$OUTPUT_REL"

printf '\n'
printf 'Source export completed.\n'
printf 'Shell  : bash %s\n' "${BASH_VERSION}"
printf 'Files  : %s\n' "$FILES_COUNT"
printf 'Output : %s\n' "$OUTPUT_PATH"
printf '\n'
