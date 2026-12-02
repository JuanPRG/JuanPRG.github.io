"""Builds resume.html's <main> from career/base-resume.md (everything above the Variants block).
The public page drops the phone number; the header line is written here, not copied."""
import html, re, sys

md_path, html_path = sys.argv[1], sys.argv[2]
md = open(md_path, encoding="utf-8").read()
md = re.sub(r"<!--.*?-->", "", md, flags=re.S).split("\n---\n")[0]
md = md.replace(" [add live URL if public]", "")
lines = [l.rstrip() for l in md.splitlines()]

def inline(text):
    text = html.escape(text, quote=False)
    return re.sub(r"\*\*(.+?)\*\*", r"<strong>\1</strong>", text)

out, in_item, in_list, section = [], False, False, ""
def close_list():
    global in_list
    if in_list: out.append("    </ul>"); in_list = False
def close_item():
    global in_item
    close_list()
    if in_item: out.append("  </div>"); in_item = False

for line in lines:
    if not line or line.startswith("# ") or line.startswith("Toronto, ON |") or line.startswith("Open Work Permit"):
        continue
    if line.startswith("## "):
        close_item(); section = line[3:]
        out.append(f"\n  <h2>{html.escape(section)}</h2>")
        if section == "Technical Skills": out.append('  <div class="skills">')
        continue
    if section == "Technical Skills" and line.startswith("- **"):
        label, rest = re.match(r"- \*\*(.+?):\*\* (.*)", line).groups()
        out.append(f"    <p><b>{html.escape(label)}:</b> {inline(rest)}</p>")
        continue
    if line.startswith("### "):
        close_item()
        title, when = line[4:].rsplit(" | ", 1)
        head, _, rest = title.partition(" — ")
        out.append('  <div class="item">')
        out.append(f'    <div class="row"><span><strong>{inline(head)}</strong> — {inline(rest.replace(" | ", " · "))}</span><span class="when">{html.escape(when)}</span></div>')
        in_item = True
        continue
    if section == "Experience" and line.startswith("**") and " — " in line:
        close_list()
        out.append(f'    <p class="product">{inline(line)}</p>')
        continue
    if line.startswith("- "):
        if not in_list: out.append("    <ul>"); in_list = True
        out.append(f"      <li>{inline(line[2:])}</li>")
        continue
    close_list()
    if re.search(r"(github\.com|\.app\b|chromewebstore)", line):
        out.append(f'    <p class="sub">{inline(line)}</p>')
    elif line.startswith("Relevant courses"):
        out.append(f'    <p class="sub">{inline(line)}</p>')
    elif line.startswith("**"):   # education line: bold title, then place | date
        title, when = line.rsplit(" | ", 1)
        out.append('  <div class="item">'); in_item = True
        out.append(f'    <div class="row"><span>{inline(title)}</span><span class="when">{html.escape(when)}</span></div>')
    else:
        out.append(f"  <p>{inline(line)}</p>")
close_item()
# the skills wrapper opened above closes before the next section heading
body = "\n".join(out)
body = body.replace('\n\n  <h2>Experience</h2>', '\n  </div>\n\n  <h2>Experience</h2>', 1)

page = open(html_path, encoding="utf-8").read()
start = page.index("  <h2>Summary</h2>")
end = page.index("</main>")
page = page[:start] + body.lstrip("\n") + "\n" + page[end:]
open(html_path, "w", encoding="utf-8", newline="").write(page)
print("ok", body.count("<li>"), "bullets")
