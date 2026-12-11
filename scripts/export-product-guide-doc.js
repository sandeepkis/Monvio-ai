const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const inputPath = path.join(root, 'MONIVO_PRODUCT_FUNCTIONALITY_GUIDE.md');
const outputPath = path.join(root, 'MONIVO_PRODUCT_FUNCTIONALITY_GUIDE.html');

function escapeHtml(value) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function inlineMarkdown(value) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
}

function renderMarkdown(markdown) {
  const lines = markdown.split(/\r?\n/);
  const html = [];
  let inCode = false;
  let code = [];
  let inList = false;
  let inQuote = false;

  const closeList = () => {
    if (inList) {
      html.push('</ul>');
      inList = false;
    }
  };
  const closeQuote = () => {
    if (inQuote) {
      html.push('</blockquote>');
      inQuote = false;
    }
  };

  for (const line of lines) {
    if (line.startsWith('```')) {
      if (inCode) {
        html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`);
        code = [];
        inCode = false;
      } else {
        closeList();
        closeQuote();
        inCode = true;
      }
      continue;
    }

    if (inCode) {
      code.push(line);
      continue;
    }

    if (!line.trim()) {
      closeList();
      closeQuote();
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      closeList();
      closeQuote();
      const level = heading[1].length;
      html.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
      continue;
    }

    if (line.startsWith('> ')) {
      closeList();
      if (!inQuote) {
        html.push('<blockquote>');
        inQuote = true;
      }
      html.push(`<p>${inlineMarkdown(line.slice(2))}</p>`);
      continue;
    }

    const bullet = line.match(/^-\s+(.+)$/);
    if (bullet) {
      closeQuote();
      if (!inList) {
        html.push('<ul>');
        inList = true;
      }
      html.push(`<li>${inlineMarkdown(bullet[1])}</li>`);
      continue;
    }

    closeList();
    closeQuote();
    html.push(`<p>${inlineMarkdown(line)}</p>`);
  }

  closeList();
  closeQuote();
  return html.join('\n');
}

const markdown = fs.readFileSync(inputPath, 'utf8');
const body = renderMarkdown(markdown);
const document = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <title>MONIVO Product Functionality Guide</title>
  <style>
    body { font-family: Arial, sans-serif; color: #1f2933; line-height: 1.55; max-width: 900px; margin: 40px auto; padding: 0 28px; }
    h1 { font-size: 30px; color: #111827; border-bottom: 2px solid #d5b84c; padding-bottom: 12px; }
    h2 { font-size: 22px; color: #111827; margin-top: 32px; border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; }
    h3 { font-size: 17px; color: #111827; margin-top: 24px; }
    p, li { font-size: 11.5pt; }
    code { font-family: Consolas, monospace; background: #f3f4f6; padding: 1px 4px; border-radius: 3px; }
    pre { background: #f8fafc; border: 1px solid #e5e7eb; padding: 12px; white-space: pre-wrap; }
    blockquote { border-left: 4px solid #d5b84c; margin-left: 0; padding-left: 14px; color: #374151; }
  </style>
</head>
<body>
${body}
</body>
</html>
`;

fs.writeFileSync(outputPath, document);
console.log(outputPath);
