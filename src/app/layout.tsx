import type { Metadata } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { logout } from "@/app/actions/auth";
import { getCurrentUser } from "@/lib/session";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Fairweather: weather alerts that learn what you like",
  description:
    "Describe your perfect weather in plain English. Fairweather watches the forecast and messages you on Telegram or email, and learns from your 👍/👎.",
};

async function Nav() {
  const user = await getCurrentUser();
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex max-w-5xl items-center gap-1 px-4 py-3 text-sm">
        <Link href={user ? "/dashboard" : "/"} className="mr-auto flex items-center gap-2 text-base font-semibold">
          <span aria-hidden>⛅</span> Fairweather
        </Link>
        {user ? (
          <>
            <Link href="/dashboard" className="rounded-md px-3 py-1.5 hover:bg-slate-100">Alerts</Link>
            <Link href="/alerts" className="rounded-md px-3 py-1.5 hover:bg-slate-100">History</Link>
            <Link href="/settings" className="rounded-md px-3 py-1.5 hover:bg-slate-100">Settings</Link>
            <form action={logout}>
              <button className="rounded-md px-3 py-1.5 text-slate-500 hover:bg-slate-100">Log out</button>
            </form>
          </>
        ) : (
          <>
            <Link href="/login" className="rounded-md px-3 py-1.5 hover:bg-slate-100">Log in</Link>
            <Link href="/signup" className="btn btn-primary py-1.5">Sign up</Link>
          </>
        )}
      </nav>
    </header>
  );
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <Nav />
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
        <footer className="py-6 text-center text-xs text-slate-400">
          Forecasts from <a className="underline" href="https://open-meteo.com">Open-Meteo</a>
        </footer>
      </body>
    </html>
  );
}
