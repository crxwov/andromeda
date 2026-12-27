import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode; label?: string },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode; label?: string }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return {
      hasError: true,
      message: error instanceof Error ? error.message : 'Неожиданная ошибка отображения.',
    };
  }

  componentDidCatch(error: unknown): void {
    // Log strictly error name/message without private user state
    console.error(`[ErrorBoundary:${this.props.label || 'app'}]`, error instanceof Error ? error.name : 'unknown');
  }

  render(): React.ReactNode {
    if (!this.state.hasError) return this.props.children;
    return (
      <div className="page-container" role="alert">
        <div className="surface-card stack" style={{ maxWidth: 640, margin: '48px auto' }}>
          <span className="card-kicker">ВОССТАНОВЛЕНИЕ ИНТЕРФЕЙСА</span>
          <h2>Раздел временно не смог отобразиться</h2>
          <p className="muted-text">
            Личные данные сохранены на сервере и не повреждены. Можно попробовать открыть раздел заново или вернуться на главный экран.
          </p>
          {this.state.message && (
            <p className="muted-text" style={{ fontSize: 13 }}>
              Техническая деталь: {this.state.message}
            </p>
          )}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-primary"
              onClick={() => this.setState({ hasError: false, message: '' })}
            >
              Повторить отображение
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                window.location.href = '/';
              }}
            >
              На главный экран
            </button>
          </div>
        </div>
      </div>
    );
  }
}
