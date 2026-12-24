import { Component } from 'react';

// Shown when a page's code can't be downloaded, or when it breaks while running.
// It brings its own styles, because the page's own may be the part that is missing.
const btn = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minHeight: 56, padding: '8px 26px', border: 0, borderRadius: 22, font: "800 18px 'Nunito Variable', system-ui, sans-serif", textDecoration: 'none', cursor: 'pointer' };

export default class ErrorScreen extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    console.error('[page]', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main role="alert" style={{ position: 'fixed', inset: 0, display: 'grid', placeContent: 'center', justifyItems: 'center', gap: 18, padding: 24, textAlign: 'center', background: '#15332f', color: '#f5f1ec', font: "600 17px/1.45 'Nunito Variable', system-ui, sans-serif" }}>
        <h1 style={{ margin: 0, font: "400 clamp(34px, 9vw, 52px)/1.05 'Bagel Fat One', system-ui, sans-serif" }}>That didn’t open</h1>
        <p style={{ margin: 0, maxWidth: 340 }}>The page stopped or couldn’t load. Check your internet, then try again. Your saved coins are safe.</p>
        <button style={{ ...btn, background: '#7fe0c4', color: '#0b2e28', boxShadow: '0 5px 0 #3fb595' }} onClick={() => window.location.reload()}>
          Try again
        </button>
        {!this.props.atHome && (
          <a style={{ ...btn, background: '#24504a', color: '#f5f1ec' }} href="/" target="_top">
            All games
          </a>
        )}
      </main>
    );
  }
}
