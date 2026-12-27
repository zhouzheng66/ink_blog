// 保留原有 Markdown 节点，构建时为宽表和代码块建立独立的键盘滚动区。
export function rehypeReader() {
  return (tree) => {
    function enhance(node) {
      if (!node.children) return;
      node.children = node.children.map((child) => {
        enhance(child);
        if (child.type !== 'element') return child;
        if (child.tagName === 'table') {
          return element('div', {
            className: ['scroll-table'], role: 'region', tabIndex: 0, ariaLabel: '表格，可水平滚动',
          }, [child]);
        }
        if (child.tagName !== 'pre') return child;

        const code = child.children.find((item) => item.tagName === 'code');
        const classes = code?.properties?.className || [];
        const language = child.properties.dataLanguage || child.properties['data-language']
          || classes.find((name) => name.startsWith('language-'))?.slice(9) || 'text';
        child.properties.tabIndex = 0;
        return element('div', { className: ['code-sample'] }, [
          element('div', { className: ['code-toolbar'] }, [
            element('span', {}, [{ type: 'text', value: language }]),
          ]),
          child,
        ]);
      });
    }
    enhance(tree);
  };
}

function element(tagName, properties, children) {
  return { type: 'element', tagName, properties, children };
}
