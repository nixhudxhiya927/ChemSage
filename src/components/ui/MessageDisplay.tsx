import ReactMarkdown from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

interface MessageDisplayProps {
  content: string;
}

/** Renders a chat message: Markdown plus KaTeX maths. Inherits the bubble's text colour. */
export function MessageDisplay({ content }: MessageDisplayProps) {
  return (
    <div className="md-content">
      <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
