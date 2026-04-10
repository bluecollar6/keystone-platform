// Service Worker for QR scan push notifications
// Receives messages from the dashboard and shows browser notifications.

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

// Listen for messages from the main thread
self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "QR_SCAN") {
    const { contactName, qrCode, timestamp } = event.data;
    self.registration.showNotification("QR Code Scanned", {
      body: contactName
        ? `${contactName} just scanned your QR code (${qrCode})`
        : `Someone scanned your QR code (${qrCode})`,
      icon: "/next.svg",
      badge: "/next.svg",
      tag: `qr-scan-${qrCode}-${timestamp}`,
      data: { url: "/dashboard" },
      requireInteraction: false,
    });
  }
});

// Handle notification click — open dashboard
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = event.notification.data?.url || "/dashboard";
  event.waitUntil(
    self.clients.matchAll({ type: "window" }).then((clients) => {
      for (const client of clients) {
        if (client.url.includes("/dashboard") && "focus" in client) {
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
