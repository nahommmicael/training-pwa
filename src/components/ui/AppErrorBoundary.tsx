import { Component, type ReactNode } from 'react';

export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: Error) {
    if (import.meta.env.DEV) console.error(error);
    else console.error('OMUS encountered a render error.');
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const en = navigator.language.toLowerCase().startsWith('en');
    return <main className="min-h-[100dvh] w-full bg-[#080808] text-white flex items-center justify-center pt-safe pb-safe px-6">
      <div className="max-w-sm text-center space-y-4">
        <p className="text-[13px] tracking-[0.18em] font-semibold text-ink-secondary">OMUS</p>
        <h1 className="text-2xl font-semibold tracking-tight">{en ? 'Something interrupted OMUS.' : 'OMUS wurde unterbrochen.'}</h1>
        <p className="text-[14px] text-ink-secondary leading-relaxed">{en ? 'Reopen the app to continue.' : 'Starte die App neu, um fortzufahren.'}</p>
        <button type="button" className="w-full min-h-[52px] bg-white rounded-full text-black font-semibold" onClick={() => window.location.reload()}>{en ? 'Restart OMUS' : 'OMUS neu starten'}</button>
      </div>
    </main>;
  }
}
