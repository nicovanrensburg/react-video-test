#!/usr/bin/env bash
# Download the FAA publications the content is checked against (about 400 MB). Needs curl and pdftotext (poppler-utils).
set -euo pipefail
cd "$(dirname "$0")/.."; mkdir -p content/build/src; cd content/build/src
B=https://www.faa.gov; DATE=${ECFR_DATE:-2026-12-18}
get(){ [ -s "$1" ] || curl -fsSL -o "$1" "$2"; }
get phak.pdf $B/regulations_policies/handbooks_manuals/aviation/faa-h-8083-25c.pdf
get afh.pdf $B/sites/faa.gov/files/regulations_policies/handbooks_manuals/aviation/airplane_handbook/00_afh_full.pdf
get aim.pdf $B/air_traffic/publications/media/aim_basic_w_chg1_chg2_and_chg3_dtd_7_9_26_notice_to_airmen.pdf
get acs.pdf $B/training_testing/testing/acs/private_airplane_acs_6.pdf
get kt.pdf $B/training_testing/testing/acs/acs_knowledge_test_table.pdf
for p in phak afh aim; do pdftotext $p.pdf $p.txt; done
for p in acs kt; do pdftotext -layout $p.pdf $p.lay; done
for p in 1 21 39 43 61 68 71 91; do get far$p.xml "https://www.ecfr.gov/api/versioner/v1/full/$DATE/title-14.xml?part=$p"; done
get far830.xml "https://www.ecfr.gov/api/versioner/v1/full/$DATE/title-49.xml?part=830"
