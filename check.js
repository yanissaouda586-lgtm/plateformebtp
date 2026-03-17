const fs = require('fs');
const acorn = require('acorn');
const content = fs.readFileSync('c:/Users/yanis/OneDrive/Bureau/saas - Copie (2)/index.html', 'utf8');
const jsMatch = content.match(/<script>\s*lucide\.createIcons\(\);[\s\S]*?<\/script>/);
if (jsMatch) {
    let js = jsMatch[0].replace(/<\/?script>/g, '');
    try {
        acorn.parse(js, { ecmaVersion: 2020 });
        console.log('Syntax OK!');
    } catch (e) {
        let lines = js.split('\n');
        console.log(`Error at line ${e.loc.line}, column ${e.loc.column}: ${e.message}`);
        console.log('Code context:');
        let start = Math.max(0, e.loc.line - 3);
        let end = Math.min(lines.length, e.loc.line + 3);
        for (let i = start; i < end; i++) {
            console.log(`${i + 1}: ${lines[i]}`);
        }
    }
}
