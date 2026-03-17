const fs = require('fs');

const content = fs.readFileSync('c:/Users/yanis/OneDrive/Bureau/saas - Copie (2)/index.html', 'utf8');
const jsMatch = content.match(/<script>\s*lucide\.createIcons\(\);[\s\S]*?<\/script>/);
let js = jsMatch[0].replace(/<\/?script>/g, '');

try {
    new (require('vm').Script)(js);
    console.log('OK');
} catch (e) {
    const lines = js.split('\n');
    const errLineStr = e.stack.split('\n')[0];
    // e.g. "SyntaxError: missing ) after argument list"
    // But e.stack usually includes "evalmachine.<anonymous>:LINE\n"
    console.log(e.stack);
    fs.writeFileSync('c:/Users/yanis/OneDrive/Bureau/saas - Copie (2)/error_report.txt', e.stack);
}
