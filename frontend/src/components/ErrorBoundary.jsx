import React from 'react';
import { reportCrash } from '../utils/crashes';

// Batch A: a single render exception anywhere in the tree used to
// whitescreen the whole app with no way back. This boundary catches it
// and offers a reload instead; saved wines and profiles live server-side
// and are unaffected.
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('UI error boundary caught:', error, info);
    reportCrash(error, 'screen');
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '48px 24px', textAlign: 'center', fontFamily: 'sans-serif', color: 'var(--text)' }}>
          <h2>Something went wrong</h2>
          <p>Sorry — the app hit an unexpected error. Your saved wines and profile are safe.</p>
          <button
            onClick={this.handleReload}
            style={{
              marginTop: 12, padding: '12px 24px', fontSize: 16, cursor: 'pointer',
              background: 'var(--brand)', color: 'var(--on-accent)', border: 'none', borderRadius: 8
            }}
          >
            Reload the app
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export default ErrorBoundary;
