/**
 * QA round 2, Part 5: the voice guide's hard rules on the words the voice test can't reach. The voice test
 * (packages/content/test/voiceScan.ts) reads the web app, the bots, the engine, the lines and the rules reference, but
 * not the Worker (apps/web/server): every error and sentence the API answers a page with, the invite preview's words,
 * the "your turn" email. This reads each sentence-like string there (a capital letter, a space, a letter at the end or
 * a full stop) with the TypeScript parser and puts it through the same checks.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { problems, ROOT } from "../../../../packages/content/test/voiceScan";

function sentences(file: string): string[] {
  const src = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const visit = (n: ts.Node) => {
    let text: string | null = null;
    if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) text = n.text;
    else if (ts.isTemplateExpression(n)) text = n.head.text + n.templateSpans.map((s) => `{}${s.literal.text}`).join("");
    // (Developer-only: thrown Errors and the log.)
    const parent = n.parent;
    const dev = parent && ts.isNewExpression(parent) && /^(Error|TypeError|RangeError)$/.test(parent.expression.getText());
    const logged = parent && ts.isCallExpression(parent) && /(console\.\w+|\.log|log)$/.test(parent.expression.getText());
    if (text && !dev && !logged && /^[A-Z{]/.test(text) && / /.test(text) && /[a-z.!?)]$/.test(text) && !/^(SELECT|INSERT|UPDATE|DELETE|CREATE)\b/.test(text)) out.push(text);
    ts.forEachChild(n, visit);
  };
  visit(src);
  return out;
}

describe("V1. the Worker's words against the voice guide", () => {
  it("every sentence the server can send a player", () => {
    const dir = join(ROOT, "apps/web/server");
    const found: { file: string; text: string; why: string[] }[] = [];
    let n = 0;
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts"))) {
      for (const text of sentences(join(dir, name))) {
        n++;
        const why = problems({ file: name, text, speaker: false });
        if (why.length) found.push({ file: name, text, why });
      }
    }
    console.log(`[V1] ${n} sentences read in apps/web/server; ${found.length} break a hard rule`);
    for (const f of found) console.log(`  ${f.file}: "${f.text.slice(0, 140)}" (${f.why.join(", ")})`);
    expect(n).toBeGreaterThan(20);
    expect(found).toEqual([]);
  });
});
