import Markdown from 'react-markdown'
import remarkGfm from 'remark-gfm'

export const MarkdownPreview = ({
  body,
  className
}: {
  body: string
  className?: string
}) => (
  <article className={className}>
    <Markdown
      remarkPlugins={[remarkGfm]}
      skipHtml
      disallowedElements={['img', 'a']}
      unwrapDisallowed>
      {body}
    </Markdown>
  </article>
)
