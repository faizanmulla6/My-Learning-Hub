import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error?.message || 'Unexpected rendering error.' };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('UI ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" className="mx-auto max-w-lg space-y-3 px-6 py-16">
          <h2 className="font-display text-3xl font-semibold">This page stopped working</h2>
          <p className="text-ink-2">Reload to carry on, or open another page from the navigation.</p>
          <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
            <RefreshCw className="h-4 w-4" /> Reload
            </button>
          <details>
            <summary className="link text-sm">Technical details</summary>
            <pre className="mt-2 text-xs whitespace-pre-wrap text-ink-2">{this.state.message}</pre>
          </details>
        </div>
      );
    }
    return this.props.children;
  }
}
