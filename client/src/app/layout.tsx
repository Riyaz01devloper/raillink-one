import type { Metadata, Viewport } from 'next';
import './globals.css';
import { AuthProvider } from '@/hooks/useAuth';
import { ToastProvider } from '@/hooks/useToast';
import { Navbar } from '@/components/Navbar';
import { ToastContainer } from '@/components/Toast';
import { ServiceWorkerRegister } from '@/components/ServiceWorkerRegister';

export const metadata: Metadata = {
  title: 'RailLink One — Multi-Modal Rail Connector',
  description:
    'White-label B2B MaaS platform unifying High-Speed Rail, EV Cabs, Metro Passes, and Smart Luggage Lockers into one dynamic QR pass.',
  manifest: '/manifest.json',
};

export const viewport: Viewport = {
  themeColor: '#0d9488',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="flex min-h-screen flex-col font-sans">
        <AuthProvider>
          <ToastProvider>
            <Navbar />
            <main className="flex-1">{children}</main>
            <ToastContainer />
            <ServiceWorkerRegister />
            <footer className="border-t border-slate-200 bg-white py-5 text-center text-xs text-slate-500">
              RailLink One v1.0 · B2B Multi-Modal MaaS Platform
            </footer>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
