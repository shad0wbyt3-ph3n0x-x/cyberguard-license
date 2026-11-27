import { Link } from "react-router-dom";
import { Shield, Terminal } from "lucide-react";

export default function Header() {
  return (
    <header className="border-b border-border/60 backdrop-blur-sm bg-background/70 sticky top-0 z-40">
      <div className="container flex h-16 items-center justify-between">
        <Link to="/" className="flex items-center gap-2 group">
          <div className="relative">
            <Shield className="h-6 w-6 text-primary group-hover:animate-pulse-glow rounded-sm" />
          </div>
          <span className="font-mono text-lg font-bold tracking-widest text-glow">
            SENTINEL<span className="text-secondary">_</span>
          </span>
        </Link>
        <nav className="flex items-center gap-6 text-sm font-mono">
          <a href="/#features" className="text-muted-foreground hover:text-primary transition-colors">
            ./features
          </a>
          <a href="/#security" className="text-muted-foreground hover:text-primary transition-colors">
            ./security
          </a>
          <Link to="/sdk" className="text-muted-foreground hover:text-primary transition-colors">
            ./sdk
          </Link>
          <Link to="/docs" className="text-muted-foreground hover:text-primary transition-colors">
            ./docs
          </Link>
          <Link to="/pricing" className="text-muted-foreground hover:text-primary transition-colors">
            ./pricing
          </Link>
          <Link
            to="/auth"
            className="flex items-center gap-2 px-4 py-2 border border-primary/60 text-primary hover:bg-primary hover:text-primary-foreground transition-all hover:shadow-neon"
          >
            <Terminal className="h-4 w-4" />
            access_panel
          </Link>
        </nav>
      </div>
    </header>
  );
}
