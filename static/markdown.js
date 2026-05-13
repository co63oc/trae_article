function renderMarkdown(text) {
    if (!text) return '';
    
    let html = text;
    
    const escapedMap = {};
    let escapedIdx = 0;
    
    html = html.replace(/```([\s\S]*?)```/g, (match, code) => {
        const placeholder = `\x00CODE${escapedIdx++}\x00`;
        escapedMap[placeholder] = `<pre><code>${escapeHtml(code.trim())}</code></pre>`;
        return placeholder;
    });
    
    html = html.replace(/`([^`]+)`/g, (match, code) => {
        const placeholder = `\x00CODE${escapedIdx++}\x00`;
        escapedMap[placeholder] = `<code>${escapeHtml(code)}</code>`;
        return placeholder;
    });
    
    html = html.replace(/^# (.+?)(\n|$)/gm, '<h1>$1</h1>\n');
    html = html.replace(/^## (.+?)(\n|$)/gm, '<h2>$1</h2>\n');
    html = html.replace(/^### (.+?)(\n|$)/gm, '<h3>$1</h3>\n');
    html = html.replace(/^#### (.+?)(\n|$)/gm, '<h4>$1</h4>\n');
    html = html.replace(/^##### (.+?)(\n|$)/gm, '<h5>$1</h5>\n');
    html = html.replace(/^###### (.+?)(\n|$)/gm, '<h6>$1</h6>\n');
    
    const lines = html.split('\n');
    const result = [];
    let inList = false;
    let inOrderedList = false;
    let inBlockquote = false;
    
    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        
        if (/^\s*[-*]\s+/.test(line)) {
            if (!inList) {
                result.push('<ul>');
                inList = true;
            }
            result.push('<li>' + line.replace(/^\s*[-*]\s+/, '') + '</li>');
            continue;
        } else {
            if (inList) {
                result.push('</ul>');
                inList = false;
            }
        }
        
        if (/^\s*\d+\.\s+/.test(line)) {
            if (!inOrderedList) {
                result.push('<ol>');
                inOrderedList = true;
            }
            result.push('<li>' + line.replace(/^\s*\d+\.\s+/, '') + '</li>');
            continue;
        } else {
            if (inOrderedList) {
                result.push('</ol>');
                inOrderedList = false;
            }
        }
        
        if (/^>\s?/.test(line)) {
            if (!inBlockquote) {
                result.push('<blockquote>');
                inBlockquote = true;
            }
            result.push(line.replace(/^>\s?/, ''));
            continue;
        } else {
            if (inBlockquote) {
                result.push('</blockquote>');
                inBlockquote = false;
            }
        }
        
        if (line.trim() === '') {
            result.push('');
            continue;
        }
        
        result.push(`<p>${line}</p>`);
    }
    
    if (inList) result.push('</ul>');
    if (inOrderedList) result.push('</ol>');
    if (inBlockquote) result.push('</blockquote>');
    
    html = result.join('\n');
    
    html = html.replace(/\*\*\*(.+?)\*\*\*/g, '<strong><em>$1</em></strong>');
    html = html.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/\*(.+?)\*/g, '<em>$1</em>');
    
    html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2" target="_blank">$1</a>');
    
    html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1">');
    
    for (const placeholder in escapedMap) {
        html = html.replace(placeholder, escapedMap[placeholder]);
    }
    
    html = html.replace(/\n\n/g, '\n');
    
    return html;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
