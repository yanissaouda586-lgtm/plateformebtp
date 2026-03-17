const acorn = require('acorn');
const fs = require('fs');

const content = fs.readFileSync('c:/Users/yanis/OneDrive/Bureau/saas - Copie (2)/index.html', 'utf8');
const jsMatch = content.match(/<script>\s*lucide\.createIcons\(\);[\s\S]*?<\/script>/);
let js = jsMatch[0].replace(/<\/?script>/g, '').split('\n');

for (let i = 100; i < js.length; i++) {
    let partial = js.slice(0, i).join('\n') + '\n};\n});\n});\n';
    try { acorn.parse(partial, { ecmaVersion: 2020 }); }
    catch (e) {
        if (e.loc.line < i) {
            console.log(`Error starts at adding line ${i}! Real error at ${e.loc.line}`);
            for (let j = Math.max(0, e.loc.line - 10); j < Math.min(i, e.loc.line + 10); j++) {
                console.log(`${j + 1}: ${js[j]}`);
            }
            process.exit(1);
        }
    }
}
console.log('No internal errors found!');
