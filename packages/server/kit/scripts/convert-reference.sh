#!/usr/bin/env bash
# Converts a reference document to Markdown so agents can read it.
#
#   scripts/convert-reference.sh references/<doc>
#   scripts/convert-reference.sh projects/<id>/references/<doc>
#
# Reads the single file in <folder>/original/ and writes <folder>/<doc>.md. Uses the first converter
# installed: markitdown (PDF, Word, PowerPoint, Excel, HTML), pandoc (Word, ODT, HTML, RTF), then
# pdftotext (PDF). Text and Markdown files are copied as they are. Check tables and figures by hand
# afterwards: no converter keeps them all.
set -euo pipefail

usage() {
  echo "Usage: $0 <reference folder>   (e.g. references/api-spec)" >&2
  exit 2
}

[[ $# -eq 1 ]] || usage
folder="${1%/}"
[[ -d "$folder/original" ]] || {
  echo "No folder $folder/original: put the document there first." >&2
  exit 1
}

shopt -s nullglob
originals=("$folder"/original/*)
if [[ ${#originals[@]} -ne 1 ]]; then
  echo "Expected exactly one file in $folder/original, found ${#originals[@]}." >&2
  exit 1
fi
source_file="${originals[0]}"
name="$(basename "$folder")"
target="$folder/$name.md"
extension="${source_file##*.}"
extension="${extension,,}"

has() { command -v "$1" >/dev/null 2>&1; }

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT

converter=""
case "$extension" in
  md | markdown | txt)
    cp "$source_file" "$tmp"
    converter="copy"
    ;;
  pdf)
    if has markitdown; then
      markitdown "$source_file" >"$tmp" && converter="markitdown"
    elif has pdftotext; then
      pdftotext -layout -enc UTF-8 "$source_file" "$tmp" && converter="pdftotext"
    fi
    ;;
  docx | odt | rtf | html | htm | pptx | xlsx)
    if has markitdown; then
      markitdown "$source_file" >"$tmp" && converter="markitdown"
    elif has pandoc && [[ "$extension" != pptx && "$extension" != xlsx ]]; then
      pandoc --wrap=none -t gfm -o "$tmp" "$source_file" && converter="pandoc"
    fi
    ;;
  *)
    echo "Unsupported file type: .$extension" >&2
    exit 1
    ;;
esac

if [[ -z "$converter" ]]; then
  echo "No converter for .$extension is installed. Install one of them in WSL:" >&2
  echo "  pipx install 'markitdown[all]'   (PDF and Office files)" >&2
  echo "  sudo apt install poppler-utils   (pdftotext, PDF only)" >&2
  echo "  sudo apt install pandoc          (Word, ODT, HTML)" >&2
  exit 1
fi

{
  echo "<!-- Converted from original/$(basename "$source_file") with $converter on $(date +%F)."
  echo "     Do not edit by hand: convert again. Check tables and figures against the original. -->"
  echo
  cat "$tmp"
} >"$target"

echo "Wrote $target ($(wc -l <"$target") lines, $converter)."
