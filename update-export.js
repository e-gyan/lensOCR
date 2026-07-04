const fs = require('fs');
let content = fs.readFileSync('components/DocumentViewer.tsx', 'utf8');

content = content.replace(
  "  const exportPdf = () => {\n    if (!pagesData || pagesData.length === 0 || !pdfDoc) return;\n    const doc = new jsPDF();\n    const sortedPages = [...pagesData].sort((a, b) => a.pageNumber - b.pageNumber);\n    \n    sortedPages.forEach((page, index) => {\n      if (index > 0) doc.addPage();\n      doc.setFontSize(11);\n      \n      let yOffset = 20;\n      doc.text(`Page ${page.pageNumber}`, 105, 10, { align: 'center' });\n      \n      const textLines = page.text ? page.text.split('\\n') : [];\n      textLines.forEach(line => {\n        const lines = doc.splitTextToSize(line, 180);\n        \n        // Add new page if yOffset exceeds page height\n        if (yOffset + (lines.length * 5) > 280) {\n          doc.addPage();\n          yOffset = 20;\n        }\n        \n        doc.text(lines, 15, yOffset);\n        yOffset += lines.length * 5 + 2; // small paragraph spacing\n      });\n      \n    });\n    \n    doc.save(`${dbDocument?.filename.replace('.pdf', '')}_extracted.pdf`);\n  };",
  "  const exportMarkdown = () => {\n    if (!pagesData || pagesData.length === 0) return;\n    const sortedPages = [...pagesData].sort((a, b) => a.pageNumber - b.pageNumber);\n    let mdContent = `# ${dbDocument?.filename}\\n\\n`;\n    sortedPages.forEach(page => {\n      mdContent += `## Page ${page.pageNumber}\\n\\n${page.text || ''}\\n\\n`;\n    });\n    const blob = new Blob([mdContent], { type: 'text/markdown' });\n    const url = URL.createObjectURL(blob);\n    const a = document.createElement('a');\n    a.href = url;\n    a.download = `${dbDocument?.filename.replace('.pdf', '')}_extracted.md`;\n    document.body.appendChild(a);\n    a.click();\n    document.body.removeChild(a);\n    URL.revokeObjectURL(url);\n  };"
);

content = content.replace(
  "<Download className=\"w-4 h-4 mr-2\" /> Export PDF",
  "<Download className=\"w-4 h-4 mr-2\" /> Export Markdown"
);
content = content.replace(
  "onClick={exportPdf}",
  "onClick={exportMarkdown}"
);

fs.writeFileSync('components/DocumentViewer.tsx', content);
