"use client";

export default function ErrorScreen({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="fatal-error-screen" role="alert">
      <section className="fatal-error-card">
        <p>RUNTIME INTERRUPTED</p>
        <h1>作戦処理を再開できませんでした</h1>
        <span>一時的な描画エラーの可能性があります。まず再試行し、直らない場合はタイトルから読み込み直してください。</span>
        <div>
          <button type="button" onClick={reset}>直前の画面を再試行</button>
          <button type="button" onClick={() => window.location.reload()}>タイトルから再読み込み</button>
        </div>
      </section>
    </main>
  );
}
