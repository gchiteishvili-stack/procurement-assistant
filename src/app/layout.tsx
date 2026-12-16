import type { Metadata } from "next";
import { Noto_Sans_Georgian } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const font = Noto_Sans_Georgian({ subsets: ["georgian", "latin"], variable: "--font-ka" });

export const metadata: Metadata = {
  title: "შესყიდვების ასისტენტი",
  description: "AI-დამხმარე სახელმწიფო შესყიდვების სპეციალისტისთვის",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ka" className={font.variable}>
      <body className="min-h-screen flex flex-col">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto max-w-5xl px-4 h-14 flex items-center justify-between">
            <Link href="/" className="font-semibold text-slate-900">
              შესყიდვების ასისტენტი
            </Link>
            <nav className="text-sm">
              <Link href="/app" className="text-blue-700 hover:underline">
                სამუშაო სივრცე
              </Link>
            </nav>
          </div>
        </header>
        <main className="flex-1">{children}</main>
        <footer className="border-t border-slate-200 text-xs text-slate-500">
          <div className="mx-auto max-w-5xl px-4 py-4">© 2026 შესყიდვების ასისტენტი · საცდელი ვერსია</div>
        </footer>
      </body>
    </html>
  );
}
