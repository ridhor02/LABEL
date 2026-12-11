import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  details: string | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      details: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let errorMessage = error.message || 'Terjadi kesalahan pada aplikasi.';
    let details: string | null = null;

    try {
      const parsed = JSON.parse(error.message);
      if (parsed && parsed.operationType) {
        errorMessage = `Akses Database Ditolak (${parsed.operationType.toUpperCase()} pada ${parsed.path || 'koleksi'})`;
        details = JSON.stringify(parsed, null, 2);
      }
    } catch {
      if (
        errorMessage.includes('removeChild') ||
        errorMessage.includes('insertBefore')
      ) {
        errorMessage =
          'Terjadi gangguan tampilan akibat fitur Terjemahkan Otomatis (Google Translate) di browser. Nonaktifkan terjemahan otomatis untuk situs ini lalu muat ulang aplikasi.';
      }
    }

    return {
      hasError: true,
      errorMessage,
      details,
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          translate="no"
          className="notranslate min-h-screen bg-slate-50 flex items-center justify-center p-6"
        >
          <div className="max-w-lg w-full bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h2 className="text-lg font-semibold text-slate-900">
                Gangguan Sistem / Akses Database
              </h2>
            </div>
            <p className="text-sm text-slate-600 mb-4">{this.state.errorMessage}</p>
            {this.state.details && (
              <pre className="text-xs font-mono bg-slate-900 text-slate-100 p-3 rounded-lg overflow-x-auto mb-4">
                {this.state.details}
              </pre>
            )}
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
              Muat Ulang Aplikasi
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
