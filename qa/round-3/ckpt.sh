#!/usr/bin/env bash
# usage: ckpt.sh "<time UTC>" "<what's done and what's next>" "<commit subject>"
cd "$(dirname "$0")/../.."
python3 - "$1" "$2" <<'P'
import sys,re
p='docs/loop/STATE.md';s=open(p).read()
s=re.sub(r"- \*\*Last checkpoint:\*\* .*", lambda m:f"- **Last checkpoint:** {sys.argv[1]} UTC: {sys.argv[2]}",s,count=1)
open(p,'w').write(s)
P
rm -f qa/round-3/out/wrangler.log.bak
git add docs qa apps/web/test/qa && git commit -qm "$3

Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_011DnRJNE3MkhdnxzxZeHMU5" && git pull -q --rebase && git push -q origin HEAD:main; git log --oneline -1
