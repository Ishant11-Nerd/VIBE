import React from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let friendly = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed?.error) {
        friendly = parsed.error.includes('Missing or insufficient permissions')
          ? 'Access denied by Firestore security rules. Please make sure you are signed in with a verified account.'
          : parsed.error;
      }
    } catch {
      // Plain error string
    }
    return { hasError: true, message: friendly };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-[var(--vibe-app-bg)] text-[var(--vibe-text)]">
          <div className="max-w-md w-full rounded-3xl p-8 border border-[var(--vibe-border)] bg-[var(--vibe-surface)] shadow-sm text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/10 text-rose-500 flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold font-display">Something paused unexpectedly</h2>
            <p className="mt-2 text-sm text-[var(--vibe-text-muted)] leading-relaxed">
              {this.state.message}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="mt-6 inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold bg-[var(--vibe-accent)] text-[var(--vibe-accent-text)] hover:opacity-90 transition cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload VIBE
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
