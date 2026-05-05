import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
import "highlight.js/styles/github-dark.css";

// Renders trusted markdown with code highlighting. react-markdown escapes raw
// HTML by default, so user content cannot inject script tags.
export default function Markdown({ children }: { children: string }) {
  return (
    <div className="prose prose-invert max-w-none font-mono text-sm prose-pre:bg-muted/40 prose-pre:border prose-pre:border-border prose-code:text-primary prose-code:before:content-none prose-code:after:content-none prose-a:text-primary prose-headings:font-mono">
      <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
        {children}
      </ReactMarkdown>
    </div>
  );
}
