import ReactMarkdown, { type Components } from "react-markdown";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";
import { cn } from "@/lib/utils";

interface MessageDisplayProps {
  content: string;
  className?: string;
}

/** Links leave the app in a new tab; photos load lazily and are named for screen readers. */
const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noreferrer noopener">
      {children}
    </a>
  ),
  img: ({ src, alt }) => (
    // Chat photos come from storage at unknown sizes; next/image needs known dimensions.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={typeof src === "string" ? src : undefined} alt={alt && alt !== "image" ? alt : "Photo"} loading="lazy" />
  ),
};

/** Renders a chat message: Markdown plus KaTeX maths. Inherits the bubble's text colour. */
export function MessageDisplay({ content, className }: MessageDisplayProps) {
  return (
    <div className={cn("md-content", className)}>
      <ReactMarkdown remarkPlugins={[remarkMath]} rehypePlugins={[rehypeKatex]} components={components}>
        {content}
      </ReactMarkdown>
    </div>
  );
}
