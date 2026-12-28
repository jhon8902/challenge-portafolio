import "./globals.css";

export const metadata = {
  title: "Al día — Tus pagos bajo control",
  description: "Organiza tus pagos, recibe recordatorios y consulta tu historial en un solo lugar.",
  icons: { icon: "/icon.svg" },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#176b55",
};

export default function RootLayout({ children }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
