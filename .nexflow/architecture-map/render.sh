#!/usr/bin/env bash
# Render the architecture-map Mermaid diagram to SVG and PDF.
#
# Reproducibility: this script is the single source of truth for how
# the static visual export gets generated. It can be re-run whenever
# `introspect.py` produces a new ARCHITECTURE.md and we need refreshed
# vector artifacts for the deliverable channel.
#
# Requirements:
#   * node >= 18 (for npx)
#   * pandoc OR the @mermaid-js/mermaid-cli npm package (we pull it via
#     npx so no global install is required)
#
# Usage:
#   ./.nexflow/architecture-map/render.sh
#
# Outputs:
#   .nexflow/architecture-map/diagram.svg
#   .nexflow/architecture-map/diagram.pdf
#
# The script extracts the Mermaid block out of ARCHITECTURE.md, writes
# it to a temp .mmd file, and shells out to mmdc for rendering.

set -euo pipefail

ARCH_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${ARCH_DIR}/../.." && pwd)"
ARCH_MD="${REPO_ROOT}/ARCHITECTURE.md"
SVG_OUT="${ARCH_DIR}/diagram.svg"
PDF_OUT="${ARCH_DIR}/diagram.pdf"
TMP_MMD="$(mktemp -t arch-map.XXXXXX).mmd"

trap 'rm -f "${TMP_MMD}"' EXIT

if [[ ! -f "${ARCH_MD}" ]]; then
  echo "ARCHITECTURE.md not found. Run introspect.py --write first." >&2
  exit 1
fi

# Extract the fenced ```mermaid block. We grab everything between the
# first ```mermaid line and the next ``` line.
awk '
  /^```mermaid$/ { capture = 1; next }
  /^```$/        { if (capture) { capture = 0; exit } }
  capture        { print }
' "${ARCH_MD}" > "${TMP_MMD}"

if [[ ! -s "${TMP_MMD}" ]]; then
  echo "No mermaid block found in ARCHITECTURE.md." >&2
  exit 1
fi

echo "Rendering ${TMP_MMD} -> ${SVG_OUT}"
npx --yes -p @mermaid-js/mermaid-cli mmdc \
  --input "${TMP_MMD}" \
  --output "${SVG_OUT}" \
  --backgroundColor white

echo "Rendering ${TMP_MMD} -> ${PDF_OUT}"
npx --yes -p @mermaid-js/mermaid-cli mmdc \
  --input "${TMP_MMD}" \
  --output "${PDF_OUT}" \
  --pdfFit \
  --backgroundColor white

echo "Done. Vector artifacts at:"
echo "  ${SVG_OUT}"
echo "  ${PDF_OUT}"
