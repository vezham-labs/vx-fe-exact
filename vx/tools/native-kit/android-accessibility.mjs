export const appNodes = (xml, bundle) =>
  Array.from(xml.matchAll(/<node\s+([^>]+)>/g), match =>
    Object.fromEntries(
      Array.from(match[1].matchAll(/([\w-]+)="([^"]*)"/g), pair => [
        pair[1],
        pair[2]
      ])
    )
  ).filter(node => node.package === bundle)
