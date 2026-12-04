export function createMarkdownExport(topic: string, content: string) {
  const slug = topic.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 72);
  return {
    filename: (slug || 'creator-draft') + '.md',
    blob: new Blob([content], { type: 'text/markdown;charset=utf-8' }),
  };
}
