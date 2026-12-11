#!/usr/bin/env python3
"""Inline config.js into index.html and write supabase/functions/app/page.ts."""
import json, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
html = (root / "index.html").read_text().replace('<script src="config.js"></script>', "<script>\n" + (root / "config.js").read_text() + "</script>")
(root / "supabase/functions/app/page.ts").write_text("// Generated from index.html + config.js by scripts/build-app.py. Do not edit.\nexport const PAGE = " + json.dumps(html) + ";\n")
print("page.ts written")
