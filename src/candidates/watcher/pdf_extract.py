#!/usr/bin/env python3
"""
PDF text extractor using pdfminer.six.
Handles PDFs with broken font encoding by detecting (cid:XX) patterns
and resolving them via character offset detection.
Usage: python3 pdf_extract.py <input.pdf> <output.txt>
"""
import sys
import re
from pdfminer.high_level import extract_text


def resolve_cids(text):
    """
    If pdfminer outputs (cid:XX) patterns, the font has no ToUnicode map.
    We detect this and try to resolve CIDs to readable characters.
    
    Strategy: CIDs in these PDFs are typically glyph indices offset from
    the actual Unicode code points. We detect the offset by looking for
    known patterns (e.g., common words) and apply the correction.
    """
    # Check if text contains (cid:XX) patterns
    cid_pattern = re.compile(r'\(cid:(\d+)\)')
    cids_found = cid_pattern.findall(text)
    
    if not cids_found:
        return text

    # Try common offsets: the most common is +29 (glyph index + 29 = Unicode)
    # We test by checking if applying the offset produces recognizable words
    known_words = ['the', 'and', 'was', 'for', 'that', 'with']
    
    best_offset = None
    best_score = 0
    
    for offset in range(0, 50):
        try:
            resolved = cid_pattern.sub(
                lambda m: chr(int(m.group(1)) + offset), text
            )
            resolved_lower = resolved.lower()
            score = sum(1 for w in known_words if f' {w} ' in resolved_lower)
            if score > best_score:
                best_score = score
                best_offset = offset
        except (ValueError, OverflowError):
            continue
    
    if best_offset is not None and best_score >= 2:
        resolved = cid_pattern.sub(
            lambda m: chr(int(m.group(1)) + best_offset), text
        )
        print(f"  [pdf_extract] Resolved CID encoding with offset +{best_offset}", file=sys.stderr)
        return resolved
    
    # Fallback: just convert CIDs directly to chr()
    resolved = cid_pattern.sub(lambda m: chr(int(m.group(1))), text)
    return resolved


def check_shifted_text(text):
    """
    Some extractors (like pdftotext) don't output (cid:XX) but instead
    output shifted characters directly. Detect and fix those too.
    
    We look for known shifted patterns like "&XUULFXOXP" (Curriculum shifted by -29).
    """
    known_markers = {
        '3(5621$/': 'PERSONAL',   # shift +29
        '&XUULFXOXP': 'Curriculum',  # shift +29
    }
    
    for marker, expected in known_markers.items():
        if marker in text:
            # Verify the offset
            offset = ord(expected[0]) - ord(marker[0])
            # Apply offset to all non-whitespace characters
            result = []
            for ch in text:
                if ch in '\n\r\t\x0c ':
                    result.append(ch)
                else:
                    result.append(chr(ord(ch) + offset))
            print(f"  [pdf_extract] Fixed shifted encoding with offset +{offset}", file=sys.stderr)
            return ''.join(result)
    
    return text


def extract_pdf(input_path, output_path):
    """Extract text from PDF, handling encoding issues."""
    text = extract_text(input_path)
    
    # First try CID resolution (pdfminer specific)
    text = resolve_cids(text)
    
    # Then check for shifted text (general)
    text = check_shifted_text(text)
    
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(text)


if __name__ == '__main__':
    if len(sys.argv) != 3:
        print(f"Usage: {sys.argv[0]} <input.pdf> <output.txt>", file=sys.stderr)
        sys.exit(1)
    
    extract_pdf(sys.argv[1], sys.argv[2])
