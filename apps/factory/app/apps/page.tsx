import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Socia apps · Aming",
  description: "Download the Socia team app.",
};

// Download page for the Socia team app (the APK sits in public/socia.apk and is
// shipped with the factory build). Standalone, team-facing.
const VERSION = "1.0.3";
const SIZE = "57 MB";

export default function AppsPage() {
  return (
    <main className="min-h-[100dvh] flex flex-col items-center justify-center gap-8 px-6 py-16 bg-neutral-50">
      <div className="w-full max-w-md rounded-3xl border border-neutral-200 bg-white p-8 shadow-sm">
        <h1 className="text-3xl font-bold tracking-tight bg-gradient-to-r from-blue-600 via-violet-600 to-fuchsia-500 bg-clip-text text-transparent">
          Socia
        </h1>
        <p className="mt-1 text-neutral-500">
          The team app for managing clients&rsquo; social media.
        </p>

        <div className="mt-6 flex items-center gap-3 text-sm text-neutral-500">
          <span className="rounded-full bg-neutral-100 px-3 py-1 font-medium text-neutral-700">
            Android
          </span>
          <span>v{VERSION}</span>
          <span>·</span>
          <span>{SIZE}</span>
        </div>

        <a
          href="/socia.apk"
          download="socia.apk"
          className="mt-6 flex w-full items-center justify-center rounded-2xl bg-gradient-to-r from-blue-600 to-fuchsia-500 px-6 py-4 text-lg font-semibold text-white transition hover:opacity-90"
        >
          Download APK
        </a>

        <div className="mt-8">
          <h2 className="text-sm font-semibold text-neutral-900">How to install</h2>
          <ol className="mt-3 space-y-2 text-sm text-neutral-600">
            <li>1. Open this page on your Android phone and tap Download APK.</li>
            <li>2. Open the downloaded file.</li>
            <li>
              3. If asked, allow &ldquo;Install unknown apps&rdquo; for your
              browser or file manager, then tap Install.
            </li>
            <li>4. Sign in with your Aming dashboard account (boss or supervisor).</li>
          </ol>
        </div>

        <p className="mt-8 text-center text-xs text-neutral-400">
          iPhone version coming later.
        </p>
      </div>
    </main>
  );
}
