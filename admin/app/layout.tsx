import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = {
  title: "QRESTO | Super Admin",
  description: "Administration centrale de la plateforme QRESTO"
};
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr"><body>{children}</body></html>;
}