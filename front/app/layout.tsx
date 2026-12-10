import type { Metadata } from "next";
import localFont from "next/font/local";
import { Poppins } from "next/font/google";
import "./globals.css";
import AdminRouteFrame from "@/components/admin/AdminRouteFrame";
import PatientSessionGuard from '@/components/totem/PatientSessionGuard';
import OperatorSessionGuard from '@/components/totem/OperatorSessionGuard';
import ThemeProvider from '@/components/ThemeProvider';
import AppNativo from '@/components/comercial/AppNativo';

// fontes locais
const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

// fonte do Google
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-poppins",
});

export const metadata: Metadata = {
  title: "Totem CRI",
  description: "Atendimento e configurações do Totem CRI",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} ${poppins.variable} antialiased`}
      >
        <ThemeProvider><OperatorSessionGuard><PatientSessionGuard><AdminRouteFrame>{children}</AdminRouteFrame><AppNativo /></PatientSessionGuard></OperatorSessionGuard></ThemeProvider>
      </body>
    </html>
  );
}
