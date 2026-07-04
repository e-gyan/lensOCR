const fs = require('fs');
let content = fs.readFileSync('next.config.ts', 'utf8');

// Remove eslint block
content = content.replace(/  eslint: \{\n    ignoreDuringBuilds: true,\n  \},\n/g, '');

// Add turbopack: {}
content = content.replace(/  output: 'standalone',/g, "  output: 'standalone',\n  turbopack: {},");

fs.writeFileSync('next.config.ts', content);
